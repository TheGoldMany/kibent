"use client";

import { useActionState, useState } from "react";
import { Copy, Download } from "lucide-react";
import {
  confirmTwoFactorAction,
  disableTwoFactorAction,
  startTwoFactorAction,
} from "@/app/(dashboard)/biztonsag/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

/** Kétlépcsős azonosítás: bekapcsolás (QR-kód → első kód) vagy kikapcsolás. */
export function TwoFactorCard({ enabled, hasPassword }: { enabled: boolean; hasPassword: boolean }) {
  return enabled ? <Disable hasPassword={hasPassword} /> : <Enable hasPassword={hasPassword} />;
}

function Enable({ hasPassword }: { hasPassword: boolean }) {
  const [setup, start] = useActionState(startTwoFactorAction, null);
  const [confirm, confirmAction] = useActionState(confirmTwoFactorAction, null);

  if (confirm?.done || setup?.done) return <FormMessage state={confirm ?? setup} />;

  if (!setup?.qrSvg) {
    return (
      <form action={start} className="space-y-4">
        <p className="text-[15px]">
          Belépéskor a jelszó után egy 6 jegyű kódot is kérünk a telefonodról. Bármelyik hitelesítő alkalmazás jó:
          Google Authenticator, Microsoft Authenticator, 1Password, Bitwarden.
        </p>
        {hasPassword && (
          <div className="max-w-sm space-y-2">
            <Label htmlFor="tf-password">Jelszavad a megerősítéshez</Label>
            <Input id="tf-password" name="password" type="password" required autoComplete="current-password" />
          </div>
        )}
        <FormMessage state={setup} />
        <SubmitButton pendingText="Előkészítés…">Bekapcsolás</SubmitButton>
      </form>
    );
  }

  return (
    <div className="space-y-6">
      <ol className="grid gap-6 md:grid-cols-2">
        <li className="space-y-3">
          <p className="font-semibold">1. Olvasd be a QR-kódot a hitelesítő alkalmazással</p>
          <div
            className="w-48 rounded-xl border-2 border-ink bg-white p-2 shadow-brutal-xs [&>svg]:h-auto [&>svg]:w-full"
            // A QR-kódot a szerver generálja a saját adatainkból (nem felhasználói HTML).
            dangerouslySetInnerHTML={{ __html: setup.qrSvg }}
          />
          <p className="text-sm">
            Nem tudod beolvasni? Írd be kézzel ezt a kulcsot:
            <code className="mt-1 block break-all rounded-lg border-2 border-ink bg-cotton px-2 py-1 font-mono text-xs">
              {setup.secret}
            </code>
          </p>
        </li>
        <li className="space-y-3">
          <p className="font-semibold">2. Mentsd el a tartalékkódokat</p>
          <p className="text-sm">
            Ha elveszíted a telefonod, ezekkel tudsz belépni. Mindegyik egyszer használható. Tedd biztonságos helyre,
            például a jelszókezelődbe.
          </p>
          <BackupCodes codes={setup.backupCodes ?? []} />
        </li>
      </ol>
      <form action={confirmAction} className="space-y-3 border-t-2 border-ink/10 pt-5">
        <p className="font-semibold">3. Írd be a kódot, amit az alkalmazás mutat</p>
        <Input
          name="code"
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="123456"
          aria-label="Kód az alkalmazásból"
          className="h-12 max-w-[14rem] text-center font-wide text-xl font-semibold tracking-[0.3em]"
        />
        <FormMessage state={confirm} />
        <SubmitButton pendingText="Ellenőrzés…">Bekapcsolás befejezése</SubmitButton>
      </form>
    </div>
  );
}

function BackupCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const text = codes.join("\n");
  return (
    <div className="space-y-2">
      <ul className="grid grid-cols-2 gap-1 rounded-xl border-2 border-ink bg-cotton p-3 font-mono text-sm">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            void navigator.clipboard.writeText(text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            })
          }
        >
          <Copy /> {copied ? "Másolva" : "Másolás"}
        </Button>
        <Button asChild variant="outline" size="sm">
          <a href={`data:text/plain;charset=utf-8,${encodeURIComponent(`Kibent tartalékkódok\n\n${text}\n`)}`} download="kibent-tartalekkodok.txt">
            <Download /> Letöltés
          </a>
        </Button>
      </div>
    </div>
  );
}

function Disable({ hasPassword }: { hasPassword: boolean }) {
  const [state, action] = useActionState(disableTwoFactorAction, null);
  const [open, setOpen] = useState(false);
  if (state?.success) return <FormMessage state={state} />;
  return (
    <div className="space-y-4">
      <p className="text-[15px]">
        <span className="font-semibold">Bekapcsolva.</span> Belépéskor a jelszó után a hitelesítő alkalmazás kódját is
        kérjük.
      </p>
      {open ? (
        <form action={action} className="space-y-3">
          {hasPassword && (
            <div className="max-w-sm space-y-2">
              <Label htmlFor="tf-off-password">Jelszavad a megerősítéshez</Label>
              <Input id="tf-off-password" name="password" type="password" required autoComplete="current-password" />
            </div>
          )}
          <FormMessage state={state} />
          <div className="flex flex-wrap gap-2">
            <SubmitButton variant="destructive" pendingText="Kikapcsolás…">
              Kikapcsolom
            </SubmitButton>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Mégse
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          Kikapcsolás
        </Button>
      )}
    </div>
  );
}
