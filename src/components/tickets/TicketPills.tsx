import { Building2, Globe } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  KIND_CLASS,
  KIND_LABEL,
  PRIORITY_LABEL,
  STATUS_CLASS,
  STATUS_LABEL,
  type TicketKind,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/ticket-meta";

const pill = "inline-flex items-center gap-1 rounded-full border-2 border-ink px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap";

export function StatusPill({ status, className }: { status: TicketStatus; className?: string }) {
  return <span className={cn(pill, STATUS_CLASS[status], className)}>{STATUS_LABEL[status]}</span>;
}

export function KindPill({ kind, className }: { kind: TicketKind; className?: string }) {
  return <span className={cn(pill, KIND_CLASS[kind], className)}>{KIND_LABEL[kind]}</span>;
}

/** Csak a kiemelt prioritásokat jelöljük, hogy a lista ne legyen zajos. */
export function PriorityMark({ priority, always = false }: { priority: TicketPriority; always?: boolean }) {
  if (!always && (priority === "normal" || priority === "low")) return null;
  return (
    <span
      className={cn(
        pill,
        priority === "urgent" ? "bg-ink text-white" : priority === "high" ? "bg-bubblegum" : "bg-white",
      )}
    >
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

export function SourcePill({ source }: { source: "internal" | "external" }) {
  return source === "external" ? (
    <span className={cn(pill, "bg-cornflower")}>
      <Globe aria-hidden className="h-3 w-3" /> Ügyfél
    </span>
  ) : (
    <span className={cn(pill, "bg-white")}>
      <Building2 aria-hidden className="h-3 w-3" /> Belső
    </span>
  );
}
