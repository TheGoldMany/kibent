"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { updateCompanySecurityAction } from "@/app/(dashboard)/settings/actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

/** Admin: céges domain, „csak céges címmel”, kötelező kétlépcsős azonosítás. */
export function CompanySecurityForm({
  emailDomain,
  domainOnly,
  require2fa,
  ownDomain,
  ownEmailVerified,
}: {
  emailDomain: string | null;
  domainOnly: boolean;
  require2fa: boolean;
  /** Az admin saját email címének domainje (csak ez adható meg). */
  ownDomain: string;
  ownEmailVerified: boolean;
}) {
  const [state, action] = useActionState(updateCompanySecurityAction, null);
  const [domain, setDomain] = useState(emailDomain ?? "");
  const hasDomain = domain.trim() !== "";

  return (
    <form action={action} className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="domain">Céges email domain</Label>
        <div className="flex max-w-md items-center gap-2">
          <span className="text-lg font-semibold">@</span>
          <Input
            id="domain"
            name="domain"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder={ownDomain || "ceg.hu"}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <p className="text-sm text-muted-foreground">
          Aki igazolt @{domain.trim() || ownDomain || "ceg.hu"} címmel lép be, meghívó nélkül, automatikusan a csapat
          tagja lesz. Csak a saját címed domainjét adhatod meg
          {ownDomain ? ` (@${ownDomain})` : ""}; ingyenes levelezőt (gmail, freemail…) nem.
          {!ownEmailVerified && (
            <>
              {" "}
              Ehhez előbb{" "}
              <Link href="/biztonsag" className="font-semibold text-ink underline decoration-2 underline-offset-4">
                igazold az email címed
              </Link>
              .
            </>
          )}
        </p>
        {!hasDomain && emailDomain && (
          <p className="text-sm font-semibold">Üresen mentve kikapcsolod az automatikus csatlakozást.</p>
        )}
      </div>

      <Toggle
        name="domainOnly"
        defaultChecked={domainOnly}
        disabled={!hasDomain}
        title="Csak céges címmel lehet tag"
        text="Más címre nem küldhető meghívó, és csak céges címmel lehet csatlakozni. A meglévő tagokat nem érinti."
      />
      <Toggle
        name="require2fa"
        defaultChecked={require2fa}
        title="Kötelező a kétlépcsős azonosítás"
        text="Aki jelszóval lép be, csak a 2FA bekapcsolása után látja a csapatot. A Google/Microsoft fiókkal belépőknél a cégük rendszere védi a belépést."
      />

      <FormMessage state={state} />
      <SubmitButton pendingText="Mentés…">Mentés</SubmitButton>
    </form>
  );
}

function Toggle({
  name,
  defaultChecked,
  disabled,
  title,
  text,
}: {
  name: string;
  defaultChecked: boolean;
  disabled?: boolean;
  title: string;
  text: string;
}) {
  return (
    <label className={`flex cursor-pointer gap-3 ${disabled ? "cursor-not-allowed opacity-50" : ""}`}>
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        disabled={disabled}
        className="mt-1 h-5 w-5 shrink-0 accent-ink"
      />
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted-foreground">{text}</span>
      </span>
    </label>
  );
}
