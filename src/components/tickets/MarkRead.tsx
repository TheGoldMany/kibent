"use client";

import { useEffect } from "react";
import { markTicketReadAction } from "@/app/(dashboard)/tickets/actions";

/** Megnyitáskor (és új tevékenységnél) olvasottnak jelöli a ticketet. */
export function MarkRead({ ticketId, activity }: { ticketId: string; activity: string }) {
  useEffect(() => {
    void markTicketReadAction(ticketId);
  }, [ticketId, activity]);
  return null;
}
