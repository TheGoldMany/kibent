"use client";

import { useActionState } from "react";
import { MailCheck } from "lucide-react";
import { submitFeedbackAction } from "@/app/visszajelzes/actions";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { KindPicker } from "@/components/tickets/KindPicker";

/** Nyilvános visszajelzés-űrlap (ügyfeleknek, belépés nélkül). */
export function FeedbackForm({ slug, companyName }: { slug: string; companyName: string }) {
  const [state, action] = useActionState(submitFeedbackAction, null);

  if (state?.done) {
    return (
      <div role="status" className="space-y-3 text-center">
        <span className="mx-auto grid h-14 w-14 -rotate-6 place-items-center rounded-full border-2 border-ink bg-emerald-100 shadow-brutal-xs">
          <MailCheck aria-hidden className="h-6 w-6" />
        </span>
        <h2 className="font-display text-3xl font-bold">Köszönjük!</h2>
        <p className="text-[15px]">
          A(z) {companyName} csapata megkapta az üzenetedet. Emailt küldtünk ide: <b>{state.email}</b>, benne egy linkkel,
          ahol látod, hol tart, és válaszolni is tudsz.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="slug" value={slug} />
      {/* Csapdamező robotoknak: embernek láthatatlan */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Weboldal <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <KindPicker />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="fb-name">Neved</Label>
          <Input id="fb-name" name="name" maxLength={120} autoComplete="name" defaultValue={state?.values?.name} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="fb-email">Email címed</Label>
          <Input id="fb-email" name="email" type="email" required autoComplete="email" defaultValue={state?.values?.email} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="fb-title">Tárgy</Label>
        <Input id="fb-title" name="title" required minLength={2} maxLength={200} defaultValue={state?.values?.title} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="fb-body">Üzenet</Label>
        <Textarea id="fb-body" name="body" required rows={6} maxLength={10000} defaultValue={state?.values?.body} />
      </div>
      <FormMessage state={state} />
      <SubmitButton size="lg" className="w-full" pendingText="Küldés…">
        Elküldöm
      </SubmitButton>
      <p className="text-center text-xs text-muted-foreground">
        Az email címedet csak arra használjuk, hogy válaszoljunk erre az üzenetre.
      </p>
    </form>
  );
}
