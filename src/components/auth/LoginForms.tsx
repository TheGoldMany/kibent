"use client";

import { useActionState, useState, useTransition } from "react";
import { MailCheck, ShieldCheck } from "lucide-react";
import {
  requestPasswordResetAction,
  resendCodeAction,
  resetPasswordAction,
  signInAction,
  signUpAction,
  socialSignInAction,
  verifyTwoFactorAction,
  type AuthState,
} from "@/app/(auth)/actions";
import type { SocialProvider } from "@/lib/auth/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { cn } from "@/lib/utils";

export type LoginMode = "password" | "signup" | "code";
type Mode = LoginMode;

const TABS: { id: Mode; label: string }[] = [
  { id: "password", label: "Belépés" },
  { id: "signup", label: "Regisztráció" },
];

type LoginFormsProps = {
  next: string;
  initialError?: string;
  /** Meghívónál előre kitöltött email cím. */
  defaultEmail?: string;
  defaultMode?: Mode;
  /** Tájékoztató üzenet (pl. fióktörlés után). */
  notice?: string;
  /** Bekapcsolt külső belépések (Google, Microsoft). */
  socialProviders?: SocialProvider[];
};

export function LoginForms(props: LoginFormsProps) {
  // A „Vissza” a kétlépcsős lépésből tiszta lappal indul (új űrlapállapot).
  const [round, setRound] = useState(0);
  return <LoginFormsInner key={round} {...props} onRestart={() => setRound((r) => r + 1)} />;
}

