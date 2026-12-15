-- =============================================================================
-- Kibent – 0008: ticketek (belső kérések + külső ügyfél-visszajelzés)
-- Az alkalmazás az első induláskor AUTOMATIKUSAN lefuttatja (src/lib/auth/bootstrap.ts),
-- kézzel nem kell. A tartalma megegyezik a src/lib/auth/tickets-sql.ts fájléval.
-- Újrafuttatható.
-- =============================================================================

-- --- Külső beküldés beállításai a csapaton -----------------------------------------
alter table public.companies add column if not exists feedback_enabled boolean not null default false;
alter table public.companies add column if not exists feedback_slug text;
create unique index if not exists companies_feedback_slug_key on public.companies (feedback_slug)
  where feedback_slug is not null;

-- --- Táblák ----------------------------------------------------------------------
create table if not exists public.tickets (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  number           integer not null,
  title            text not null check (char_length(trim(title)) between 2 and 200),
  kind             text not null default 'request' check (kind in ('bug', 'request', 'idea', 'question')),
  priority         text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status           text not null default 'new' check (status in ('new', 'in_progress', 'waiting', 'resolved')),
  source           text not null check (source in ('internal', 'external')),
  created_by       uuid references public.profiles (id) on delete set null on update cascade,
  requester_name   text check (requester_name is null or char_length(requester_name) <= 120),
  requester_email  text check (requester_email is null or (char_length(requester_email) <= 254 and position('@' in requester_email) > 1)),
  assignee_id      uuid references public.profiles (id) on delete set null on update cascade,
  public_token     uuid not null unique default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  -- Utolsó, a beküldő számára is látható esemény (belső megjegyzés nem számít); null szerző = külső ügyfél.
  last_activity_at timestamptz not null default now(),
  last_activity_by uuid,
  resolved_at      timestamptz,
  unique (company_id, number),
  check (source = 'internal' or requester_email is not null)
);
create index if not exists tickets_company_status_idx on public.tickets (company_id, status, last_activity_at desc);
create index if not exists tickets_assignee_idx on public.tickets (assignee_id);
create index if not exists tickets_created_by_idx on public.tickets (created_by);

