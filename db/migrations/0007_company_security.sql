-- =============================================================================
-- Kibent – 0007: céges belépés (céges domain, automatikus csatlakozás, kötelező 2FA)
-- Az alkalmazás az első induláskor AUTOMATIKUSAN lefuttatja (src/lib/auth/bootstrap.ts),
-- kézzel nem kell. A tartalma megegyezik a src/lib/auth/security-sql.ts fájléval.
-- Újrafuttatható.
-- =============================================================================

-- --- Better Auth: kétlépcsős azonosítás (twoFactor plugin) ----------------------
alter table better_auth."user" add column if not exists "twoFactorEnabled" boolean default false;

create table if not exists better_auth."twoFactor" (
  "id" uuid default gen_random_uuid() not null primary key,
  "secret" text not null,
  "backupCodes" text not null,
  "userId" uuid not null references better_auth."user" ("id") on delete cascade,
  "verified" boolean default true,
  "failedVerificationCount" integer default 0,
  "lockedUntil" timestamptz
);
create index if not exists "twoFactor_secret_idx" on better_auth."twoFactor" ("secret");
create index if not exists "twoFactor_userId_idx" on better_auth."twoFactor" ("userId");

-- --- Csapatszintű biztonsági beállítások ----------------------------------------
alter table public.companies add column if not exists email_domain text;
alter table public.companies add column if not exists domain_only boolean not null default false;
alter table public.companies add column if not exists require_2fa boolean not null default false;

do $do$
begin
  if not exists (select 1 from pg_constraint where conname = 'companies_email_domain_format') then
    alter table public.companies add constraint companies_email_domain_format
      check (email_domain is null or email_domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'companies_domain_only_needs_domain') then
    alter table public.companies add constraint companies_domain_only_needs_domain
      check (not domain_only or email_domain is not null);
  end if;
end
$do$;
create unique index if not exists companies_email_domain_key on public.companies (email_domain)
  where email_domain is not null;

-- Akit eltávolítottak a csapatból (vagy kilépett), azt a domain alapján nem léptetjük vissza.
create table if not exists public.domain_join_optout (
  company_id uuid not null,
  user_id    uuid not null,
  created_at timestamptz not null default now(),
  primary key (company_id, user_id)
);
alter table public.domain_join_optout enable row level security;
revoke all on public.domain_join_optout from kibent_app;