function LoginFormsInner({
  next,
  initialError,
  defaultEmail,
  defaultMode = "password",
  notice,
  socialProviders = [],
  onRestart,
}: LoginFormsProps & { onRestart: () => void }) {
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [signInState, signIn] = useActionState(signInAction, initialError ? { error: initialError } : null);
  const [signUpState, signUp] = useActionState(signUpAction, null);
  const [sendCodeState, sendCode] = useActionState(requestPasswordResetAction, null);

  if (signInState?.twoFactor) return <TwoFactorStep next={next} onBack={onRestart} />;

  return (
    <div className="space-y-6">
      {notice && <FormMessage state={{ success: notice }} />}
      {mode !== "code" && socialProviders.length > 0 && (
        <div className="space-y-4">
          <SocialButtons providers={socialProviders} next={next} />
          <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span className="h-0.5 flex-1 bg-ink/15" />
            vagy email címmel
            <span className="h-0.5 flex-1 bg-ink/15" />
          </div>
        </div>
      )}
      {mode !== "code" && (
        <div role="tablist" aria-label="Belépés vagy regisztráció" className="grid grid-cols-2 gap-1 rounded-full border-2 border-ink bg-lilac-soft p-1 text-sm">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={mode === t.id}
              onClick={() => setMode(t.id)}
              className={cn(
                "rounded-full px-2 py-2 font-semibold font-wide transition-colors",
                mode === t.id ? "border-2 border-ink bg-butter shadow-brutal-xs" : "border-2 border-transparent hover:bg-white",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {mode === "password" && (
        <form action={signIn} className="space-y-4">
          <input type="hidden" name="next" value={next} />
          <Field
            id="email"
            label="Email cím"
            type="email"
            autoComplete="email"
            defaultValue={signInState?.values?.email ?? defaultEmail}
          />
          <Field id="password" label="Jelszó" type="password" autoComplete="current-password" />
          <FormMessage state={signInState} />
          <SubmitButton size="lg" className="w-full" pendingText="Belépés…">
            Belépés
          </SubmitButton>
          <p className="text-center text-sm">
            <button type="button" onClick={() => setMode("code")} className="font-semibold underline decoration-2 underline-offset-4">
              Elfelejtetted a jelszavad?
            </button>
          </p>
        </form>
      )}

      {mode === "signup" && (
        <form action={signUp} className="space-y-4">
          <input type="hidden" name="next" value={next} />
          <Field
            id="fullName"
            label="Teljes név"
            autoComplete="name"
            placeholder="pl. Kovács Anna"
            defaultValue={signUpState?.values?.fullName}
          />
          <Field
            id="email"
            label="Email cím"
            type="email"
            autoComplete="email"
            defaultValue={signUpState?.values?.email ?? defaultEmail}
          />
          <Field id="password" label="Jelszó (min. 8 karakter)" type="password" autoComplete="new-password" minLength={8} />
          <FormMessage state={signUpState} />
          <SubmitButton size="lg" className="w-full" pendingText="Fiók létrehozása…">
            Fiók létrehozása
          </SubmitButton>
          <p className="text-center text-sm text-muted-foreground">Ingyenes. Nem kell megerősítő email, azonnal belépsz.</p>
        </form>
      )}

      {mode === "code" &&
        (sendCodeState?.codeSentTo ? (
          <SignInCodeStep email={sendCodeState.codeSentTo} next={next} onBack={() => setMode("password")} onRestart={onRestart} />
        ) : (
          <form action={sendCode} className="space-y-4">
            <div>
              <h3 className="font-display text-2xl font-bold leading-tight">Új jelszó kérése</h3>
              <p className="mt-1 text-[15px]">Küldünk egy kódot az email címedre, azzal új jelszót állíthatsz be.</p>
            </div>
            <Field
              id="email"
              label="Email cím"
              type="email"
              autoComplete="email"
              defaultValue={sendCodeState?.values?.email ?? defaultEmail}
            />
            <FormMessage state={sendCodeState} />
            <SubmitButton size="lg" className="w-full" pendingText="Küldés…">
              Kód küldése
            </SubmitButton>
            <p className="text-center text-sm">
              <button type="button" onClick={() => setMode("password")} className="underline decoration-2 underline-offset-4">
                Vissza a belépéshez
              </button>
            </p>
          </form>
        ))}
    </div>
  );
}

/** Elfelejtett jelszó 2. lépése: kód + új jelszó. */
function SignInCodeStep({
  email,
  next,
  onBack,
  onRestart,
}: {
  email: string;
  next: string;
  onBack: () => void;
  onRestart: () => void;
}) {
  const [state, action] = useActionState(resetPasswordAction, null);
  if (state?.twoFactor) return <TwoFactorStep next={next} onBack={onRestart} />;
  return (
    <CodeForm
      title="Írd be a kódot és az új jelszavad"
      email={email}
      action={action}
      state={state}
      submitLabel="Jelszó mentése és belépés"
      next={next}
      onBack={onBack}
    />
  );
}

function CodeForm({
  title,
  email,
  action,
  state,
  submitLabel,
  next,
  onBack,
}: {
  title: string;
  email: string;
  action: (formData: FormData) => void;
  state: AuthState;
  submitLabel: string;
  next: string;
  onBack: () => void;
}) {
  const [resendPending, startResend] = useTransition();
  const [resendMessage, setResendMessage] = useState<AuthState>(null);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="next" value={next} />
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 -rotate-6 place-items-center rounded-full border-2 border-ink bg-emerald-100 shadow-brutal-xs">
          <MailCheck aria-hidden strokeWidth={2.25} className="h-5 w-5" />
        </span>
        <div>
          <h3 className="font-display text-2xl font-bold leading-tight">{title}</h3>
          <p className="mt-1 text-[15px]">
            Elküldtük a kódot erre a címre: <span className="font-semibold">{email}</span>. Nézd meg a spam mappát is.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="otp">Kód</Label>
        <Input
          id="otp"
          name="otp"
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={10}
          placeholder="123456"
          className="h-14 text-center font-wide text-2xl font-semibold tracking-[0.4em] placeholder:tracking-[0.4em]"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-password">Új jelszó (min. 8 karakter)</Label>
        <Input id="new-password" name="password" type="password" required minLength={8} autoComplete="new-password" />
      </div>

      <FormMessage state={state} />
      <FormMessage state={resendMessage} />

      <SubmitButton size="lg" className="w-full" pendingText="Ellenőrzés…">
        {submitLabel}
      </SubmitButton>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button
          type="button"
          disabled={resendPending}
          onClick={() =>
            startResend(async () => {
              const res = await resendCodeAction(email);
              setResendMessage(res.ok ? { success: res.message } : { error: res.message });
            })
          }
          className="font-semibold underline decoration-2 underline-offset-4 disabled:opacity-50"
        >
          {resendPending ? "Küldés…" : "Új kód küldése"}
        </button>
        <button type="button" onClick={onBack} className="underline decoration-2 underline-offset-4">
          Vissza
        </button>
      </div>
    </form>
  );
}

/** „Belépés Google-lel / Microsofttal” – új felhasználónak egyben a regisztráció is. */
function SocialButtons({ providers, next }: { providers: SocialProvider[]; next: string }) {
  return (
    <div className="grid gap-2">
      {providers.map((p) => (
        <form key={p} action={socialSignInAction}>
          <input type="hidden" name="provider" value={p} />
          <input type="hidden" name="next" value={next} />
          <SubmitButton variant="outline" size="lg" className="w-full justify-center gap-3 bg-white" pendingText="Átirányítás…">
            {p === "google" ? <GoogleMark /> : <MicrosoftMark />}
            Folytatás {p === "google" ? "Google-fiókkal" : "Microsoft-fiókkal"}
          </SubmitButton>
        </form>
      ))}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="h-5 w-5 shrink-0">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function MicrosoftMark() {
  return (
    <svg aria-hidden viewBox="0 0 21 21" className="h-5 w-5 shrink-0">
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  );
}

/** Belépés 2. lépése: a hitelesítő alkalmazás kódja (vagy tartalékkód). */
function TwoFactorStep({ next, onBack }: { next: string; onBack: () => void }) {
  const [state, action] = useActionState(verifyTwoFactorAction, null);
  const [backup, setBackup] = useState(false);
  const expired = !!state && !state.twoFactor;
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="backup" value={backup ? "1" : "0"} />
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 -rotate-6 place-items-center rounded-full border-2 border-ink bg-lilac shadow-brutal-xs">
          <ShieldCheck aria-hidden strokeWidth={2.25} className="h-5 w-5" />
        </span>
        <div>
          <h3 className="font-display text-2xl font-bold leading-tight">Kétlépcsős azonosítás</h3>
          <p className="mt-1 text-[15px]">
            {backup
              ? "Írd be az egyik tartalékkódodat. Mindegyik csak egyszer használható."
              : "Nyisd meg a hitelesítő alkalmazást, és írd be a Kibent 6 jegyű kódját."}
          </p>
        </div>
      </div>

      {!expired && (
        <>
          <div className="space-y-2">
            <Label htmlFor="tf-code">{backup ? "Tartalékkód" : "Kód"}</Label>
            <Input
              key={backup ? "backup" : "totp"}
              id="tf-code"
              name="code"
              required
              autoFocus
              autoComplete="one-time-code"
              inputMode={backup ? "text" : "numeric"}
              maxLength={backup ? 24 : 6}
              placeholder={backup ? "abcde-12345" : "123456"}
              className="h-14 text-center font-wide text-2xl font-semibold tracking-[0.3em] placeholder:tracking-[0.3em]"
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="trust" className="h-4 w-4 accent-ink" />
            Ezen az eszközön 30 napig ne kérje
          </label>
        </>
      )}

      <FormMessage state={state} />

      {expired ? (
        <Button type="button" size="lg" className="w-full" onClick={onBack}>
          Újra belépek
        </Button>
      ) : (
        <SubmitButton size="lg" className="w-full" pendingText="Ellenőrzés…">
          Belépés
        </SubmitButton>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {!expired && (
          <button type="button" onClick={() => setBackup((b) => !b)} className="font-semibold underline decoration-2 underline-offset-4">
            {backup ? "Kód az alkalmazásból" : "Nincs nálam a telefonom"}
          </button>
        )}
        <button type="button" onClick={onBack} className="underline decoration-2 underline-offset-4">
          Vissza
        </button>
      </div>
    </form>
  );
}

function Field({ id, label, ...props }: { id: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} required {...props} />
    </div>
  );
}
