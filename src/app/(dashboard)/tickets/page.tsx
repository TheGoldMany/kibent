import type { Metadata } from "next";
import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { hu } from "date-fns/locale";
import { MessagesSquare } from "lucide-react";
import { NewTicketDialog } from "@/components/tickets/NewTicketDialog";
import { KindPill, PriorityMark, SourcePill, StatusPill } from "@/components/tickets/TicketPills";
import { requireMember, withMember } from "@/lib/auth";
import type { TicketListItem } from "@/lib/ticket-meta";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Ticketek" };

type ViewId = "aktiv" | "ram" | "sajat" | "ugyfel" | "megoldott";
const VIEWS: { id: ViewId; label: string; adminOnly?: boolean; where: string }[] = [
  { id: "aktiv", label: "Aktív", where: "t.status <> 'resolved'" },
  { id: "ram", label: "Rám osztva", where: "t.status <> 'resolved' and t.assignee_id = $2" },
  { id: "sajat", label: "Beküldtem", where: "t.created_by = $2" },
  { id: "ugyfel", label: "Ügyfelektől", adminOnly: true, where: "t.source = 'external' and t.status <> 'resolved'" },
  { id: "megoldott", label: "Megoldott", where: "t.status = 'resolved'" },
];

export default async function TicketsPage({ searchParams }: { searchParams?: Promise<{ nezet?: string }> } = {}) {
  const params = (await searchParams) ?? {};
  const ctx = await requireMember();
  const isAdmin = ctx.profile.role === "admin";
  const views = VIEWS.filter((v) => isAdmin || !v.adminOnly);
  const view = views.find((v) => v.id === params.nezet) ?? views[0]!;

  // RLS: tag csak a sajátját és a rá kiosztottakat látja, admin mindent.
  const data = await withMember(ctx, (tx) =>
    tx.one<{ items: TicketListItem[]; counts: Record<ViewId, number> }>(
      `with v as (
         select t.*, (t.last_activity_by is distinct from $2
                      and (r.last_read_at is null or r.last_read_at < t.last_activity_at)) as unread
           from tickets t
           left join ticket_reads r on r.ticket_id = t.id and r.user_id = $2
          where t.company_id = $1
       )
       select
         coalesce((select json_agg(x order by (x.status = 'resolved'), x.unread desc,
                                     array_position(array['urgent','high','normal','low'], x.priority),
                                     x.last_activity_at desc)
                     from (select t.id, t.number, t.title, t.kind, t.priority, t.status, t.source,
                                  coalesce(t.requester_name, t.requester_email, cp.full_name, 'Törölt felhasználó') as requester,
                                  t.assignee_id, ap.full_name as assignee_name, t.created_by, t.created_at,
                                  t.last_activity_at, t.unread
                             from v t
                             left join profiles cp on cp.id = t.created_by
                             left join profiles ap on ap.id = t.assignee_id
                            where ${view.where}
                            order by t.last_activity_at desc
                            limit 300) x), '[]') as items,
         json_build_object(
           ${VIEWS.map((v) => `'${v.id}', (select count(*) from v t where ${v.where})`).join(",\n           ")}
         ) as counts`,
      [ctx.company.id, ctx.userId],
    ),
  );
  const items = data?.items ?? [];
  const counts = data?.counts ?? ({} as Record<ViewId, number>);

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-5xl font-bold leading-none sm:text-6xl">Ticketek</h1>
          <p className="mt-3 max-w-[56ch] text-lg">
            {isAdmin
              ? "A csapat kérései, hibajelzései és az ügyfelek visszajelzései egy helyen."
              : "Hiba, kérés, ötlet vagy kérdés? Küldd be, és kövesd, hol tart."}
          </p>
        </div>
        <NewTicketDialog />
      </div>

      <nav aria-label="Szűrés" className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {views.map((v) => (
          <Link
            key={v.id}
            href={v.id === views[0]!.id ? "/tickets" : `/tickets?nezet=${v.id}`}
            aria-current={v.id === view.id ? "page" : undefined}
            className={cn(
              "press inline-flex shrink-0 items-center gap-2 rounded-full border-2 border-ink px-4 py-2 text-sm font-semibold",
              v.id === view.id ? "bg-butter shadow-brutal-xs" : "bg-white hover:bg-lilac-soft",
            )}
          >
            {v.label}
            <span className="rounded-full bg-ink/10 px-1.5 text-xs tabular-nums">{counts[v.id] ?? 0}</span>
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <EmptyState view={view.id} isAdmin={isAdmin} />
      ) : (
        <ul className="overflow-hidden rounded-2xl border-2 border-ink bg-white shadow-brutal-sm">
          {items.map((t) => (
            <li key={t.id} className="border-b-2 border-ink/10 last:border-b-0">
              <Link
                href={`/tickets/${t.id}`}
                className="flex flex-col gap-2 px-4 py-4 transition-colors hover:bg-lilac-soft sm:flex-row sm:items-center sm:gap-4 sm:px-5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    aria-label={t.unread ? "Olvasatlan" : undefined}
                    className={cn("mt-2 h-2.5 w-2.5 shrink-0 rounded-full", t.unread ? "bg-ink" : "bg-transparent")}
                  />
                  <div className="min-w-0">
                    <p className={cn("truncate text-[15px]", t.unread ? "font-bold" : "font-semibold")}>
                      <span className="mr-1.5 font-normal text-muted-foreground">#{t.number}</span>
                      {t.title}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-muted-foreground">
                      {t.requester}
                      {t.assignee_name ? ` → ${t.assignee_name}` : isAdmin && t.status !== "resolved" ? " · nincs felelős" : ""}
                      {" · "}
                      {ago(t.last_activity_at)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pl-5 sm:pl-0">
                  <PriorityMark priority={t.priority} />
                  {isAdmin && t.source === "external" && <SourcePill source="external" />}
                  <KindPill kind={t.kind} />
                  <StatusPill status={t.status} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EmptyState({ view, isAdmin }: { view: ViewId; isAdmin: boolean }) {
  const text: Record<ViewId, string> = {
    aktiv: "Nincs nyitott ticket. Ha valami nem működik, vagy ötleted van, küldd be!",
    ram: "Most nincs rád osztott feladat.",
    sajat: "Még nem küldtél be ticketet.",
    ugyfel: "Még nem jött ügyfél-visszajelzés. A beküldő linket a Csapat oldalon kapcsolhatod be.",
    megoldott: "Még nincs megoldott ticket.",
  };
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-ink bg-white px-6 py-14 text-center">
      <span className="grid h-14 w-14 -rotate-6 place-items-center rounded-full border-2 border-ink bg-lilac shadow-brutal-xs">
        <MessagesSquare aria-hidden className="h-6 w-6" />
      </span>
      <p className="max-w-[46ch] text-lg">{text[view]}</p>
      {view === "ugyfel" && isAdmin && (
        <Link href="/csapat#visszajelzes" className="font-semibold underline decoration-2 underline-offset-4">
          Beküldő link beállítása
        </Link>
      )}
    </div>
  );
}

/** „épp most” egy percen belül, utána „5 perccel ezelőtt”. */
function ago(iso: string) {
  const d = new Date(iso);
  if (Date.now() - d.getTime() < 60_000) return "épp most";
  return formatDistanceToNowStrict(d, { locale: hu, addSuffix: true });
}
