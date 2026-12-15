"use server";

import { revalidatePath } from "next/cache";
import { allow, clientIp } from "@/lib/rate-limit";
import { ensureAuthSchema } from "@/lib/auth/bootstrap";
import { dbErrorMessage, withSystem } from "@/lib/db";
import { notifyTicket } from "@/lib/tickets";
import { externalTicketSchema, messageSchema } from "@/lib/ticket-meta";
import { firstError, uuidSchema } from "@/lib/validations";
import type { FormState } from "@/components/ui/form-message";

export type FeedbackState =
  | (FormState & { done?: boolean; email?: string; values?: { name?: string; email?: string; title?: string; body?: string } })
  | null;

const TOO_MANY = "Túl sok beküldés innen. Próbáld újra egy kicsit később.";

/** Nyilvános visszajelzés-beküldés (belépés nélkül). */
export async function submitFeedbackAction(_prev: FeedbackState, formData: FormData): Promise<FeedbackState> {
  const slug = String(formData.get("slug") ?? "").slice(0, 40);
  const values = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    title: String(formData.get("title") ?? ""),
    body: String(formData.get("body") ?? ""),
  };
  // Csapdamező: ember nem tölti ki (rejtett). Robotnak „sikert” mutatunk, de nem mentünk.
  if (String(formData.get("website") ?? "") !== "") return { done: true, email: values.email };

  const parsed = externalTicketSchema.safeParse({ ...values, kind: formData.get("kind") });
  if (!parsed.success) return { error: firstError(parsed.error), values };

  const ip = await clientIp();
  const [byIp, bySlug] = await Promise.all([allow(`fb:ip:${ip}`, 5, 10 * 60), allow(`fb:slug:${slug}`, 60, 60 * 60)]);
  if (!byIp || !bySlug) return { error: TOO_MANY, values };

  let ticketId: string;
  try {
    await ensureAuthSchema();
    const row = await withSystem((db) =>
      db.one<{ ticket_id: string }>("select ticket_id from public.submit_external_ticket($1, $2, $3, $4, $5, $6)", [
        slug,
        parsed.data.name,
        parsed.data.email,
        parsed.data.kind,
        parsed.data.title,
        parsed.data.body,
      ]),
    );
    if (!row) return { error: "Nem sikerült elküldeni. Próbáld újra.", values };
    ticketId = row.ticket_id;
  } catch (error) {
    return { error: dbErrorMessage(error), values };
  }
  notifyTicket({ type: "created", ticketId, actorId: null });
  return { done: true, email: parsed.data.email };
}

export type CustomerReplyState = (FormState & { sentAt?: number }) | null;

/** Az ügyfél válasza a saját linkjén. */
export async function customerReplyAction(_prev: CustomerReplyState, formData: FormData): Promise<CustomerReplyState> {
  const token = uuidSchema.safeParse(formData.get("token"));
  const parsed = messageSchema.safeParse({ body: formData.get("body") });
  if (!token.success) return { error: "Ez a link nem érvényes." };
  if (!parsed.success) return { error: firstError(parsed.error) };
  const ip = await clientIp();
  if (!(await allow(`fb:reply:${ip}`, 20, 10 * 60))) return { error: TOO_MANY };
  let ticketId: string;
  try {
    await ensureAuthSchema();
    const row = await withSystem((db) =>
      db.one<{ id: string }>("select public.add_external_message($1, $2) as id", [token.data, parsed.data.body]),
    );
    if (!row) return { error: "Ez a link nem érvényes." };
    ticketId = row.id;
  } catch (error) {
    return { error: dbErrorMessage(error) };
  }
  notifyTicket({ type: "message", ticketId, actorId: null, body: parsed.data.body });
  revalidatePath(`/jegy/${token.data}`);
  return { success: "Elküldve. A csapat emailben értesítést kap.", sentAt: Date.now() };
}
