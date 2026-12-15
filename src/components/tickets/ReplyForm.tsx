"use client";

import { useActionState, useEffect, useRef } from "react";
import { Lock } from "lucide-react";
import { addTicketMessageAction } from "@/app/(dashboard)/tickets/actions";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";

/** Válasz a ticketre; adminnak/felelősnek belső megjegyzés kapcsolóval. */
export function ReplyForm({ ticketId, canInternal, placeholder }: { ticketId: string; canInternal: boolean; placeholder: string }) {
  const [state, action] = useActionState(addTicketMessageAction, null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.sentAt) formRef.current?.reset();
  }, [state?.sentAt]);

  return (
    <form ref={formRef} action={action} className="space-y-3">
      <input type="hidden" name="ticketId" value={ticketId} />
      <Textarea name="body" required rows={4} maxLength={10000} placeholder={placeholder} aria-label="Üzenet" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        {canInternal ? (
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" name="internal" className="h-4 w-4 accent-ink" />
            <Lock aria-hidden className="h-4 w-4" /> Belső megjegyzés (a beküldő nem látja)
          </label>
        ) : (
          <span />
        )}
        <SubmitButton pendingText="Küldés…">Küldés</SubmitButton>
      </div>
      <FormMessage state={state?.error ? state : null} />
    </form>
  );
}
