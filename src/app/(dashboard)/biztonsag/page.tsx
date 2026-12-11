import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BadgeCheck, MailCheck, ShieldAlert, ShieldCheck } from "lucide-react";
import { Section } from "@/components/settings/Section";
import { EmailVerifyCard } from "@/components/security/EmailVerifyCard";
import { TwoFactorCard } from "@/components/security/TwoFactorCard";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Biztonság" };

export default async function SecurityPage() {
  const ctx = await requireSession();
  const { auth } = ctx;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        {!ctx.needsTwoFactor && (
          <Link href={ctx.company ? "/settings" : "/"} className="inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline">
            <ArrowLeft className="h-4 w-4" /> Vissza
          </Link>
        )}
        <h1 className="mt-2 font-display text-5xl font-bold leading-none sm:text-6xl">Biztonság</h1>
        <p className="mt-3 max-w-[56ch] text-lg">Az email címed igazolása és a kétlépcsős azonosítás.</p>
      </div>

      {ctx.needsTwoFactor && ctx.company && (
        <div role="alert" className="flex gap-3 rounded-2xl border-2 border-ink bg-bubblegum/60 p-5 shadow-brutal-sm">
          <ShieldAlert aria-hidden className="mt-0.5 h-6 w-6 shrink-0" />
          <div>
            <p className="font-semibold">A(z) {ctx.company.name} csapatban kötelező a kétlépcsős azonosítás.</p>
            <p className="mt-1 text-[15px]">Kapcsold be lent, utána rögtön folytathatod. Két perc az egész.</p>
          </div>
        </div>
      )}

      <Section
        icon={auth.emailVerified ? BadgeCheck : MailCheck}
        title="Email cím"
        description={auth.emailVerified ? `${ctx.profile.email} – igazolva.` : "Még nincs igazolva."}
      >
        {auth.emailVerified ? (
          <p className="text-[15px]">
            Az email címed igazolva van. Ha a céged beállította a domainjét, automatikusan a csapatában vagy.
          </p>
        ) : (
          <EmailVerifyCard email={ctx.profile.email} />
        )}
      </Section>

      <Section
        icon={ShieldCheck}
        title="Kétlépcsős azonosítás"
        description="Ha valaki megszerzi a jelszavad, akkor sem tud belépni a telefonod nélkül."
      >
        {auth.hasPassword || auth.twoFactor ? (
          <TwoFactorCard enabled={auth.twoFactor} hasPassword={auth.hasPassword} />
        ) : (
          <p className="text-[15px]">
            Google- vagy Microsoft-fiókkal lépsz be, jelszó nélkül. A kétlépcsős azonosítást ott kapcsold be: a Kibent
            minden belépésnél azt használja.
          </p>
        )}
      </Section>
    </div>
  );
}
