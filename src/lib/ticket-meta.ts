import { z } from "zod";
import { uuidSchema } from "@/lib/validations";

/** Ticketek: típusok, állapotok, prioritások magyar címkéi és a beküldés ellenőrzése (kliens és szerver). */
export const TICKET_KINDS = ["bug", "request", "idea", "question"] as const;
export const TICKET_STATUSES = ["new", "in_progress", "waiting", "resolved"] as const;
export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TicketKind = (typeof TICKET_KINDS)[number];
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const KIND_LABEL: Record<TicketKind, string> = {
  bug: "Hiba",
  request: "Kérés",
  idea: "Ötlet",
  question: "Kérdés",
};
export const STATUS_LABEL: Record<TicketStatus, string> = {
  new: "Új",
  in_progress: "Folyamatban",
  waiting: "Válaszra vár",
  resolved: "Megoldva",
};
export const PRIORITY_LABEL: Record<TicketPriority, string> = {
  low: "Alacsony",
  normal: "Normál",
  high: "Magas",
  urgent: "Sürgős",
};

/** A státuszok színe (Tailwind osztályok) – a naptár színvilágához igazítva. */
export const STATUS_CLASS: Record<TicketStatus, string> = {
  new: "bg-butter",
  in_progress: "bg-cornflower",
  waiting: "bg-lilac",
  resolved: "bg-emerald-100",
};
export const KIND_CLASS: Record<TicketKind, string> = {
  bug: "bg-bubblegum/70",
  request: "bg-white",
  idea: "bg-butter/60",
  question: "bg-lilac-soft",
};

export type TicketListItem = {
  id: string;
  number: number;
  title: string;
  kind: TicketKind;
  priority: TicketPriority;
  status: TicketStatus;
  source: "internal" | "external";
  requester: string;
  assignee_id: string | null;
  assignee_name: string | null;
  created_by: string | null;
  created_at: string;
  last_activity_at: string;
  unread: boolean;
};

export type TicketMessage = {
  id: string;
  author_id: string | null;
  author: string;
  kind: "message" | "event";
  internal: boolean;
  body: string;
  created_at: string;
};

const title = z.string().trim().min(2, "A cím legalább 2 karakter legyen.").max(200, "A cím legfeljebb 200 karakter.");
const body = z.string().trim().min(1, "Írd le röviden, miről van szó.").max(10000, "Az üzenet túl hosszú (max. 10 000 karakter).");
const kind = z.enum(TICKET_KINDS, { message: "Válassz típust." });

export const newTicketSchema = z.object({ title, body, kind });
export const messageSchema = z.object({ body });
export const externalTicketSchema = z.object({
  name: z.string().trim().max(120, "Túl hosszú név.").optional().default(""),
  email: z.string().trim().email("Érvénytelen email cím.").max(254),
  title,
  body,
  kind,
});
export const updateTicketSchema = z.object({
  status: z.enum(TICKET_STATUSES),
  priority: z.enum(TICKET_PRIORITIES),
  assignee: uuidSchema.nullable(),
});
