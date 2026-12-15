import "server-only";
import { after } from "next/server";
import { withSystem } from "@/lib/db";
import { sendEmail, ticketEmail } from "@/lib/email";
import { STATUS_LABEL, type TicketStatus } from "@/lib/ticket-meta";
import { siteUrl } from "@/lib/utils";

/**
 * Ticket-értesítések emailben. A válasz után futnak (after), így nem lassítják a műveletet;
 * hiba esetén csak naplózunk.
 */
export type TicketEvent =
  | { type: "created"; ticketId: string; actorId: string | null }
  | { type: "assigned"; ticketId: string; actorId: string }
  | { type: "message"; ticketId: string; actorId: string | null; body: string }
  | { type: "status"; ticketId: string; actorId: string; status: TicketStatus };

type TicketInfo = {
  id: string;
  number: number;
  title: string;
  source: "internal" | "external";
  status: TicketStatus;
  company_name: string;
  public_token: string;
  requester_name: string | null;
  requester_email: string | null;
  created_by: string | null;
  creator_email: string | null;
  creator_name: string | null;
  assignee_id: string | null;
  assignee_email: string | null;
  admins: { id: string; email: string }[];
  actor_name: string | null;
};

async function loadTicket(ticketId: string, actorId: string | null): Promise<TicketInfo | null> {
  return withSystem((db) =>
    db.one<TicketInfo>(
      `select t.id, t.number, t.title, t.source, t.status, c.name as company_name, t.public_token,
              t.requester_name, t.requester_email, t.created_by,
              cp.email as creator_email, cp.full_name as creator_name,
              t.assignee_id, ap.email as assignee_email,
              coalesce((select json_agg(json_build_object('id', p.id, 'email', p.email))
                          from public.memberships m join public.profiles p on p.id = m.user_id
                         where m.company_id = t.company_id and m.role = 'admin'), '[]') as admins,
              (select full_name from public.profiles where id = $2) as actor_name
         from public.tickets t
         join public.companies c on c.id = t.company_id
         left join public.profiles cp on cp.id = t.created_by
         left join public.profiles ap on ap.id = t.assignee_id
        where t.id = $1`,
      [ticketId, actorId],
    ),
  );
}

function ticketLabel(t: TicketInfo) {
  return `#${t.number} ${t.title}`;
}

