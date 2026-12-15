"use client";

import { useActionState, useEffect, useRef } from "react";
import { customerReplyAction } from "@/app/visszajelzes/actions";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";

export function CustomerReplyForm({ token }: { token: string }) {
  const [state, action] = useActionState(customerReplyAction, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.sentAt) ref.current?.reset();
  }, [state?.sentAt]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <Textarea name="body" required rows={4} maxLength={10000} placeholder="Írj a csapatnak…" aria-label="Üzenet" />
      <FormMessage state={state} />
      <SubmitButton pendingText="Küldés…">Küldés</SubmitButton>
    </form>
  );
}
