import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FeedbackForm } from "@/components/tickets/FeedbackForm";
import { Logo } from "@/components/layout/Logo";
import { ensureAuthSchema } from "@/lib/auth/bootstrap";
import { withSystem } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Visszajelzés", robots: { index: false } };

async function load(slug: string) {
  if (!/^[a-z0-9]{6,40}$/.test(slug)) return null;
  await ensureAuthSchema();
  return withSystem((db) =>
    db.one<{ name: string }>("select name from public.companies where feedback_slug = $1 and feedback_enabled", [slug]),
  );
}

/** Nyilvános, beágyazható visszajelzés-űrlap. ?beagyazott=1: keret nélkül (iframe-be). */
export default async function FeedbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ beagyazott?: string }>;
}) {
  const { slug } = await params;
  const embedded = (await searchParams).beagyazott === "1";
  const company = await load(slug);
  if (!company) notFound();

  const form = <FeedbackForm slug={slug} companyName={company.name} />;
  if (embedded) return <div className="relative bg-white p-4 sm:p-6">{form}</div>;

  return (
    <div className="min-h-screen bg-cotton px-4 py-8 sm:py-14">
      <div className="mx-auto max-w-2xl space-y-8">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Visszajelzés</p>
          <h1 className="mt-1 font-display text-5xl font-bold leading-none sm:text-6xl">{company.name}</h1>
          <p className="mt-3 text-lg">Hibát találtál, kérdésed vagy ötleted van? Írd meg, válaszolunk.</p>
        </div>
        <div className="relative rounded-2xl border-2 border-ink bg-white p-5 shadow-brutal-lg sm:p-8">{form}</div>
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          Működteti a <Logo />
        </p>
      </div>
    </div>
  );
}
