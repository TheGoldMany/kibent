import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth/server";
import { withUser, type Tx } from "@/lib/db";
import type { Company, Profile, Role } from "@/lib/database.types";

export const ACTIVE_TEAM_COOKIE = "kibent_team";
/** Biztonsági oldal: email igazolás és kétlépcsős azonosítás. */
export const SECURITY_PATH = "/biztonsag";

export type TeamSummary = { id: string; name: string; role: Role };

export type SessionContext = {
  userId: string;
  /** A profil; a `role` és a `company_id` az AKTÍV csapatra vonatkozik. */
  profile: Profile;
  /** Az aktív csapat (null, ha még nincs csapata). */
  company: Company | null;
  /** A felhasználó összes csapata (a csapatváltóhoz). */
  teams: TeamSummary[];
  /** Függő szabadságkérelmek száma az aktív csapatban (csak adminnak, egyébként 0). */
  pendingCount: number;
  /** Olvasatlan (nem lezárt) ticketek száma az aktív csapatban. */
  ticketCount: number;
  /** A fiók belépési állapota (email igazolás, 2FA, van-e jelszava). */
  auth: AuthStatus;
  /** Az aktív csapat kötelezővé tette a 2FA-t, de a felhasználó még nem állította be. */
  needsTwoFactor: boolean;
};

export type AuthStatus = { emailVerified: boolean; twoFactor: boolean; hasPassword: boolean };

type SessionUser = { id: string; email: string; name: string };

/** A bejelentkezett felhasználó (vagy null). */
const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const { data } = await getAuth().getSession();
  const user = data?.user;
  if (!user?.id) return null;
  return { id: user.id, email: user.email ?? "", name: user.name ?? "" };
});

/** A bejelentkezett felhasználó azonosítója (vagy null). */
export const getSessionUserId = cache(async (): Promise<string | null> => (await getSessionUser())?.id ?? null);

const PROFILE_SQL = `select id, company_id, email, full_name, avatar_url, role, ical_token, created_at
                       from profiles where id = $1`;

/** Kérésenként egyszer: profil, csapatok, aktív csapat (sütiből, ha tagja). */
export const getSessionContext = cache(async (): Promise<SessionContext | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const userId = user.id;
  const wanted = (await cookies()).get(ACTIVE_TEAM_COOKIE)?.value ?? null;

  const base = await withUser(userId, async (tx) => {
    let profile = await tx.one<Profile>(PROFILE_SQL, [userId]);
    if (!profile) {
      await tx.query("select public.ensure_profile($1, $2)", [user.email, user.name]);
      profile = await tx.one<Profile>(PROFILE_SQL, [userId]);
    }
    if (!profile) return null;
    const status = await tx.one<{ email_verified: boolean; two_factor: boolean; has_password: boolean }>(
      "select email_verified, two_factor, has_password from public.my_auth_status()",
    );
    const loadTeams = () =>
      tx.query<TeamSummary & Company>(
        `select c.id, c.name, c.invite_code, c.lunch_minutes, c.created_at,
                c.email_domain, c.domain_only, c.require_2fa, c.feedback_enabled, c.feedback_slug, m.role
           from memberships m join companies c on c.id = m.company_id
          where m.user_id = $1
          order by m.created_at, c.name`,
        [userId],
      );
    let teams = await loadTeams();
    // Csapat nélkül, igazolt céges címmel: ha a cég már itt van, automatikusan bekerül.
    if (teams.length === 0 && status?.email_verified) {
      const joined = await tx.one<{ id: string | null }>("select public.join_by_domain() as id");
      if (joined?.id) teams = await loadTeams();
    }
    const auth: AuthStatus = {
      emailVerified: !!status?.email_verified,
      twoFactor: !!status?.two_factor,
      hasPassword: !!status?.has_password,
    };
    return { profile, teams, auth };
  });
  if (!base) return null;

  const active = base.teams.find((t) => t.id === wanted) ?? base.teams[0] ?? null;
  let pendingCount = 0;
  let ticketCount = 0;
  if (active) {
    // Egy adatbázis-kör: függő távollétek (adminnak) és olvasatlan ticketek (RLS: csak a láthatók).
    const counts = await withUser(
      userId,
      (tx) =>
        tx.one<{ pending: number; tickets: number }>(
          `select
             case when $3 then (select count(distinct coalesce(request_group_id::text, user_id::text))::int
                                  from schedules where company_id = $1 and approval_status = 'pending')
                  else 0 end as pending,
             (select count(*)::int from tickets t
                left join ticket_reads r on r.ticket_id = t.id and r.user_id = $2
               where t.company_id = $1 and t.status <> 'resolved'
                 and t.last_activity_by is distinct from $2
                 and (r.last_read_at is null or r.last_read_at < t.last_activity_at)) as tickets`,
          [active.id, userId, active.role === "admin"],
        ),
      active.id,
    );
    pendingCount = counts?.pending ?? 0;
    ticketCount = counts?.tickets ?? 0;
  }

  const company: Company | null = active
    ? {
        id: active.id,
        name: active.name,
        invite_code: active.invite_code,
        lunch_minutes: active.lunch_minutes,
        created_at: active.created_at,
        email_domain: active.email_domain,
        domain_only: active.domain_only,
        require_2fa: active.require_2fa,
        feedback_enabled: active.feedback_enabled,
        feedback_slug: active.feedback_slug,
      }
    : null;
  return {
    userId,
    profile: { ...base.profile, company_id: active?.id ?? null, role: active?.role ?? "member" },
    company,
    teams: base.teams.map((t) => ({ id: t.id, name: t.name, role: t.role })),
    pendingCount,
    ticketCount,
    auth: base.auth,
    needsTwoFactor: !!active?.require_2fa && base.auth.hasPassword && !base.auth.twoFactor,
  };
});

export type MemberContext = SessionContext & { company: Company };

/** Bejelentkezett felhasználó – különben a belépőoldalra irányít. */
export async function requireSession(): Promise<SessionContext> {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  return ctx;
}

/** Bejelentkezett, és van aktív csapata – különben a kezdőlapra (üres felület). */
export async function requireMember(): Promise<MemberContext> {
  const ctx = await requireSession();
  if (!ctx.company) redirect("/");
  if (ctx.needsTwoFactor) redirect(SECURITY_PATH);
  return ctx as MemberContext;
}

export async function requireAdmin(): Promise<MemberContext> {
  const ctx = await requireMember();
  if (ctx.profile.role !== "admin") redirect("/");
  return ctx;
}

/** Tranzakció a felhasználó és az AKTÍV csapat kontextusában (RLS). */
export function withMember<T>(ctx: { userId: string; company: { id: string } | null }, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withUser(ctx.userId, fn, ctx.company?.id ?? null);
}

/** Nyílt átirányítás elleni védelem: csak relatív, saját útvonal. */
export function safeNext(next: unknown, fallback = "/"): string {
  if (typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
