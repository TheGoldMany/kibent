import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { hu } from "date-fns/locale";
import { ArrowLeft, Mail } from "lucide-react";
import { MarkRead } from "@/components/tickets/MarkRead";
import { ReplyForm } from "@/components/tickets/ReplyForm";
import { TicketControls } from "@/components/tickets/TicketControls";
import { KindPill, PriorityMark, SourcePill, StatusPill } from "@/components/tickets/TicketPills";
import { TicketThread } from "@/components/tickets/TicketThread";
import { requireMember, withMember } from "@/lib/auth";
import type { TicketKind, TicketMessage, TicketPriority, TicketStatus } from "@/lib/ticket-meta";
import { uuidSchema } from "@/lib/validations";

export const metadata: Metadata = { title: "Ticket" };

type Detail = {
  id: string;
  number: number;
  title: string;
  kind: TicketKind;
  priority: TicketPriority;
  status: TicketStatus;
  source: "internal" | "external";
  created_by: string | null;
  requester: string;
  requester_email: string | null;
  assignee_id: string | null;
  created_at: string;
  last_activity_at: string;
};

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const ctx = await requireMember();
  const isAdmin = ctx.profile.role === "admin";

  // RLS: ha nem látható, üres; a belső megjegyzéseket is az RLS szűri.
  const data = await withMember(ctx, (tx) =>
    tx.one<{ ticket: Detail | null; messages: TicketMessage[]; members: { id: string; full_name: string }[] }>(
      `select
         (select json_build_object('id', t.id, 'number', t.number, 'title', t.title, 'kind', t.kind,
                                   'priority', t.priority, 'status', t.status, 'source', t.source,
                                   'created_by', t.created_by,
                                   'requester', coalesce(t.requester_name, t.requester_email, cp.full_name, 'Törölt felhasználó'),
                                   'requester_email', t.requester_email, 'assignee_id', t.assignee_id,
                                   'created_at', t.created_at, 'last_activity_at', t.last_activity_at)
            from tickets t left join profiles cp on cp.id = t.created_by
           where t.id = $1 and t.company_id = $2) as ticket,
         coalesce((select json_agg(json_build_object('id', m.id, 'author_id', m.author_id,
                                                     'author', coalesce(p.full_name, m.author_name, 'Törölt felhasználó'),
                                                     'kind', m.kind, 'internal', m.internal, 'body', m.body,
                                                     'created_at', m.created_at) order by m.created_at)
                     from ticket_messages m left join profiles p on p.id = m.author_id
                    where m.ticket_id = $1), '[]') as messages,
         coalesce((select json_agg(json_build_object('id', p.id, 'full_name', p.full_name) order by p.full_name)
                     from memberships mm join profiles p on p.id = mm.user_id where mm.company_id = $2), '[]') as members`,
      [id, ctx.company.id],
    ),
  );
  const ticket = data?.ticket;
  if (!ticket) notFound();

  const isAssignee = ticket.assignee_id === ctx.userId;
  const canManage = isAdmin || isAssignee;
  const assigneeName = data.members.find((m) => m.id === ticket.assignee_id)?.full_name ?? null;
  const isRequester = ticket.created_by === ctx.userId;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <MarkRead ticketId={ticket.id} activity={ticket.last_activity_at} />
      <Link href="/tickets" className="inline-flex items-center gap-1 text-sm font-semibold underline-offset-4 hover:underline">
        <ArrowLeft className="h-4 w-4" /> Ticketek
      </Link>

      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill status={ticket.status} />
          <KindPill kind={ticket.kind} />
          <PriorityMark priority={ticket.priority} />
          {isAdmin && <SourcePill source={ticket.source} />}
        </div>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight sm:text-5xl">
          <span className="mr-2 text-muted-foreground">#{ticket.number}</span>
          {ticket.title}
        </h1>
        <p className="mt-2 text-[15px] text-muted-foreground">
          {ticket.requester} · {format(new Date(ticket.created_at), "yyyy. MMMM d. HH:mm", { locale: hu })}
          {assigneeName && ` · Felelős: ${assigneeName}`}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-6">
          <TicketThread messages={data.messages} meId={ctx.userId} />
          <section className="rounded-2xl border-2 border-ink bg-white p-4 shadow-brutal-sm sm:p-5">
            <h2 className="mb-3 font-display text-2xl font-bold">Válasz</h2>
            {ticket.source === "external" && canManage && (
              <p className="mb-3 flex items-start gap-2 rounded-xl border-2 border-ink bg-cornflower/50 px-3 py-2 text-sm">
                <Mail aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                A válaszod emailben megy ki ide: {ticket.requester_email}. A belső megjegyzést az ügyfél nem látja.
              </p>
            )}
            <ReplyForm
              ticketId={ticket.id}
              canInternal={canManage}
              placeholder={
                isRequester && !canManage
                  ? "Kiegészítenéd? Írd ide."
                  : ticket.source === "external"
                    ? "Válasz az ügyfélnek…"
                    : "Válasz a beküldőnek…"
              }
            />
          </section>
        </div>

        <aside className="space-y-4">
          {canManage ? (
            <div className="rounded-2xl border-2 border-ink bg-white p-4 shadow-brutal-sm">
              <TicketControls
                key={`${ticket.status}-${ticket.priority}-${ticket.assignee_id}`}
                ticketId={ticket.id}
                status={ticket.status}
                priority={ticket.priority}
                assigneeId={ticket.assignee_id}
                members={data.members}
                isAdmin={isAdmin}
              />
            </div>
          ) : (
            <div className="space-y-2 rounded-2xl border-2 border-ink bg-lilac-soft p-4 text-sm">
              <p>
                <b>Állapot:</b> <StatusPill status={ticket.status} />
              </p>
              <p>
                <b>Felelős:</b> {assigneeName ?? "még nincs kiosztva"}
              </p>
              <p className="pt-1 text-muted-foreground">
                Emailt kapsz, ha válaszolnak, vagy ha megoldották. Ha újra írsz egy megoldott ticketre, újranyílik.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