-- --- Segédfüggvények -------------------------------------------------------------
create or replace function public.email_domain_of(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(lower(split_part(trim(coalesce(p_email, '')), '@', 2)), '');
$$;

-- Ingyenes / magán email szolgáltatók: ezeket nem lehet céges domainként megadni.
create or replace function public.is_free_email_domain(p_domain text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(coalesce(p_domain, '')) = any (array[
    'gmail.com','googlemail.com','outlook.com','outlook.hu','hotmail.com','hotmail.hu','live.com','live.hu',
    'msn.com','yahoo.com','yahoo.co.uk','ymail.com','icloud.com','me.com','mac.com','aol.com',
    'freemail.hu','citromail.hu','t-online.hu','vipmail.hu','indamail.hu','gmx.com','gmx.net','gmx.de',
    'proton.me','protonmail.com','pm.me','mail.com','zoho.com','yandex.com','tutanota.com','fastmail.com'
  ]);
$$;

-- A bejelentkezett felhasználó auth-állapota (az app szerepköre nem látja a better_auth sémát).
create or replace function public.my_auth_status()
returns table (email text, email_verified boolean, two_factor boolean, has_password boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select u.email,
         u."emailVerified",
         coalesce(u."twoFactorEnabled", false),
         exists (select 1 from better_auth.account a where a."userId" = u.id and a."providerId" = 'credential')
    from better_auth."user" u
   where u.id = app.uid();
$$;

-- --- Admin: céges domain és biztonsági kapcsolók az AKTÍV csapatra ------------------
create or replace function public.set_company_security(p_domain text, p_domain_only boolean, p_require_2fa boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cid uuid := public.auth_company_id();
  dom text := nullif(lower(trim(both from ltrim(trim(coalesce(p_domain, '')), '@'))), '');
  me record;
begin
  if cid is null or not public.is_company_admin() then
    raise exception 'Ehhez adminisztrátori jog kell.' using errcode = '42501';
  end if;

  if coalesce(p_domain_only, false) and dom is null then
    raise exception 'A „csak céges címmel” beállításhoz add meg a céges domaint.' using errcode = '23514';
  end if;

  if dom is not null then
    select u.email, u."emailVerified" as verified into me from better_auth."user" u where u.id = app.uid();
    if public.is_free_email_domain(dom) then
      raise exception 'Ingyenes levelezőt (pl. gmail.com) nem lehet céges domainként megadni.' using errcode = '23514';
    end if;
    if public.email_domain_of(me.email) is distinct from dom then
      raise exception 'Csak a saját email címed domainjét adhatod meg (@%).', public.email_domain_of(me.email)
        using errcode = '23514';
    end if;
    if not coalesce(me.verified, false) then
      raise exception 'Előbb igazold az email címed (Beállítások → Profil), utána adhatod meg a domaint.'
        using errcode = '23514';
    end if;
  end if;

  begin
    update public.companies
       set email_domain = dom,
           domain_only  = coalesce(p_domain_only, false),
           require_2fa  = coalesce(p_require_2fa, false)
     where id = cid;
  exception when unique_violation then
    raise exception 'Ezt a domaint már egy másik csapat használja.' using errcode = '23505';
  end;
end;
$$;

-- --- Automatikus csatlakozás igazolt céges email címmel ---------------------------
create or replace function public.join_by_domain()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := app.uid();
  dom text;
  cid uuid;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    return null;
  end if;
  select public.email_domain_of(u.email) into dom
    from better_auth."user" u
   where u.id = uid and u."emailVerified";
  if dom is null then
    return null;
  end if;

  select c.id into cid
    from public.companies c
   where c.email_domain = dom
     and not exists (select 1 from public.memberships m where m.company_id = c.id and m.user_id = uid)
     and not exists (select 1 from public.domain_join_optout o where o.company_id = c.id and o.user_id = uid);
  if cid is null then
    return null;
  end if;

  insert into public.memberships (user_id, company_id, role) values (uid, cid, 'member')
  on conflict (user_id, company_id) do nothing;
  return cid;
end;
$$;

-- --- Triggerek: „csak céges címmel” + visszaléptetés tiltása ----------------------
create or replace function public.memberships_domain_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  co record;
  mail text;
begin
  select email_domain, domain_only into co from public.companies where id = new.company_id;
  if coalesce(co.domain_only, false) then
    select u.email into mail from better_auth."user" u where u.id = new.user_id;
    if public.email_domain_of(mail) is distinct from co.email_domain then
      raise exception 'Ebbe a csapatba csak @% címmel lehet belépni.', co.email_domain using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists memberships_domain_guard on public.memberships;
create trigger memberships_domain_guard before insert on public.memberships
  for each row execute function public.memberships_domain_guard();

create or replace function public.invitations_domain_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  co record;
begin
  select email_domain, domain_only into co from public.companies where id = new.company_id;
  if coalesce(co.domain_only, false) and public.email_domain_of(new.email) is distinct from co.email_domain then
    raise exception 'Ebbe a csapatba csak @% címre küldhető meghívó.', co.email_domain using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists invitations_domain_guard on public.company_invitations;
create trigger invitations_domain_guard before insert on public.company_invitations
  for each row execute function public.invitations_domain_guard();

create or replace function public.memberships_track_optout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    insert into public.domain_join_optout (company_id, user_id) values (old.company_id, old.user_id)
    on conflict do nothing;
    return old;
  end if;
  delete from public.domain_join_optout where company_id = new.company_id and user_id = new.user_id;
  return new;
end;
$$;
drop trigger if exists memberships_track_optout on public.memberships;
create trigger memberships_track_optout after insert or delete on public.memberships
  for each row execute function public.memberships_track_optout();

-- --- Jogosultságok ---------------------------------------------------------------
revoke all on function public.my_auth_status() from public;
revoke all on function public.set_company_security(text, boolean, boolean) from public;
revoke all on function public.join_by_domain() from public;
revoke all on function public.memberships_domain_guard() from public;
revoke all on function public.invitations_domain_guard() from public;
revoke all on function public.memberships_track_optout() from public;
grant execute on function public.my_auth_status() to kibent_app;
grant execute on function public.set_company_security(text, boolean, boolean) to kibent_app;
grant execute on function public.join_by_domain() to kibent_app;
grant execute on function public.email_domain_of(text) to kibent_app;
grant execute on function public.is_free_email_domain(text) to kibent_app;

-- Verziójelző a bootstraphez
comment on function public.join_by_domain() is 'kibent-security-v1';
