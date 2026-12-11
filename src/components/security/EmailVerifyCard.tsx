"use client";

import { useActionState } from "react";
import { sendEmailCodeAction, verifyEmailCodeAction } from "@/app/(dashboard)/biztonsag/actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";

/** Email cím igazolása kóddal (a céges domainhez való automatikus csatlakozás feltétele). */
export function EmailVerifyCard({ email }: { email: string }) {
  const [sent, send] = useActionState(sendEmailCodeAction, null);
  const [verified, verify] = useActionState(verifyEmailCodeAction, null);
  const codeSent = sent?.codeSent || verified?.codeSent;

  if (verified?.success) return <FormMessage state={verified} />;

  return (
    <div className="space-y-4">
      <p className="text-[15px]">
        Küldünk egy 6 jegyű kódot ide: <span className="font-semibold">{email}</span>. Ha a céged már használja a
        Kibentet, az igazolás után automatikusan bekerülsz a csapatba.
      </p>
      {codeSent ? (
        <form action={verify} className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="verify-otp">Kód az emailből</Label>
            <Input
              id="verify-otp"
              name="otp"
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="123456"
              className="h-12 max-w-[14rem] text-center font-wide text-xl font-semibold tracking-[0.3em]"
            />
          </div>
          <FormMessage state={verified ?? sent} />
          <div className="flex flex-wrap gap-2">
            <SubmitButton pendingText="Ellenőrzés…">Igazolom</SubmitButton>
          </div>
        </form>
      ) : (
        <form action={send} className="space-y-3">
          <FormMessage state={sent} />
          <SubmitButton pendingText="Küldés…">Kód küldése</SubmitButton>
        </form>
      )}
      {codeSent && (
        <form action={send}>
          <SubmitButton variant="ghost" size="sm" pendingText="Küldés…">
            Új kód küldése
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
