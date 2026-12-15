/**
 * Integrációs teszt: a VALÓDI server actionök és az iCal route egy helyi
 * Postgresen (db/migrations). A Better Auth munkamenetet, a sütiket és a
 * Vercel Blobot helyettesítjük; minden más (SQL, RLS, triggerek) éles kód.
 *
 * Futtatás: bash db/tests/run-integration.sh
 * (Neon-szerű jogosultságokkal: TEST_DATABASE_URL = korlátozott tulajdonos,
 *  TEST_SETUP_DATABASE_URL = superuser az auth tesztadatokhoz.)
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";

// Mindig jövőbeli dátumok (a lezárt, múltbeli távollét nem vonható vissza): egy legalább 3 hét múlva kezdődő hétfőtől.
const BASE_MONDAY = (() => {
  const d = new Date();
  d.setUTCHours(12, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 21);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d;
})();
/** A bázis-hétfőhöz képest `n` nappal későbbi nap (ISO). */
const day = (n: number) => {
  const d = new Date(BASE_MONDAY);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const DB = process.env.TEST_DATABASE_URL;
const run = DB ? describe : describe.skip;

// ---- helyettesítések -------------------------------------------------------
const session = { userId: null as string | null };
// A session email címe egyezik a better_auth."user" címmel (mint élesben)
const SESSION_EMAILS: Record<string, string> = {
  "00000000-0000-0000-0000-0000000000a1": "anna@acme.hu",
  "00000000-0000-0000-0000-0000000000b1": "bela@acme.hu",
  "00000000-0000-0000-0000-0000000000d1": "dani@acme.hu",
};
// Sütik felhasználónként (az aktív csapat sütije)
const jars = new Map<string, Map<string, string>>();
const jar = () => {
  const key = session.userId ?? "anon";
  if (!jars.has(key)) jars.set(key, new Map());
  return jars.get(key)!;
};
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar().has(name) ? { name, value: jar().get(name)! } : undefined),
    set: (name: string, value: string) => void jar().set(name, value),
    delete: (name: string) => void jar().delete(name),
  }),
  headers: async () => new Headers(),
}));
vi.mock("server-only", () => ({}));
// after(): a válasz utáni munka – tesztben összegyűjtjük, és kézzel futtatjuk le.
const afterQueue: (() => Promise<unknown> | unknown)[] = [];
vi.mock("next/server", async (orig) => ({
  ...(await orig<typeof import("next/server")>()),
  after: (fn: () => Promise<unknown> | unknown) => void afterQueue.push(fn),
}));
const flushAfter = async () => {
  while (afterQueue.length) await afterQueue.shift()!();
};
// Kimenő levelek: rögzítjük (a küldés maga a valódi kód – kulcs nélkül „not_configured”).
const mails: { to: string; subject: string; text: string }[] = [];
vi.mock("@/lib/email", async (orig) => {
  const real = await orig<typeof import("@/lib/email")>();
  return {
    ...real,
    sendEmail: async (m: { to: string; subject: string; html: string; text: string }) => {
      mails.push(m);
      return real.sendEmail(m);
    },
  };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error(`REDIRECT:${url}`), { digest: `NEXT_REDIRECT;${url}` });
  },
}));
vi.mock("@/lib/auth/server", () => ({
  getAuth: () => ({
    getSession: async () => ({
      data: session.userId
        ? {
            user: {
              id: session.userId,
              email: SESSION_EMAILS[session.userId] ?? `${session.userId.slice(-2)}@test.hu`,
              name: "Teszt Elek",
              emailVerified: false,
            },
          }
        : null,
    }),
    updateUser: async () => ({}),
    signOut: async () => ({ data: null, error: null }),
    // Belépés: a mock a jelenlegi session felhasználóját adja vissza (mint a Better Auth válasza)
    signIn: {
      email: async () => ({
        data: { token: "t", user: { id: session.userId, email: SESSION_EMAILS[session.userId!], name: "Teszt Elek" } },
        error: null,
      }),
    },
  }),
}));
const blobs = new Map<string, File>();
vi.mock("@/lib/blob", () => ({
  uploadPrivate: async (p: string, f: File) => void blobs.set(p, f),
  deletePrivate: async (ps: string[]) => ps.forEach((p) => blobs.delete(p)),
  signedReadUrl: async (p: string, ttl: number) => `https://blob.test/${p}?ttl=${ttl}`,
}));
// React cache() kérésenként memoizál – tesztben minden hívás friss legyen.
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(fn: T) => fn }));

const ANNA = "00000000-0000-0000-0000-0000000000a1"; // admin
const BELA = "00000000-0000-0000-0000-0000000000b1"; // member
const DANI = "00000000-0000-0000-0000-0000000000d1"; // member
const as = (id: string) => (session.userId = id);
const fd = (o: Record<string, string | File>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};

