"use client";

import { Bug, CircleHelp, Lightbulb, Wrench } from "lucide-react";
import { KIND_LABEL, TICKET_KINDS, type TicketKind } from "@/lib/ticket-meta";

const ICONS = { bug: Bug, request: Wrench, idea: Lightbulb, question: CircleHelp } as const;

/** Típusválasztó (rádiógombok, kártyaszerűen). */
export function KindPicker({ defaultKind = "request" }: { defaultKind?: TicketKind }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">Típus</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TICKET_KINDS.map((k) => {
          const Icon = ICONS[k];
          return (
            <label
              key={k}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-ink bg-white px-2 py-2.5 text-sm font-semibold has-[:checked]:bg-butter has-[:checked]:shadow-brutal-xs has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2"
            >
              <input type="radio" name="kind" value={k} defaultChecked={k === defaultKind} className="sr-only" />
              <Icon aria-hidden className="h-4 w-4" /> {KIND_LABEL[k]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
