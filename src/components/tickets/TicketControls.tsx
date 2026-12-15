"use client";

import { useActionState } from "react";
import { updateTicketAction } from "@/app/(dashboard)/tickets/actions";
import { FormMessage } from "@/components/ui/form-message";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  PRIORITY_LABEL,
  STATUS_LABEL,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/ticket-meta";

const selectClass =
  "h-11 w-full rounded-lg border-2 border-ink bg-white px-3 text-[15px] font-medium focus-visible:shadow-brutal-sm focus-visible:outline-none disabled:opacity-60";

/** Állapot (felelős és admin), prioritás és felelős (csak admin). */
export function TicketControls({
  ticketId,
  status,
  priority,
  assigneeId,
  members,
  isAdmin,
}: {
  ticketId: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string | null;
  members: { id: string; full_name: string }[];
  isAdmin: boolean;
}) {
  const [state, action] = useActionState(updateTicketAction, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="ticketId" value={ticketId} />
      <div className="space-y-1.5">
        <Label htmlFor="tc-status">Állapot</Label>
        <select id="tc-status" name="status" defaultValue={status} className={selectClass}>
          {TICKET_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="tc-assignee">Felelős</Label>
        {/* Nem adminnál a tiltott mezőt a böngésző nem küldi el, ezért rejtett mezőben is átadjuk. */}
        {!isAdmin && <input type="hidden" name="assignee" value={assigneeId ?? ""} />}
        <select
          id="tc-assignee"
          name={isAdmin ? "assignee" : undefined}
          defaultValue={assigneeId ?? ""}
          disabled={!isAdmin}
          className={selectClass}
        >
          <option value="">Nincs kiosztva</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="tc-priority">Prioritás</Label>
        {!isAdmin && <input type="hidden" name="priority" value={priority} />}
        <select
          id="tc-priority"
          name={isAdmin ? "priority" : undefined}
          defaultValue={priority}
          disabled={!isAdmin}
          className={selectClass}
        >
          {TICKET_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
      </div>
      <FormMessage state={state} />
      <SubmitButton className="w-full" pendingText="Mentés…">
        Mentés
      </SubmitButton>
    </form>
  );
}