async function expectRedirect(p: Promise<unknown>, to: string) {
  await expect(p).rejects.toThrow(`REDIRECT:${to}`);
}

run("integráció (helyi Postgres)", () => {
  let pool: Pool;

  beforeAll(async () => {
    process.env.DATABASE_URL = DB;
    process.env.NEXT_PUBLIC_SITE_URL = "https://kibent.test";
    // A tesztadatok beszúrásához (better_auth."user") külön, magasabb jogú kapcsolat is megadható.
    pool = new Pool({ connectionString: process.env.TEST_SETUP_DATABASE_URL ?? DB });
    await pool.query(
      `insert into better_auth."user" (id, email, name, "emailVerified") values
        ($1, 'anna@acme.hu', 'Kovács Anna', true), ($2, 'bela@acme.hu', 'Nagy Béla', true), ($3, 'dani@acme.hu', 'Tóth Dani', true)`,
      [ANNA, BELA, DANI],
    );
  });

  it("profil trigger nélkül: az első belépés létrehozza (ensure_profile)", async () => {
    const ERIK = "00000000-0000-0000-0000-0000000000e1";
    await pool.query(`insert into better_auth."user" (id, email, name, "emailVerified") values ($1, 'e1@test.hu', 'Erik', true)`, [ERIK]);
    expect((await pool.query("select 1 from profiles where id = $1", [ERIK])).rowCount).toBe(0);

    const { getSessionContext } = await import("@/lib/auth");
    as(ERIK);
    const ctx = await getSessionContext();
    expect(ctx?.profile).toMatchObject({ id: ERIK, full_name: "Teszt Elek", role: "member", company_id: null });
    expect(ctx?.company).toBeNull();
    expect(ctx?.teams).toEqual([]);
  });

  it("üres felület -> csapat létrehozása -> meghívó email címre -> elfogadás", async () => {
    const { createCompanyAction, acceptInvitationAction, signInAction, switchTeamAction } = await import(
      "@/app/(auth)/actions"
    );
    const { sendInvitationsAction } = await import("@/app/(dashboard)/settings/actions");
    const { getSessionContext } = await import("@/lib/auth");
    const { getInvitePreview } = await import("@/lib/invitations");
    const InvitePage = (await import("@/app/invite/[token]/page")).default;

    as(ANNA);
    expect((await getSessionContext())?.company).toBeNull(); // üres felület
    await expectRedirect(createCompanyAction(null, fd({ name: "Acme Kft." })), "/");
    expect((await getSessionContext())?.company?.name).toBe("Acme Kft.");
    expect((await getSessionContext())?.profile.role).toBe("admin");

    expect(await sendInvitationsAction(null, fd({ emails: "bela@acme.hu, nem-email" }))).toMatchObject({
      error: expect.stringContaining("Érvénytelen email cím"),
    });
    const sent = await sendInvitationsAction(null, fd({ emails: "Bela@Acme.hu,\ndani@acme.hu" }));
    // Emailküldés nincs beállítva a tesztben -> a link kimásolható
    expect(sent?.results?.map((r) => [r.email, r.status])).toEqual([
      ["bela@acme.hu", "link"],
      ["dani@acme.hu", "link"],
    ]);
    const belaToken = sent!.results![0]!.url!.split("/invite/")[1]!;
    const daniToken = sent!.results![1]!.url!.split("/invite/")[1]!;

    // Újraküldés ugyanarra a címre nem duplikál
    await sendInvitationsAction(null, fd({ emails: "bela@acme.hu" }));
    expect((await pool.query("select count(*)::int as n from company_invitations where email = 'bela@acme.hu'")).rows[0].n).toBe(1);

    // Bejelentkezés előtt: a belépő oldalra visz (ott kitölti az email címet)
    expect(await getInvitePreview(belaToken)).toMatchObject({
      email: "bela@acme.hu",
      companyName: "Acme Kft.",
      expired: false,
      hasAccount: true,
    });
    session.userId = null;
    await expectRedirect(InvitePage({ params: Promise.resolve({ token: belaToken }) }), `/login?next=%2Finvite%2F${belaToken}`);

    // Más fiókkal megnyitva nem csatlakozik automatikusan, figyelmeztet
    as(DANI);
    const other = JSON.stringify(await InvitePage({ params: Promise.resolve({ token: belaToken }) }));
    expect(other).toContain("bela@acme.hu");
    expect((await getSessionContext())?.company).toBeNull(); // nincs automatikus csatlakozás email alapján

    // Belépett meghívott: elfogad -> a csapatban van
    as(BELA);
    await expectRedirect(acceptInvitationAction(null, fd({ token: belaToken })), "/");
    expect((await getSessionContext())?.company?.name).toBe("Acme Kft.");
    expect((await getSessionContext())?.profile.role).toBe("member");
    // Felhasznált meghívó újra: már tag -> nem hiba
    await expectRedirect(acceptInvitationAction(null, fd({ token: belaToken })), "/");

    // Belépés a meghívó linkről: rögtön csatlakozik
    as(DANI);
    await expectRedirect(
      signInAction(null, fd({ email: "dani@acme.hu", password: "titkos-jelszo", next: `/invite/${daniToken}` })),
      "/",
    );
    expect((await getSessionContext())?.company?.name).toBe("Acme Kft.");

    // Több csapat: Dani létrehoz egy sajátot, arra vált, majd vissza
    await expectRedirect(createCompanyAction(null, fd({ name: "Dani csapata" })), "/");
    expect((await getSessionContext())?.company?.name).toBe("Dani csapata");
    expect((await getSessionContext())?.teams.map((t) => [t.name, t.role])).toEqual([
      ["Acme Kft.", "member"],
      ["Dani csapata", "admin"],
    ]);
    const acmeId = (await getSessionContext())!.teams[0]!.id;
    await expectRedirect(switchTeamAction(fd({ teamId: acmeId })), "/");
    expect((await getSessionContext())?.company?.name).toBe("Acme Kft.");
    // Idegen csapatra nem válthat
    const foreign = (await pool.query("select id from companies where name = 'Dani csapata'")).rows[0].id;
    as(BELA);
    await expectRedirect(switchTeamAction(fd({ teamId: foreign })), "/");
    expect((await getSessionContext())?.company?.name).toBe("Acme Kft.");

    // Member nem hívhat meg
    await expectRedirect(sendInvitationsAction(null, fd({ emails: "x@pelda.hu" })), "/");
  });

  it("munkaidő és ebédszünet", async () => {
    const { saveWorkHoursAction, updateLunchMinutesAction } = await import("@/app/(dashboard)/settings/actions");
    as(BELA);
    await expectRedirect(updateLunchMinutesAction(null, fd({ minutes: "45" })), "/");
    as(ANNA);
    expect(await updateLunchMinutesAction(null, fd({ minutes: "37" }))).toMatchObject({ error: expect.any(String) });
    expect(await updateLunchMinutesAction(null, fd({ minutes: "45" }))).toEqual({ success: "Ebédszünet hossza elmentve." });

    as(BELA);
    const week = (lunch: string) =>
      fd({
        d1_enabled: "on", d1_start: "09:00", d1_end: "17:00", d1_lunch: lunch,
        d3_enabled: "on", d3_start: "08:30", d3_end: "16:30", d3_lunch: "",
      });
    expect(await saveWorkHoursAction(null, week("16:30"))).toMatchObject({ error: expect.stringContaining("45 perc") });
    expect(await saveWorkHoursAction(null, week("12:00"))).toEqual({ success: "Munkaidő elmentve." });
    const { rows } = await pool.query(
      "select weekday, start_time::text as s, end_time::text as e, lunch_start::text as l from work_hours where user_id = $1 order by weekday",
      [BELA],
    );
    expect(rows).toEqual([
      { weekday: 1, s: "09:00:00", e: "17:00:00", l: "12:00:00" },
      { weekday: 3, s: "08:30:00", e: "16:30:00", l: null },
    ]);
    // Újramentés felülírja (nincs duplikáció)
    expect(await saveWorkHoursAction(null, fd({ d2_enabled: "on", d2_start: "10:00", d2_end: "18:00", d2_lunch: "13:00" }))).toEqual({
      success: "Munkaidő elmentve.",
    });
    expect((await pool.query("select count(*)::int as n from work_hours where user_id = $1", [BELA])).rows[0].n).toBe(1);
  });

  it("heti rutin és gyors váltás (iroda <-> HO, visszaállítás)", async () => {
    const { saveRecurringPatternAction, setDayStatusAction } = await import("@/app/(dashboard)/actions");
    as(BELA);
    expect(
      await saveRecurringPatternAction(null, fd({ mon: "office", tue: "remote", wed: "", thu: "office", fri: "remote" })),
    ).toEqual({ success: "Heti rutin elmentve." });
    // újramentés = upsert
    expect(await saveRecurringPatternAction(null, fd({ mon: "office", tue: "office" }))).toEqual({
      success: "Heti rutin elmentve.",
    });
    expect(await setDayStatusAction(day(0), "remote")).toEqual({ ok: true });
    expect(await setDayStatusAction(day(0), "office")).toEqual({ ok: true });
    const { rows } = await pool.query("select date, status from schedules where user_id = $1", [BELA]);
    expect(rows).toEqual([{ date: expect.anything(), status: "office" }]);
    expect(await setDayStatusAction(day(0), null)).toEqual({ ok: true });
    expect((await pool.query("select 1 from schedules where user_id = $1", [BELA])).rowCount).toBe(0);
    expect(await setDayStatusAction("2026-02-30", "office")).toMatchObject({ ok: false });
  });

  it("szabadságkérelem: függő, ütközés, admin elbírálás, gyors váltás tiltva", async () => {
    const { createLeaveRequestAction, reviewRequestAction } = await import("@/app/(dashboard)/requests/actions");
    const { setDayStatusAction } = await import("@/app/(dashboard)/actions");
    as(BELA);
    const res = await createLeaveRequestAction(
      null,
      fd({ type: "vacation", startDate: day(4), endDate: day(8), note: "Karácsony" }),
    );
    expect(res).toMatchObject({ success: expect.stringContaining("3 munkanap") });
    const { rows } = await pool.query(
      "select date::text, approval_status, request_group_id from schedules where user_id = $1 order by date",
      [BELA],
    );
    expect(rows.map((r) => r.date)).toEqual([day(4), day(7), day(8)]); // hétvége kihagyva
    expect(new Set(rows.map((r) => r.approval_status))).toEqual(new Set(["pending"]));
    const groupId = rows[0].request_group_id as string;

    expect(
      await createLeaveRequestAction(null, fd({ type: "vacation", startDate: day(8), endDate: day(9) })),
    ).toMatchObject({ error: expect.stringContaining("ütközik") });
    expect(await setDayStatusAction(day(7), "office")).toMatchObject({ ok: false });

    // member nem bírálhat el
    await expectRedirect(reviewRequestAction(groupId, "approved"), "/");

    as(ANNA);
    expect(await reviewRequestAction(groupId, "approved")).toEqual({ ok: true });
    expect(await reviewRequestAction(groupId, "approved")).toMatchObject({ ok: false });
    const after = await pool.query("select distinct approval_status, reviewed_by from schedules where request_group_id = $1", [
      groupId,
    ]);
    expect(after.rows).toEqual([{ approval_status: "approved", reviewed_by: ANNA }]);
  });

  it("betegszabadság + orvosi igazolás: csak a feltöltő és az admin látja", async () => {
    const { createLeaveRequestAction, getMedicalDocUrlAction, cancelRequestAction } = await import(
      "@/app/(dashboard)/requests/actions"
    );
    as(BELA);
    const pdf = new File([new Uint8Array([37, 80, 68, 70])], "Orvosi igazolás.pdf", { type: "application/pdf" });
    const res = await createLeaveRequestAction(
      null,
      fd({ type: "sick", startDate: day(14), endDate: day(15), file: pdf }),
    );
    expect(res).toMatchObject({ success: expect.stringContaining("Betegszabadság rögzítve") });
    const doc = (await pool.query("select id, storage_path, request_group_id from medical_documents")).rows[0];
    expect(doc.storage_path).toMatch(new RegExp(`^[0-9a-f-]{36}/${BELA}/${doc.request_group_id}/[0-9a-f-]{36}-Orvosi_igazolas\\.pdf$`));
    expect(blobs.has(doc.storage_path)).toBe(true);

    expect(await getMedicalDocUrlAction(doc.id)).toMatchObject({ ok: true, url: expect.stringContaining("ttl=60") });
    as(DANI);
    expect(await getMedicalDocUrlAction(doc.id)).toMatchObject({ ok: false });
    as(ANNA);
    expect(await getMedicalDocUrlAction(doc.id)).toMatchObject({ ok: true });

    // rossz fájltípus
    as(BELA);
    const exe = new File(["x"], "virus.exe", { type: "application/x-msdownload" });
    expect(
      await createLeaveRequestAction(null, fd({ type: "sick", startDate: day(16), endDate: day(16), file: exe })),
    ).toMatchObject({ error: expect.stringContaining("PDF, JPG vagy PNG") });

    // visszavonás törli a fájlt is
    expect(await cancelRequestAction(doc.request_group_id)).toEqual({ ok: true });
    expect(blobs.has(doc.storage_path)).toBe(false);
    expect((await pool.query("select 1 from medical_documents")).rowCount).toBe(0);
  });

  it("oldalak adatbetöltése (naptár, kérelmek, beállítások) RLS alatt", async () => {
    const DashboardPage = (await import("@/app/(dashboard)/page")).default;
    const RequestsPage = (await import("@/app/(dashboard)/requests/page")).default;
    const SettingsPage = (await import("@/app/(dashboard)/settings/page")).default;
    as(DANI);
    const dash = await DashboardPage({ searchParams: Promise.resolve({ view: "month", date: day(4) }) });
    // Adatvédelem: Béla szabadságának megjegyzése („Karácsony”) nem jut el egy másik taghoz
    const seen = new WeakSet();
    const payload = JSON.stringify(dash, (_k, v) => {
      if (typeof v === "object" && v !== null) { if (seen.has(v)) return undefined; seen.add(v); }
      return typeof v === "function" ? undefined : v;
    });
    expect(payload).toContain(day(4));
    expect(payload).not.toContain("Karácsony");
    await expect(RequestsPage()).resolves.toBeTruthy();
    await expect(SettingsPage()).resolves.toBeTruthy();
    as(ANNA);
    await expect(RequestsPage()).resolves.toBeTruthy();
    const { getSessionContext } = await import("@/lib/auth");
    expect((await getSessionContext())?.pendingCount).toBe(0);
  });

  it("beállítások: szerepkör, utolsó admin védelme, tag eltávolítása", async () => {
    const { setMemberRoleAction, removeMemberAction, updateCompanyNameAction } = await import(
      "@/app/(dashboard)/settings/actions"
    );
    as(ANNA);
    expect(await setMemberRoleAction(ANNA, "member")).toMatchObject({ ok: false, error: expect.stringContaining("legalább egy") });
    expect(await updateCompanyNameAction(null, fd({ name: "Acme Zrt." }))).toEqual({ success: "Csapatnév elmentve." });
    expect(await setMemberRoleAction(DANI, "admin")).toEqual({ ok: true });
    as(BELA);
    await expectRedirect(removeMemberAction(DANI), "/");
    as(DANI);
    expect(await removeMemberAction(BELA)).toEqual({ ok: true });
    expect((await pool.query("select count(*)::int as n from memberships where user_id = $1", [BELA])).rows[0].n).toBe(0);
    as(BELA);
    const { getSessionContext } = await import("@/lib/auth");
    expect((await getSessionContext())?.company).toBeNull(); // vissza az üres felületre
  });

  it("iCal feed: token alapján, csapat opcióval, ismeretlen tokenre 404", async () => {
    const { GET } = await import("@/app/api/ical/[token]/calendar.ics/route");
    const { NextRequest } = await import("next/server");
    const { rows } = await pool.query("select ical_token from profiles where id = $1", [ANNA]);
    const acme = (await pool.query("select id from companies where name like 'Acme%'")).rows[0].id as string;
    const daniTeam = (await pool.query("select id from companies where name = 'Dani csapata'")).rows[0].id as string;
    await pool.query(`insert into schedules (company_id, user_id, date, status) values ($1, $2, current_date, 'office')`, [
      acme,
      DANI,
    ]);
    const call = (token: string, q = "") =>
      GET(new NextRequest(`https://kibent.test/api/ical/${token}/calendar.ics${q}`), {
        params: Promise.resolve({ token }),
      });

    const own = await call(rows[0].ical_token);
    expect(own.status).toBe(200);
    expect(own.headers.get("content-type")).toContain("text/calendar");
    const ownBody = await own.text();
    expect(ownBody).toContain("X-WR-CALNAME:Kibent – Acme Zrt.");
    expect(ownBody).not.toMatch(/SUMMARY:\[Kibent\] .+ – Iroda/);

    const team = await (await call(rows[0].ical_token, "?team=1")).text();
    // A név a profilból jön (triggeres környezetben „Tóth Dani”, trigger nélkül a session neve).
    expect(team).toMatch(/SUMMARY:\[Kibent\] .+ – Iroda/);

    // Csapat kiválasztása (?c=): Dani saját csapata, illetve olyan csapat, aminek nem tagja -> 404
    const daniToken = (await pool.query("select ical_token from profiles where id = $1", [DANI])).rows[0].ical_token;
    expect(await (await call(daniToken, `?c=${daniTeam}`)).text()).toContain("X-WR-CALNAME:Kibent – Dani csapata");
    expect((await call(rows[0].ical_token, `?c=${daniTeam}`)).status).toBe(404);

    expect((await call("00000000-0000-0000-0000-000000000000")).status).toBe(404);
    expect((await call("nem-uuid")).status).toBe(404);
  });

  it("kilépés a csapatból: egyetlen admin nem léphet ki, az utolsó taggal a csapat törlődik", async () => {
    const { leaveTeamAction } = await import("@/app/(dashboard)/settings/actions");
    const { createCompanyAction } = await import("@/app/(auth)/actions");
    const { getSessionContext } = await import("@/lib/auth");
    // Erik: saját csapat, egyedül -> kilépéskor törlődik
    as("00000000-0000-0000-0000-0000000000e1");
    await expectRedirect(createCompanyAction(null, fd({ name: "Egyszemélyes" })), "/");
    await expectRedirect(leaveTeamAction(), "/");
    expect((await pool.query("select 1 from companies where name = 'Egyszemélyes'")).rowCount).toBe(0);
    expect((await getSessionContext())?.company).toBeNull();
    // Acme: Dani és Anna admin (Béla eltávolítva). Anna kiléphet, utána Dani az egyetlen admin.
    as(ANNA);
    await expectRedirect(leaveTeamAction(), "/");
    // Új tag mellett az egyetlen admin (Dani) nem léphet ki
    const acme = (await pool.query("select id from companies where name like 'Acme%'")).rows[0].id;
    await pool.query("insert into memberships (user_id, company_id, role) values ($1, $2, 'member')", [BELA, acme]);
    as(DANI);
    jar().set("kibent_team", acme);
    expect(await leaveTeamAction()).toMatchObject({ ok: false, error: expect.stringContaining("egyetlen adminisztrátor") });
    expect((await pool.query("select count(*)::int as n from memberships where user_id = $1", [ANNA])).rows[0].n).toBe(0);
    expect((await pool.query("select 1 from companies where name like 'Acme%'")).rowCount).toBe(1);
  });

  it("fiók törlése: egyetlen admin nem törölhet, egyedüli csapat vele törlődik", async () => {
    const { deleteAccountAction } = await import("@/app/(dashboard)/settings/actions");
    const { createCompanyAction } = await import("@/app/(auth)/actions");
    // Dani: Acme egyetlen adminja, és van más tag (Béla) -> tiltva
    as(DANI);
    expect(await deleteAccountAction("dani@acme.hu")).toMatchObject({ ok: false, error: expect.stringContaining("egyetlen adminisztrátor") });
    // Rossz megerősítő email
    const FERI = "00000000-0000-0000-0000-0000000000f1";
    await pool.query(`insert into better_auth."user" (id, email, name, "emailVerified") values ($1, 'f1@test.hu', 'Feri', true)`, [FERI]);
    as(FERI);
    await expectRedirect(createCompanyAction(null, fd({ name: "Feri csapata" })), "/");
    expect(await deleteAccountAction("mas@cim.hu")).toMatchObject({ ok: false });
    await expectRedirect(deleteAccountAction("F1@test.hu"), "/login?torolve=1");
    expect((await pool.query("select 1 from better_auth.\"user\" where id = $1", [FERI])).rowCount).toBe(0);
    expect((await pool.query("select 1 from profiles where id = $1", [FERI])).rowCount).toBe(0);
    expect((await pool.query("select 1 from companies where name = 'Feri csapata'")).rowCount).toBe(0);
  });
  it("céges belépés: domain, automatikus csatlakozás, kötelező 2FA", async () => {
    const FERI = "00000000-0000-0000-0000-0000000000f7";
    const GIZI = "00000000-0000-0000-0000-0000000000f8";
    const HUGO = "00000000-0000-0000-0000-0000000000f9";
    Object.assign(SESSION_EMAILS, { [FERI]: "feri@ceg.hu", [GIZI]: "gizi@ceg.hu", [HUGO]: "hugo@ceg.hu" });
    await pool.query(
      `insert into better_auth."user" (id, email, name, "emailVerified") values
        ($1, 'feri@ceg.hu', 'Fekete Feri', true), ($2, 'gizi@ceg.hu', 'Gál Gizi', true), ($3, 'hugo@ceg.hu', 'Hegedűs Hugó', false)`,
      [FERI, GIZI, HUGO],
    );
    await pool.query(
      `insert into better_auth.account ("accountId", "providerId", "userId", password, "updatedAt")
       values ($1::text, 'credential', $1::uuid, 'x', now()), ($2::text, 'credential', $2::uuid, 'x', now())`,
      [FERI, GIZI],
    );
    const { createCompanyAction } = await import("@/app/(auth)/actions");
    const { updateCompanySecurityAction } = await import("@/app/(dashboard)/settings/actions");
    const { getSessionContext } = await import("@/lib/auth");

    as(FERI);
    await expectRedirect(createCompanyAction(null, fd({ name: "Ceg Kft." })), "/");
    expect(await updateCompanySecurityAction(null, fd({ domain: "gmail.com" }))).toMatchObject({ error: expect.stringContaining("Ingyenes") });
    expect(await updateCompanySecurityAction(null, fd({ domain: "ceg.hu", require2fa: "on" }))).toMatchObject({
      error: expect.stringContaining("Előbb kapcsold be magadnak"),
    });
    await pool.query(`update better_auth."user" set "twoFactorEnabled" = true where id = $1`, [FERI]);
    expect(await updateCompanySecurityAction(null, fd({ domain: "@Ceg.hu", require2fa: "on" }))).toEqual({
      success: "Biztonsági beállítások elmentve.",
    });
    expect((await getSessionContext())?.company).toMatchObject({ email_domain: "ceg.hu", require_2fa: true, domain_only: false });

    // Igazolt céges cím: első belépéskor automatikusan tag; jelszavas, 2FA nélkül -> Biztonság oldal
    as(GIZI);
    const gizi = await getSessionContext();
    expect(gizi?.teams.map((t) => t.name)).toEqual(["Ceg Kft."]);
    expect(gizi?.needsTwoFactor).toBe(true);
    const RequestsPage = (await import("@/app/(dashboard)/requests/page")).default;
    await expectRedirect(RequestsPage(), "/biztonsag");
    await pool.query(`update better_auth."user" set "twoFactorEnabled" = true where id = $1`, [GIZI]);
    expect((await getSessionContext())?.needsTwoFactor).toBe(false);

    // Igazolatlan cím: nem kerül be
    as(HUGO);
    expect((await getSessionContext())?.teams).toEqual([]);
  });

  it("ticketek: belső beküldés, láthatóság, belső megjegyzés, számláló, ügyfél-visszajelzés", async () => {
    const IDA = "00000000-0000-0000-0000-0000000000c1"; // admin
    const JANI = "00000000-0000-0000-0000-0000000000c2"; // tag
    const KATA = "00000000-0000-0000-0000-0000000000c3"; // tag
    Object.assign(SESSION_EMAILS, {
      [IDA]: "ida@tkt.hu",
      [JANI]: "jani@tkt.hu",
      [KATA]: "kata@tkt.hu",
    });
    await pool.query(
      `insert into better_auth."user" (id, email, name, "emailVerified") values
        ($1, 'ida@tkt.hu', 'Ida', true), ($2, 'jani@tkt.hu', 'Jani', true), ($3, 'kata@tkt.hu', 'Kata', true)`,
      [IDA, JANI, KATA],
    );
    const { createCompanyAction } = await import("@/app/(auth)/actions");
    const {
      createTicketAction,
      addTicketMessageAction,
      updateTicketAction,
      markTicketReadAction,
    } = await import("@/app/(dashboard)/tickets/actions");
    const { updateFeedbackSettingsAction } =
      await import("@/app/(dashboard)/settings/actions");
    const { submitFeedbackAction, customerReplyAction } =
      await import("@/app/visszajelzes/actions");
    const { getSessionContext } = await import("@/lib/auth");
    const { withUser } = await import("@/lib/db");

    as(IDA);
    await expectRedirect(
      createCompanyAction(null, fd({ name: "Ticket Kft." })),
      "/",
    );
    const company = (await getSessionContext())!.company!;
    // A tagokat közvetlenül vesszük fel (a meghívást a fenti teszt lefedi); az első belépés létrehozza a profilt
    for (const u of [JANI, KATA]) {
      as(u);
      await getSessionContext();
    }
    await pool.query(
      `insert into memberships (user_id, company_id, role) values ($1, $3, 'member'), ($2, $3, 'member')`,
      [JANI, KATA, company.id],
    );
    for (const u of [JANI, KATA]) {
      as(u);
      jar().set("kibent_team", company.id);
    }
    const visible = async (u: string) => {
      as(u);
      return (
        (await withUser(
          u,
          (tx) =>
            tx.query<{ id: string; title: string }>(
              "select id, title from tickets order by number",
            ),
          company.id,
        )) ?? []
      );
    };

    // Jani beküld egy hibát
    as(JANI);
    expect(
      await createTicketAction(
        null,
        fd({ title: "x", body: "ab", kind: "bug" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    let ticketId = "";
    try {
      await createTicketAction(
        null,
        fd({
          title: "Nem tölt be a naptár",
          body: "Hétfőn üres oldal.",
          kind: "bug",
        }),
      );
    } catch (e) {
      ticketId = String((e as Error).message).replace("REDIRECT:/tickets/", "");
    }
    expect(ticketId).toMatch(/^[0-9a-f-]{36}$/);
    await flushAfter();
    expect(
      mails.some((m) => m.to === "ida@tkt.hu" && m.subject.includes("#1")),
    ).toBe(true);

    // Láthatóság: admin és beküldő igen, másik tag nem
    expect((await visible(IDA)).map((t) => t.id)).toContain(ticketId);
    expect((await visible(JANI)).map((t) => t.id)).toContain(ticketId);
    expect(await visible(KATA)).toEqual([]);

    // Ida számlálója: 1 olvasatlan; megnyitás után 0
    as(IDA);
    expect((await getSessionContext())?.ticketCount).toBe(1);
    await markTicketReadAction(ticketId);
    expect((await getSessionContext())?.ticketCount).toBe(0);

    // Kata felelős lesz -> látja; tag nem állíthat prioritást/felelőst
    expect(
      await updateTicketAction(
        null,
        fd({
          ticketId,
          status: "in_progress",
          priority: "high",
          assignee: KATA,
        }),
      ),
    ).toEqual({ success: "Mentve." });
    expect((await visible(KATA)).map((t) => t.id)).toContain(ticketId);
    as(JANI);
    expect(
      await updateTicketAction(
        null,
        fd({ ticketId, status: "resolved", priority: "low", assignee: "" }),
      ),
    ).toMatchObject({
      error: expect.any(String),
    });

    // Belső megjegyzés: a beküldő (nem admin, nem felelős) nem látja
    as(KATA);
    expect(
      await addTicketMessageAction(
        null,
        fd({ ticketId, body: "Cache gond lesz.", internal: "on" }),
      ),
    ).toMatchObject({
      success: "Belső megjegyzés elmentve.",
    });
    as(JANI);
    const janiMsgs = await withUser(
      JANI,
      (tx) =>
        tx.query<{ body: string }>(
          "select body from ticket_messages where ticket_id = $1",
          [ticketId],
        ),
      company.id,
    );
    expect(janiMsgs?.map((m) => m.body)).not.toContain("Cache gond lesz.");
    expect(
      await addTicketMessageAction(
        null,
        fd({ ticketId, body: "Köszi!", internal: "on" }),
      ),
    ).toMatchObject({ error: expect.any(String) });

    // Ügyfél-visszajelzés: kikapcsolva nincs űrlap
    as(IDA);
    expect(
      await updateFeedbackSettingsAction(null, fd({ enabled: "on" })),
    ).toMatchObject({ success: expect.any(String) });
    const slug = (await getSessionContext())!.company!.feedback_slug!;
    expect(slug).toMatch(/^[a-z0-9]{12}$/);

    mails.length = 0;
    session.userId = null;
    // Csapdamező: „siker”, de nem jön létre ticket
    expect(
      await submitFeedbackAction(
        null,
        fd({
          slug,
          name: "Bot",
          email: "bot@x.hu",
          kind: "question",
          title: "Spam spam",
          body: "spam",
          website: "http://x",
        }),
      ),
    ).toMatchObject({ done: true });
    expect(
      await submitFeedbackAction(
        null,
        fd({
          slug,
          name: "Ügyfél Ottó",
          email: "otto@ugyfel.hu",
          kind: "request",
          title: "Export kellene",
          body: "CSV exportot kérnénk.",
        }),
      ),
    ).toEqual({ done: true, email: "otto@ugyfel.hu" });
    expect(
      await submitFeedbackAction(
        null,
        fd({
          slug: "nincsilyen",
          name: "A",
          email: "a@b.hu",
          kind: "request",
          title: "Valami",
          body: "Szöveg",
        }),
      ),
    ).toMatchObject({
      error: expect.any(String),
    });
    await flushAfter();
    const ext = (
      await pool.query(
        "select id, public_token, status, source from tickets where requester_email = 'otto@ugyfel.hu'",
      )
    ).rows;
    expect(ext).toHaveLength(1);
    expect(ext[0]).toMatchObject({ status: "new", source: "external" });
    expect(
      (
        await pool.query(
          "select count(*)::int as n from tickets where title = 'Spam spam'",
        )
      ).rows[0].n,
    ).toBe(0);
    // Ügyfél visszaigazolást kap a privát linkkel, az admin értesítést
    expect(mails.find((m) => m.to === "otto@ugyfel.hu")?.text).toContain(
      `/jegy/${ext[0].public_token}`,
    );
    expect(mails.some((m) => m.to === "ida@tkt.hu")).toBe(true);

    // Csapat válasza -> ügyfél emailt kap; belső megjegyzés nem megy ki
    mails.length = 0;
    as(IDA);
    await addTicketMessageAction(
      null,
      fd({ ticketId: ext[0].id, body: "Jövő héten jön.", internal: "" }),
    );
    await addTicketMessageAction(
      null,
      fd({ ticketId: ext[0].id, body: "Titkos megjegyzés", internal: "on" }),
    );
    await flushAfter();
    expect(mails.filter((m) => m.to === "otto@ugyfel.hu")).toHaveLength(1);
    expect(mails.every((m) => !m.text.includes("Titkos megjegyzés"))).toBe(
      true,
    );

    // Válaszra vár -> ügyfél válasza visszanyitja
    await updateTicketAction(
      null,
      fd({
        ticketId: ext[0].id,
        status: "waiting",
        priority: "normal",
        assignee: "",
      }),
    );
    session.userId = null;
    expect(
      await customerReplyAction(
        null,
        fd({ token: ext[0].public_token, body: "Köszönöm!" }),
      ),
    ).toMatchObject({ success: expect.any(String) });
    expect(
      await customerReplyAction(
        null,
        fd({ token: "00000000-0000-0000-0000-000000000000", body: "x" }),
      ),
    ).toMatchObject({ error: expect.any(String) });
    expect(
      (
        await pool.query("select status from tickets where id = $1", [
          ext[0].id,
        ])
      ).rows[0].status,
    ).toBe("in_progress");
    const custView = (
      await pool.query(
        "select body from ticket_messages where ticket_id = $1 and not internal order by created_at",
        [ext[0].id],
      )
    ).rows.map((r) => r.body);
    expect(custView).toEqual([
      "CSV exportot kérnénk.",
      "Jövő héten jön.",
      "Állapot: Folyamatban",
      "Állapot: Válaszra vár",
      "Köszönöm!",
      "Állapot: Folyamatban",
    ]);
  });
});
