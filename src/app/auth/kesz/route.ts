import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth/server";
import { safeNext } from "@/lib/auth";
import { afterAuth } from "@/lib/after-auth";
import { siteUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Google/Microsoft belépés utáni cél: profil, céges domain, meghívó – utána a naptár. */
export async function GET(request: Request) {
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const { data } = await getAuth().getSession();
  if (!data?.user) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, siteUrl()));
  const target = await afterAuth(next, data);
  return NextResponse.redirect(new URL(target, siteUrl()));
}
