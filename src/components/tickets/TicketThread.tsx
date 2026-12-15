import { format } from "date-fns";
import { hu } from "date-fns/locale";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TicketMessage } from "@/lib/ticket-meta";

/** A ticket beszélgetése: hozzászólások, belső megjegyzések és rendszeresemények időrendben. */
export function TicketThread({ messages, meId }: { messages: TicketMessage[]; meId?: string | null }) {
  return (
    <ol className="space-y-4">
      {messages.map((m) =>
        m.kind === "event" ? (
          <li key={m.id} className="flex items-center gap-3 text-sm text-muted-foreground">
            <span className="h-0.5 flex-1 bg-ink/10" />
            <span>
              {m.internal && <Lock aria-label="Csak a csapat látja" className="mr-1 inline h-3.5 w-3.5" />}
              <b className="font-semibold text-ink">{m.author}</b> · {m.body} · {when(m.created_at)}
            </span>
            <span className="h-0.5 flex-1 bg-ink/10" />
          </li>
        ) : (
          <li
            key={m.id}
            className={cn(
              "rounded-2xl border-2 border-ink p-4 sm:p-5",
              m.internal ? "border-dashed bg-butter/30" : m.author_id && m.author_id === meId ? "bg-lilac-soft" : "bg-white shadow-brutal-xs",
            )}
          >
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold">
                {m.author}
                {m.internal && (
                  <span className="ml-2 inline-flex items-center gap-1 rounded-full border-2 border-ink bg-butter px-2 py-0.5 text-xs">
                    <Lock aria-hidden className="h-3 w-3" /> Belső megjegyzés
                  </span>
                )}
              </p>
              <time dateTime={m.created_at} className="text-xs text-muted-foreground">
                {when(m.created_at)}
              </time>
            </div>
            <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{m.body}</p>
          </li>
        ),
      )}
    </ol>
  );
}

function when(iso: string) {
  return format(new Date(iso), "MMM d. HH:mm", { locale: hu });
}