create table if not exists public.ticket_messages (
  id         uuid primary key default gen_random_uuid(),
  ticket_id  uuid not null references public.tickets (id) on delete cascade,
  author_id  uuid references public.profiles (id) on delete set null on update cascade,
  -- Külső ügyfél neve (ha nincs author_id)
  author_name text,
  -- message: hozzászólás; event: rendszerüzenet (állapot, felelős, prioritás változása)
  kind       text not null default 'message' check (kind in ('message', 'event')),
  internal   boolean not null default false,
  body       text not null check (char_length(trim(body)) between 1 and 10000),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists ticket_messages_ticket_idx on public.ticket_messages (ticket_id, created_at);

create table if not exists public.ticket_reads (
  ticket_id    uuid not null references public.tickets (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade on update cascade,
  last_read_at timestamptz not null default now(),
  primary key (ticket_id, user_id)
);

alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.ticket_reads enable row level security;
grant select on public.tickets, public.ticket_messages, public.ticket_reads to kibent_app;

-- --- Láthatóság ---------------------------------------------------------------------
create or replace function public.ticket_visible(p_company uuid, p_created_by uuid, p_assignee uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_company = public.auth_company_id()
     and (public.is_company_admin() or p_created_by = app.uid() or p_assignee = app.uid());
$$;

drop policy if exists "tickets_select" on public.tickets;
create policy "tickets_select" on public.tickets for select to kibent_app
  using (public.ticket_visible(company_id, created_by, assignee_id));

drop policy if exists "ticket_messages_select" on public.ticket_messages;
create policy "ticket_messages_select" on public.ticket_messages for select to kibent_app
  using (exists (
    select 1 from public.tickets t
     where t.id = ticket_id
       and public.ticket_visible(t.company_id, t.created_by, t.assignee_id)
       and (not internal or public.is_company_admin() or t.assignee_id = app.uid())
  ));

drop policy if exists "ticket_reads_select" on public.ticket_reads;
create policy "ticket_reads_select" on public.ticket_reads for select to kibent_app
  using (user_id = app.uid());

-- --- Segédek ------------------------------------------------------------------------
create or replace function public.ticket_status_hu(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_status
    when 'new' then 'Új' when 'in_progress' then 'Folyamatban'
    when 'waiting' then 'Válaszra vár' when 'resolved' then 'Megoldva' else p_status end;
$$;

create or replace function public.ticket_priority_hu(p_priority text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_priority
    when 'low' then 'Alacsony' when 'normal' then 'Normál'
    when 'high' then 'Magas' when 'urgent' then 'Sürgős' else p_priority end;
$$;

-- Következő sorszám a csapaton belül (a csapat sorát zárolja).
create or replace function public.next_ticket_number(p_company uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  perform 1 from public.companies where id = p_company for update;
  select coalesce(max(number), 0) + 1 into n from public.tickets where company_id = p_company;
  return n;
end;
$$;

-- --- Belső ticket létrehozása (az aktív csapatban) --------------------------------------
create or replace function public.create_ticket(p_title text, p_body text, p_kind text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := app.uid();
  cid uuid := public.auth_company_id();
  tid uuid;
begin
  if uid is null or cid is null then
    raise exception 'Előbb válassz csapatot.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'Írd le röviden, miről van szó.' using errcode = '23514';
  end if;

  insert into public.tickets (company_id, number, title, kind, source, created_by, last_activity_by)
  values (cid, public.next_ticket_number(cid), trim(p_title), coalesce(p_kind, 'request'), 'internal', uid, uid)
  returning id into tid;
  insert into public.ticket_messages (ticket_id, author_id, body) values (tid, uid, trim(p_body));
  insert into public.ticket_reads (ticket_id, user_id) values (tid, uid);
  return tid;
end;
$$;

-- --- Állapot / prioritás / felelős módosítása --------------------------------------------
-- Admin mindent módosíthat; a felelős csak az állapotot.
create or replace function public.update_ticket(p_id uuid, p_status text, p_priority text, p_assignee uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := app.uid();
  t public.tickets%rowtype;
  admin boolean := public.is_company_admin();
  new_assignee_name text;
begin
  select * into t from public.tickets where id = p_id for update;
  if not found or not public.ticket_visible(t.company_id, t.created_by, t.assignee_id) then
    raise exception 'Ez a ticket nem található.' using errcode = 'P0002';
  end if;
  if not admin then
    if t.assignee_id is distinct from uid then
      raise exception 'Ezt csak az adminisztrátor vagy a felelős módosíthatja.' using errcode = '42501';
    end if;
    if p_priority is distinct from t.priority or p_assignee is distinct from t.assignee_id then
      raise exception 'A prioritást és a felelőst csak az adminisztrátor módosíthatja.' using errcode = '42501';
    end if;
  end if;
  if p_assignee is not null and not exists (
    select 1 from public.memberships m where m.company_id = t.company_id and m.user_id = p_assignee
  ) then
    raise exception 'A felelős csak a csapat tagja lehet.' using errcode = '23514';
  end if;

  update public.tickets
     set status = p_status,
         priority = p_priority,
         assignee_id = p_assignee,
         resolved_at = case when p_status = 'resolved' then coalesce(t.resolved_at, now()) end,
         last_activity_at = case when p_status is distinct from t.status then now() else t.last_activity_at end,
         last_activity_by = case when p_status is distinct from t.status then uid else t.last_activity_by end
   where id = p_id;

  if p_status is distinct from t.status then
    insert into public.ticket_messages (ticket_id, author_id, kind, body)
    values (p_id, uid, 'event', 'Állapot: ' || public.ticket_status_hu(p_status));
  end if;
  if p_priority is distinct from t.priority then
    insert into public.ticket_messages (ticket_id, author_id, kind, internal, body)
    values (p_id, uid, 'event', true, 'Prioritás: ' || public.ticket_priority_hu(p_priority));
  end if;
  if p_assignee is distinct from t.assignee_id then
    select full_name into new_assignee_name from public.profiles where id = p_assignee;
    insert into public.ticket_messages (ticket_id, author_id, kind, internal, body)
    values (p_id, uid, 'event', true,
            case when p_assignee is null then 'Felelős eltávolítva' else 'Felelős: ' || coalesce(new_assignee_name, '?') end);
  end if;
  insert into public.ticket_reads (ticket_id, user_id) values (p_id, uid)
  on conflict (ticket_id, user_id) do update set last_read_at = now();
end;
$$;

-- --- Hozzászólás ---------------------------------------------------------------------
create or replace function public.add_ticket_message(p_id uuid, p_body text, p_internal boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := app.uid();
  t public.tickets%rowtype;
  mid uuid;
  is_internal boolean := coalesce(p_internal, false);
  next_status text;
begin
  select * into t from public.tickets where id = p_id for update;
  if not found or not public.ticket_visible(t.company_id, t.created_by, t.assignee_id) then
    raise exception 'Ez a ticket nem található.' using errcode = 'P0002';
  end if;
  if is_internal and not (public.is_company_admin() or t.assignee_id = uid) then
    raise exception 'Belső megjegyzést csak az adminisztrátor vagy a felelős írhat.' using errcode = '42501';
  end if;

  insert into public.ticket_messages (ticket_id, author_id, internal, body)
  values (p_id, uid, is_internal, trim(coalesce(p_body, '')))
  returning id into mid;

  if not is_internal then
    -- A beküldő válasza újranyitja a ticketet; a csapat első válasza munkába veszi.
    next_status := case
      when t.created_by = uid and t.status in ('waiting', 'resolved') then 'in_progress'
      when t.created_by is distinct from uid and t.status = 'new' then 'in_progress'
      else t.status end;
    update public.tickets
       set last_activity_at = now(), last_activity_by = uid, status = next_status,
           resolved_at = case when next_status = 'resolved' then resolved_at end
     where id = p_id;
    if next_status <> t.status then
      insert into public.ticket_messages (ticket_id, author_id, kind, body)
      values (p_id, uid, 'event', 'Állapot: ' || public.ticket_status_hu(next_status));
    end if;
  end if;
  insert into public.ticket_reads (ticket_id, user_id) values (p_id, uid)
  on conflict (ticket_id, user_id) do update set last_read_at = now();
  return mid;
end;
$$;

create or replace function public.mark_ticket_read(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.tickets%rowtype;
begin
  select * into t from public.tickets where id = p_id;
  if not found or not public.ticket_visible(t.company_id, t.created_by, t.assignee_id) then
    return;
  end if;
  insert into public.ticket_reads (ticket_id, user_id) values (p_id, app.uid())
  on conflict (ticket_id, user_id) do update set last_read_at = now();
end;
$$;

-- --- Admin: külső beküldés be/ki, új link ------------------------------------------------
create or replace function public.set_feedback_settings(p_enabled boolean, p_regenerate boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  cid uuid := public.auth_company_id();
  slug text;
begin
  if cid is null or not public.is_company_admin() then
    raise exception 'Ehhez adminisztrátori jog kell.' using errcode = '42501';
  end if;
  select feedback_slug into slug from public.companies where id = cid for update;
  if slug is null or coalesce(p_regenerate, false) then
    slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  end if;
  update public.companies set feedback_enabled = coalesce(p_enabled, false), feedback_slug = slug where id = cid;
  return slug;
end;
$$;

-- --- Külső ügyfél (csak a tulajdonos hívja, withSystem) -----------------------------------
create or replace function public.submit_external_ticket(
  p_slug text, p_name text, p_email text, p_kind text, p_title text, p_body text
)
returns table (ticket_id uuid, token uuid, company_id uuid, ticket_number integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  cid uuid;
  tid uuid;
  tok uuid;
  num integer;
begin
  select c.id into cid from public.companies c where c.feedback_slug = p_slug and c.feedback_enabled;
  if cid is null then
    raise exception 'Ez a visszajelzési link nem él.' using errcode = 'P0002';
  end if;
  num := public.next_ticket_number(cid);
  insert into public.tickets (company_id, number, title, kind, source, requester_name, requester_email, last_activity_by)
  values (cid, num, trim(p_title), coalesce(p_kind, 'request'), 'external',
          nullif(trim(left(coalesce(p_name, ''), 120)), ''), lower(trim(p_email)), null)
  returning id, public_token into tid, tok;
  insert into public.ticket_messages (ticket_id, author_name, body)
  values (tid, coalesce(nullif(trim(left(coalesce(p_name, ''), 120)), ''), lower(trim(p_email))), trim(p_body));
  return query select tid, tok, cid, num;
end;
$$;

create or replace function public.add_external_message(p_token uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.tickets%rowtype;
  next_status text;
begin
  select * into t from public.tickets where public_token = p_token and source = 'external' for update;
  if not found then
    raise exception 'Ez a link nem érvényes.' using errcode = 'P0002';
  end if;
  insert into public.ticket_messages (ticket_id, author_name, body)
  values (t.id, coalesce(t.requester_name, t.requester_email), trim(coalesce(p_body, '')));
  next_status := case when t.status in ('waiting', 'resolved') then 'in_progress' else t.status end;
  update public.tickets
     set last_activity_at = now(), last_activity_by = null, status = next_status,
         resolved_at = case when next_status = 'resolved' then resolved_at end
   where id = t.id;
  if next_status <> t.status then
    insert into public.ticket_messages (ticket_id, author_name, kind, body)
    values (t.id, coalesce(t.requester_name, t.requester_email), 'event', 'Állapot: ' || public.ticket_status_hu(next_status));
  end if;
  return t.id;
end;
$$;

-- --- Jogosultságok -------------------------------------------------------------------
revoke all on function public.ticket_visible(uuid, uuid, uuid) from public;
revoke all on function public.next_ticket_number(uuid) from public;
revoke all on function public.create_ticket(text, text, text) from public;
revoke all on function public.update_ticket(uuid, text, text, uuid) from public;
revoke all on function public.add_ticket_message(uuid, text, boolean) from public;
revoke all on function public.mark_ticket_read(uuid) from public;
revoke all on function public.set_feedback_settings(boolean, boolean) from public;
revoke all on function public.submit_external_ticket(text, text, text, text, text, text) from public;
revoke all on function public.add_external_message(uuid, text) from public;
grant execute on function public.ticket_visible(uuid, uuid, uuid) to kibent_app;
grant execute on function public.create_ticket(text, text, text) to kibent_app;
grant execute on function public.update_ticket(uuid, text, text, uuid) to kibent_app;
grant execute on function public.add_ticket_message(uuid, text, boolean) to kibent_app;
grant execute on function public.mark_ticket_read(uuid) to kibent_app;
grant execute on function public.set_feedback_settings(boolean, boolean) to kibent_app;
grant execute on function public.ticket_status_hu(text) to kibent_app;
grant execute on function public.ticket_priority_hu(text) to kibent_app;

-- Verziójelző a bootstraphez
comment on table public.tickets is 'kibent-tickets-v1';
