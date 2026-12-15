"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember, withMember } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db";
import { notifyTicket } from "@/lib/tickets";
import { messageSchema, newTicketSchema, updateTicketSchema, type TicketStatus } from "@/lib/ticket-meta";
import { firstError, uuidSchema } from "@/lib/validations";
import type { FormState } from "@/components/ui/form-message";

/** Új belső ticket az aktív csapatban; utána a ticket oldalára visz. */
export async function createTicketAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newTicketSchema.safeParse({
    title: formData.get("title"),
    body: formData.get("body"),
    kind: formData.get("kind"),
  });
  if (!parsed.success) return { error: firstError(parsed.error) };
  const ctx = await requireMember();
  let id: string;
  try {
    const row = await withMember(ctx, (tx) =>
      tx.one<{ id: string }>("select public.create_ticket($1, $2, $3) as id", [
        parsed.data.title,
        parsed.data.body,
        parsed.data.kind,
      ]),
    );
    if (!row) return { error: "Nem sikerült létrehozni a ticketet." };
    id = row.id;
  } catch (error) {
    return { error: dbErrorMessage(error) };
  }
  notifyTicket({ type: "created", ticketId: id, actorId: ctx.userId });
  revalidatePath("/", "layout");
  redirect(`/tickets/${id}`);
}

export type MessageState = (FormState & { sentAt?: number }) | null;

/** Hozzászólás vagy (adminnak/felelősnek) belső megjegyzés. */
export async function addTicketMessageAction(_prev: MessageState, formData: FormData): Promise<MessageState> {
  const id = uuidSchema.safeParse(formData.get("ticketId"));
  const parsed = messageSchema.safeParse({ body: formData.get("body") });
  if (!id.success) return { error: "Érvénytelen ticket." };
  if (!parsed.success) return { error: firstError(parsed.error) };
  const internal = formData.get("internal") === "on";
  const ctx = await requireMember();
  try {
    await withMember(ctx, (tx) =>
      tx.query("select public.add_ticket_message($1, $2, $3)", [id.data, parsed.data.body, internal]),
    );
  } catch (error) {
    return { error: dbErrorMessage(error) };
  }
  if (!internal) notifyTicket({ type: "message", ticketId: id.data, actorId: ctx.userId, body: parsed.data.body });
  revalidatePath(`/tickets/${id.data}`);
  revalidatePath("/tickets");
  return { success: internal ? "Belső megjegyzés elmentve." : "Elküldve.", sentAt: Date.now() };
}

/** Állapot, prioritás, felelős. */
export async function updateTicketAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = uuidSchema.safeParse(formData.get("ticketId"));
  const assigneeRaw = String(formData.get("assignee") ?? "");
  const parsed = updateTicketSchema.safeParse({
    status: formData.get("status"),
    priority: formData.get("priority"),
    assignee: assigneeRaw === "" ? null : assigneeRaw,
  });
  if (!id.success || !parsed.success) return { error: "Érvénytelen adatok." };
  const ctx = await requireMember();
  let before: { status: TicketStatus; assignee_id: string | null } | null = null;
  try {
    before = await withMember(ctx, async (tx) => {
      const row = await tx.one<{ status: TicketStatus; assignee_id: string | null }>(
        "select status, assignee_id from tickets where id = $1",
        [id.data],
      );
      await tx.query("select public.update_ticket($1, $2, $3, $4)", [
        id.data,
        parsed.data.status,
        parsed.data.priority,
        parsed.data.assignee,
      ]);
      return row;
    });
  } catch (error) {
    return { error: dbErrorMessage(error) };
  }
  if (before && parsed.data.assignee && before.assignee_id !== parsed.data.assignee) {
    notifyTicket({ type: "assigned", ticketId: id.data, actorId: ctx.userId });
  }
  if (before && before.status !== parsed.data.status) {
    notifyTicket({ type: "status", ticketId: id.data, actorId: ctx.userId, status: parsed.data.status });
  }
  revalidatePath("/", "layout");
  return { success: "Mentve." };
}

/** Megnyitáskor olvasottnak jelöl (a számláló frissül). */
export async function markTicketReadAction(ticketId: string): Promise<void> {
  const id = uuidSchema.safeParse(ticketId);
  if (!id.success) return;
  const ctx = await requireMember();
  await withMember(ctx, (tx) => tx.query("select public.mark_ticket_read($1)", [id.data])).catch(() => undefined);
  revalidatePath("/", "layout");
}
