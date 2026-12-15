import type { Metadata } from "next";
import { LogOut, MailPlus, MessagesSquare, Settings2, ShieldCheck, Users } from "lucide-react";
import { CompanySecurityForm } from "@/components/security/CompanySecurityForm";
import { Section } from "@/components/settings/Section";
import { CompanyForm, LeaveTeamButton, MemberList } from "@/components/settings/SettingsForms";
import { InviteForm } from "@/components/invites/InviteForm";
import { InvitationList } from "@/components/invites/InvitationList";
import { FeedbackSettings } from "@/components/tickets/FeedbackSettings";
import { requireMember, withMember } from "@/lib/auth";
import { hasV2Schema, SCHEMA_PENDING_MESSAGE } from "@/lib/schema";
import type { CompanyInvitation, Role } from "@/lib/database.types";
import { siteUrl } from "@/lib/utils";

export const metadata: Metadata = { title: "Csapat" };

/** A csapat: tagok, meghívás, céges belépés, ügyfél-visszajelzés, kilépés. */
export default async function TeamPage() {
  const ctx = await requireMember();
  const isAdmin = ctx.profile.role === "admin";
  const v2 = await hasV2Schema();
  const data = await withMember(ctx, (tx) =>
    tx.one<{
      members: { id: string; full_name: string; email: string; role: Role }[];
      invitations: CompanyInvitation[];
    }>(
      `select
         coalesce((select json_agg(json_build_object('id', p.id, 'full_name', p.full_name, 'email', p.email, 'role', m.role))
                     from memberships m join profiles p on p.id = m.user_id where m.company_id = $1), '[]') as members,
         ${
           v2
             ? `-- RLS: csak admin látja (member esetén üres)
         coalesce((select json_agg(json_build_object('id', id, 'email', email, 'token', token, 'created_at', created_at,
                                                     'expires_at', expires_at, 'accepted_at', accepted_at)
                                   order by created_at desc)
                     from company_invitations where $2 and company_id = $1 and accepted_at is null), '[]') as invitations`
             : `'[]'::json as invitations`
         }`,
      [ctx.company.id, isAdmin],
    ),
  );
  const collator = new Intl.Collator("hu");
  const members = [...(data?.members ?? [])].sort((a, b) => collator.compare(a.full_name, b.full_name));
  const invitations = data?.invitations ?? [];
  const base = siteUrl();

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="font-display text-5xl font-bold leading-none sm:text-6xl">{ctx.company.name}</h1>
        <p className="mt-3 text-lg">
          {members.length} tag · {isAdmin ? "Adminisztrátor vagy" : "Tag vagy"}
        </p>
      </div>

      {isAdmin && (
        <Section icon={MailPlus} title="Meghívás" description="Írd be a kollégáid email címét, a többit elintézzük.">
          {v2 ? (
            <div className="space-y-8">
              <InviteForm />
              {invitations.length > 0 && (
                <div className="space-y-3">
                  <h3 className="font-display text-xl font-semibold italic">Még nem fogadták el</h3>
                  <InvitationList invitations={invitations} baseUrl={base} />
                </div>
              )}
            </div>
          ) : (
            <Pending />
          )}
        </Section>
      )}
      <Section
        icon={Users}
        title={`Tagok (${members.length})`}
        description={
          isAdmin
            ? "A három pont alatt adhatsz admin jogot, vagy távolíthatsz el valakit."
            : `A(z) ${ctx.company.name} csapat tagjai.`
        }
      >
        <MemberList members={members} currentUserId={ctx.userId} canManage={isAdmin} />
      </Section>
      {isAdmin && (
        <Section icon={Settings2} title="Csapat adatai" description="A csapat neve és az ebédszünet hossza.">
          <CompanyForm name={ctx.company.name} lunchMinutes={ctx.company.lunch_minutes} lunchEnabled={v2} />
        </Section>
      )}
      {isAdmin && (
        <Section
          icon={MessagesSquare}
          title="Ügyfél-visszajelzés"
          description="Egy nyilvános link vagy beágyazható űrlap, amin az ügyfeleid belépés nélkül írhatnak. Minden üzenet ticket lesz."
          id="visszajelzes"
        >
          <FeedbackSettings
            enabled={ctx.company.feedback_enabled}
            url={ctx.company.feedback_slug ? `${base}/visszajelzes/${ctx.company.feedback_slug}` : null}
          />
        </Section>
      )}
      {isAdmin && (
        <Section
          icon={ShieldCheck}
          title="Céges belépés"
          description="Automatikus csatlakozás céges email címmel, és a belépés szigorítása."
        >
          <CompanySecurityForm
            emailDomain={ctx.company.email_domain}
            domainOnly={ctx.company.domain_only}
            require2fa={ctx.company.require_2fa}
            ownDomain={ctx.profile.email.split("@")[1]?.toLowerCase() ?? ""}
            ownEmailVerified={ctx.auth.emailVerified}
          />
        </Section>
      )}
      <Section
        icon={LogOut}
        title="Kilépés"
        description={
          members.length === 1
            ? "Te vagy az egyetlen tag: ha kilépsz, a csapat és minden adata végleg törlődik."
            : "Kilépés után nem látod a csapat naptárát, és a beosztásod törlődik innen."
        }
      >
        <LeaveTeamButton teamName={ctx.company.name} deletesTeam={members.length === 1} />
      </Section>
    </div>
  );
}

function Pending() {
  return <p className="rounded-xl border-2 border-dashed border-ink bg-butter/40 px-4 py-3 text-sm">{SCHEMA_PENDING_MESSAGE}</p>;
}
