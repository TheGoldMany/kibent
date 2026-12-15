"use client";

import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import { createTicketAction } from "@/app/(dashboard)/tickets/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { KindPicker } from "@/components/tickets/KindPicker";

/** „Új ticket” gomb + űrlap egy ablakban. */
export function NewTicketDialog({ triggerLabel = "Új ticket" }: { triggerLabel?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Új ticket</DialogTitle>
          <DialogDescription>Hiba, kérés, ötlet vagy kérdés – az adminisztrátorok azonnal látják.</DialogDescription>
        </DialogHeader>
        {open && <NewTicketForm />}
      </DialogContent>
    </Dialog>
  );
}

function NewTicketForm() {
  const [state, action] = useActionState(createTicketAction, null);
  return (
    <form action={action} className="space-y-4">
      <KindPicker />
      <div className="space-y-2">
        <Label htmlFor="ticket-title">Röviden</Label>
        <Input id="ticket-title" name="title" required minLength={2} maxLength={200} placeholder="pl. Nem működik a nyomtató" autoFocus />
      </div>
      <div className="space-y-2">
        <Label htmlFor="ticket-body">Részletek</Label>
        <Textarea id="ticket-body" name="body" required rows={5} maxLength={10000} placeholder="Mi történt, hol, mióta? Minden segít." />
      </div>
      <FormMessage state={state} />
      <SubmitButton size="lg" className="w-full" pendingText="Küldés…">
        Beküldöm
      </SubmitButton>
    </form>
  );
}