/** Kinek és milyen levél menjen az eseményről. */
export function planTicketEmails(t: TicketInfo, e: TicketEvent): { to: string; content: ReturnType<typeof ticketEmail> }[] {
  const base = siteUrl();
  const teamUrl = `${base}/tickets/${t.id}`;
  const customerUrl = `${base}/jegy/${t.public_token}`;
  const out: { to: string; content: ReturnType<typeof ticketEmail> }[] = [];
  const add = (to: string | null | undefined, content: ReturnType<typeof ticketEmail>) => {
    if (to && !out.some((o) => o.to === to)) out.push({ to, content });
  };
  const notActor = (id: string | null) => id !== null && id !== e.actorId;
  const teamTargets = () => {
    // A csapatból: a felelős, ha van; különben az adminok.
    if (t.assignee_id) return notActor(t.assignee_id) ? [t.assignee_email] : [];
    return t.admins.filter((a) => notActor(a.id)).map((a) => a.email);
  };
  const requesterLabel = t.source === "external" ? t.requester_name || t.requester_email || "Ügyfél" : t.creator_name || "Egy kolléga";

  if (e.type === "created") {
    for (const a of t.admins.filter((x) => notActor(x.id))) {
      add(
        a.email,
        ticketEmail({
          subject: `Új ticket: ${ticketLabel(t)}`,
          title: "Új ticket érkezett",
          lead: `${requesterLabel} ${t.source === "external" ? "visszajelzést küldött" : "ticketet küldött be"} a(z) ${t.company_name} csapatnak: ${t.title}`,
          cta: { label: "Megnyitom", url: teamUrl },
        }),
      );
    }
    if (t.source === "external") {
      add(
        t.requester_email,
        ticketEmail({
          subject: `Megkaptuk: ${t.title}`,
          title: "Köszönjük, megkaptuk!",
          lead: `A(z) ${t.company_name} csapata megkapta az üzenetedet (#${t.number}). Ezen a linken látod, hol tart, és itt tudsz válaszolni is.`,
          cta: { label: "Az ügyem állapota", url: customerUrl },
          footnote: "A linket ne add tovább: aki ismeri, látja a beszélgetést.",
        }),
      );
    }
  }

  if (e.type === "assigned" && notActor(t.assignee_id)) {
    add(
      t.assignee_email,
      ticketEmail({
        subject: `Rád osztották: ${ticketLabel(t)}`,
        title: "Új feladatod van",
        lead: `${t.actor_name ?? "Egy admin"} rád osztotta ezt a ticketet: ${t.title}`,
        cta: { label: "Megnyitom", url: teamUrl },
      }),
    );
  }

  if (e.type === "message") {
    const fromRequester = t.source === "external" ? e.actorId === null : e.actorId === t.created_by;
    if (fromRequester) {
      for (const to of teamTargets()) {
        add(
          to,
          ticketEmail({
            subject: `Új válasz: ${ticketLabel(t)}`,
            title: "Új válasz érkezett",
            lead: `${requesterLabel} válaszolt: ${t.title}`,
            quote: e.body,
            cta: { label: "Megnyitom", url: teamUrl },
          }),
        );
      }
    } else {
      const author = t.actor_name ?? "A csapat";
      if (t.source === "external") {
        add(
          t.requester_email,
          ticketEmail({
            subject: `Válasz érkezett: ${t.title}`,
            title: `Válaszolt a(z) ${t.company_name}`,
            lead: `Válasz érkezett az üzenetedre (#${t.number}).`,
            quote: e.body,
            quoteAuthor: author,
            cta: { label: "Megnézem és válaszolok", url: customerUrl },
            footnote: "Erre a levélre ne válaszolj: a fenti gombbal tudsz üzenni.",
          }),
        );
      } else if (notActor(t.created_by)) {
        add(
          t.creator_email,
          ticketEmail({
            subject: `Válasz érkezett: ${ticketLabel(t)}`,
            title: "Válasz a ticketedre",
            lead: `${author} válaszolt: ${t.title}`,
            quote: e.body,
            cta: { label: "Megnyitom", url: teamUrl },
          }),
        );
      }
      // A felelős is tudjon róla, ha nem ő írta
      if (t.assignee_id && notActor(t.assignee_id)) {
        add(
          t.assignee_email,
          ticketEmail({
            subject: `Új hozzászólás: ${ticketLabel(t)}`,
            title: "Új hozzászólás",
            lead: `${author} hozzászólt: ${t.title}`,
            quote: e.body,
            cta: { label: "Megnyitom", url: teamUrl },
          }),
        );
      }
    }
  }

  if (e.type === "status" && (e.status === "resolved" || e.status === "waiting")) {
    const lead =
      e.status === "resolved"
        ? `Megoldottnak jelölték: ${t.title}. Ha mégsem működik, válaszolj, és újranyitjuk.`
        : `A csapat választ vár tőled: ${t.title}`;
    const subject = `${STATUS_LABEL[e.status]}: ${t.source === "external" ? t.title : ticketLabel(t)}`;
    if (t.source === "external") {
      add(
        t.requester_email,
        ticketEmail({
          subject,
          title: STATUS_LABEL[e.status],
          lead,
          cta: { label: "Megnézem", url: customerUrl },
        }),
      );
    } else if (notActor(t.created_by)) {
      add(t.creator_email, ticketEmail({ subject, title: STATUS_LABEL[e.status], lead, cta: { label: "Megnyitom", url: teamUrl } }));
    }
  }
  return out;
}

/** Értesítés küldése a válasz után. */
export function notifyTicket(event: TicketEvent) {
  after(async () => {
    try {
      const t = await loadTicket(event.ticketId, event.actorId);
      if (!t) return;
      for (const mail of planTicketEmails(t, event)) {
        const res = await sendEmail({ to: mail.to, ...mail.content });
        if (!res.sent && res.reason !== "not_configured") console.error("[ticket] értesítés sikertelen", mail.to);
      }
    } catch (error) {
      console.error("[ticket] értesítés", error);
    }
  });
}

export type { TicketInfo };
