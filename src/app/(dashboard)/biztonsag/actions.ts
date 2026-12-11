"use server";

import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getAuth } from "@/lib/auth/server";
import { withUser } from "@/lib/db";
import { allowCodeEmail, RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { setActiveTeamCookie } from "@/lib/teams";
import type { FormState } from "@/components/ui/form-message";

export type VerifyState = (FormState & { codeSent?: boolean }) | null;

/** Email igazolás 1. lépés: kód a fiók címére. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- a useActionState aláírása miatt kell
export async function sendEmailCodeAction(_prev: VerifyState): Promise<VerifyState> {
  const ctx = await requireSession();
  if (ctx.auth.emailVerified) return { success: "Az email címed már igazolva van." };
  if (!(await allowCodeEmail(ctx.profile.email))) return { error: RATE_LIMIT_MESSAGE };
  const { error } = await getAuth().emailOtp.sendVerificationOtp({ email: ctx.profile.email, type: "email-verification" });
  if (error) {
    console.error("[auth] igazoló kód", error.message);
    return { error: "Most nem tudunk emailt küldeni. Próbáld újra pár perc múlva." };
  }
  return { codeSent: true, success: `Elküldtük a kódot ide: ${ctx.profile.email}` };
}

/** Email igazolás 2. lépés: kód ellenőrzése, utána csatlakozás a céges domain alapján. */
export async function verifyEmailCodeAction(_prev: VerifyState, formData: FormData): Promise<VerifyState> {
  const ctx = await requireSession();
  const otp = String(formData.get("otp") ?? "").trim();
  if (!/^\d{6}$/.test(otp)) return { codeSent: true, error: "A kód 6 számjegyből áll." };
  const { error } = await getAuth().emailOtp.verifyEmail({ email: ctx.profile.email, otp });
  if (error) {
    const expired = /expired/i.test(error.message);
    return { codeSent: true, error: expired ? "A kód lejárt. Kérj újat." : "Hibás kód. Ellenőrizd, és próbáld újra." };
  }
  const joined = await withUser(ctx.userId, async (tx) =>
    (await tx.one<{ id: string | null }>("select public.join_by_domain() as id"))?.id ?? null,
  ).catch(() => null);
  revalidatePath("/", "layout");
  if (joined) {
    await setActiveTeamCookie(joined);
    redirect("/");
  }
  return { success: "Az email címed igazolva." };
}

export type TwoFactorSetupState =
  | (FormState & {
      /** A hitelesítő alkalmazásba beolvasandó QR-kód (SVG) és a kézzel beírható kulcs. */
      qrSvg?: string;
      secret?: string;
      backupCodes?: string[];
      done?: boolean;
    })
  | null;

/** 2FA bekapcsolás 1. lépés: jelszó megerősítése, QR-kód és tartalékkódok. */
export async function startTwoFactorAction(_prev: TwoFactorSetupState, formData: FormData): Promise<TwoFactorSetupState> {
  const ctx = await requireSession();
  if (ctx.auth.twoFactor) return { done: true, success: "A kétlépcsős azonosítás már be van kapcsolva." };
  const password = String(formData.get("password") ?? "");
  if (ctx.auth.hasPassword && !password) return { error: "Add meg a jelszavad." };
  const { data, error } = await getAuth().twoFactor.enable(ctx.auth.hasPassword ? { password } : {});
  if (error) {
    return { error: /password/i.test(error.message) ? "Hibás jelszó." : "Most nem sikerült elindítani. Próbáld újra." };
  }
  const { totpURI, backupCodes } = data as { totpURI: string; backupCodes: string[] };
  const qrSvg = await QRCode.toString(totpURI, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const secret = new URL(totpURI).searchParams.get("secret") ?? "";
  return { qrSvg, secret, backupCodes };
}

/** 2FA bekapcsolás 2. lépés: az első kód az alkalmazásból – ezzel lesz aktív. */
export async function confirmTwoFactorAction(prev: TwoFactorSetupState, formData: FormData): Promise<TwoFactorSetupState> {
  await requireSession();
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { ...prev, error: "A kód 6 számjegyből áll.", success: undefined };
  const { error } = await getAuth().twoFactor.verifyTotp({ code });
  if (error) return { ...prev, error: "Hibás kód. Nézd meg újra az alkalmazásban (a kód 30 másodpercenként változik).", success: undefined };
  revalidatePath("/", "layout");
  return { done: true, success: "Kész! A kétlépcsős azonosítás bekapcsolva." };
}

/** 2FA kikapcsolása – ha egyik csapata sem teszi kötelezővé. */
export async function disableTwoFactorAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireSession();
  const required = await withUser(ctx.userId, (tx) =>
    tx.one<{ name: string }>(
      `select c.name from memberships m join companies c on c.id = m.company_id
        where m.user_id = $1 and c.require_2fa order by c.name limit 1`,
      [ctx.userId],
    ),
  );
  if (required) return { error: `A(z) ${required.name} csapatban kötelező, ezért nem kapcsolható ki.` };
  const password = String(formData.get("password") ?? "");
  if (ctx.auth.hasPassword && !password) return { error: "Add meg a jelszavad." };
  const { error } = await getAuth().twoFactor.disable(ctx.auth.hasPassword ? { password } : {});
  if (error) return { error: /password/i.test(error.message) ? "Hibás jelszó." : "Nem sikerült kikapcsolni. Próbáld újra." };
  revalidatePath("/", "layout");
  return { success: "A kétlépcsős azonosítás kikapcsolva." };
}
