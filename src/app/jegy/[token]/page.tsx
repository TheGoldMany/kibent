import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomerReplyForm } from "@/components/tickets/CustomerReplyForm";
import { StatusPill } from "@/components/tickets/TicketPills";
import { TicketThread } from "@/components/tickets/TicketThread";
import { Logo } from "@/components/layout/Logo";
import { ensureAuthSchema } from "@/lib/auth/bootstrap";
import { withSystem } from "@/lib/db";
import type { TicketMessage, TicketStatus } from "@/lib/ticket-meta";
import { uuidSchema } from "@/lib/validations";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Az ügyed állapota", robots: { index: false } };

type View = {
  number: number;
  title: string;
  status: TicketStatus;
  company_name: string;
  messages: TicketMessage[];
};

/** Az ügyfél saját nézete (a linkje a belépés). Belső megjegyzés és belső esemény nem jelenik meg. */
export default async function CustomerTicketPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!uuidSchema.safeParse(token).success) notFound();
  await ensureAuthSchema();
  const view = await withSystem((db) =>
    db.one<View>(
      `select t.number, t.title, t.status, c.name as company_name,
              coalesce((select json_agg(json_build_object(
                         'id', m.id, 'author_id', null,
                         'author', case when m.author_id is null then coalesce(m.author_name, 'Te') else coalesce(p.full_name, c.name) end,
                         'kind', m.kind, 'internal', false, 'body', m.body, 'created_at', m.created_at) order by m.created_at)
                          from public.ticket_messages m left join public.profiles p on p.id = m.author_id
                         where m.ticket_id = t.id and not m.internal), '[]') as messages
         from public.tickets t join public.companies c on c.id = t.company_id
        where t.public_token = $1 and t.source = 'external'`,
      [token],
    ),
  );
  if (!view) notFound();

  return (
    <div className="min-h-screen bg-cotton px-4 py-8 sm:py-14">
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{view.company_name}</p>
          <h1 className="mt-1 font-display text-4xl font-bold leading-tight sm:text-5xl">{view.title}</h1>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-[15px]">
            Az ügyed száma: <b>#{view.number}</b> · Állapot: <StatusPill status={view.status} />
          </p>
        </div>
        <TicketThread messages={view.messages} />
        <section className="rounded-2xl border-2 border-ink bg-white p-5 shadow-brutal-sm">
          <h2 className="mb-3 font-display text-2xl font-bold">
            {view.status === "resolved" ? "Mégsem oldódott meg? Írj, és újranyitjuk." : "Válasz a csapatnak"}
          </h2>
          <CustomerReplyForm token={token} />
        </section>
        <p className="text-center text-xs text-muted-foreground">
          Ezt a linket ne add tovább: aki ismeri, látja a beszélgetést.
        </p>
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          Működteti a <Logo />
        </p>
      </div>
    </div>
  );
}
