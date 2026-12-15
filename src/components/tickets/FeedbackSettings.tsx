"use client";

import { useActionState } from "react";
import { ExternalLink } from "lucide-react";
import { updateFeedbackSettingsAction } from "@/app/(dashboard)/settings/actions";
import { CopyButton } from "@/components/ui/copy-button";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

/** Admin: nyilvános visszajelzés-link be/ki, a link és a beágyazó kód. */
export function FeedbackSettings({ enabled, url }: { enabled: boolean; url: string | null }) {
  const [state, action] = useActionState(updateFeedbackSettingsAction, null);
  const embed = url
    ? `<iframe src="${url}?beagyazott=1" title="Visszajelzés" style="width:100%;min-height:720px;border:0"></iframe>`
    : "";

  return (
    <div className="space-y-5">
      <form action={action} className="space-y-3">
        <label className="flex cursor-pointer gap-3">
          <input type="checkbox" name="enabled" defaultChecked={enabled} className="mt-1 h-5 w-5 shrink-0 accent-ink" />
          <span>
            <span className="block font-semibold">Ügyfelek küldhetnek visszajelzést</span>
            <span className="block text-sm text-muted-foreground">
              Belépés nélkül, egy nyilvános linken. Minden beküldés ticket lesz, az ügyfél emailben kap egy saját linket a
              válaszokhoz.
            </span>
          </span>
        </label>
        <FormMessage state={state} />
        <SubmitButton size="sm" pendingText="Mentés…">
          Mentés
        </SubmitButton>
      </form>

      {enabled && url && (
        <div className="space-y-4 border-t-2 border-ink/10 pt-5">
          <div className="space-y-2">
            <p className="text-sm font-semibold">A beküldő link</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <code className="min-w-0 flex-1 truncate rounded-lg border-2 border-ink bg-cotton px-3 py-2 font-mono text-sm">{url}</code>
              <div className="flex gap-2">
                <CopyButton value={url} variant="outline" size="sm" />
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="press inline-flex h-9 items-center gap-1.5 rounded-full border-2 border-ink bg-white px-3.5 text-[13px] font-semibold shadow-brutal-xs"
                >
                  <ExternalLink className="h-4 w-4" /> Megnyitás
                </a>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">Tedd ki a weboldalad láblécébe, az email aláírásodba vagy a számláidra.</p>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-semibold">Beágyazás a weboldaladba</p>
            <code className="block break-all rounded-lg border-2 border-ink bg-cotton px-3 py-2 font-mono text-xs">{embed}</code>
            <CopyButton value={embed} variant="outline" size="sm" label="Kód másolása" />
          </div>
          <form action={action}>
            <input type="hidden" name="enabled" value="on" />
            <input type="hidden" name="regenerate" value="1" />
            <SubmitButton variant="ghost" size="sm" pendingText="…">
              Új link készítése (a régi megszűnik)
            </SubmitButton>
          </form>
        </div>
      )}
    </div>
  );
}
