import "server-only";
import { withUser } from "@/lib/db";
import { acceptInvitation, setActiveTeamCookie } from "@/lib/teams";
import { inviteTokenFromPath } from "@/lib/invitations";

type AuthUser = { id?: string; email?: string; name?: string };

/**
 * Minden sikeres belépés (jelszó, 2FA kód, Google/Microsoft) után:
 * profil biztosítása, csatlakozás a céges domain alapján, és ha meghívó linkről jött,
 * a meghívó beváltása. Visszaadja, hova irányítsunk.
 *
 * A friss munkamenet sütije ebben a kérésben még nem látszik, ezért a visszakapott felhasználóval dolgozunk.
 */
export async function afterAuth(next: string, data: unknown): Promise<string> {
  const user = (data as { user?: AuthUser } | null)?.user;
  if (!user?.id) return next;
  const userId = user.id;
  let domainTeam: string | null = null;
  try {
    domainTeam = await withUser(userId, async (tx) => {
      await tx.query("select public.ensure_profile($1, $2)", [user.email ?? "", user.name ?? ""]);
      return (await tx.one<{ id: string | null }>("select public.join_by_domain() as id"))?.id ?? null;
    });
  } catch (e) {
    console.error("[auth] belépés utáni lépések", e);
    return next;
  }

  const token = inviteTokenFromPath(next);
  if (token) {
    const result = await acceptInvitation(userId, token);
    return "error" in result ? next : "/";
  }
  if (domainTeam) {
    await setActiveTeamCookie(domainTeam);
    return "/";
  }
  return next;
}
