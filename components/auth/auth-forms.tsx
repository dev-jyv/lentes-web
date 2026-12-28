"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { cn } from "cn";
import { Dialog } from "@base-ui/react/dialog";
import { CircleCheck, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTurnstile } from "@/components/turnstile";
import { env } from "@/lib/env";
import { LEGAL_REVIEWED } from "@/lib/legal";
import { passwordStrength } from "@/lib/password-strength";
import { safeNext } from "@/lib/safe-next";
import { takeSignupEmail } from "@/lib/guest-checkout";
import { createClient } from "@/lib/supabase/client";
import { t } from "@/lib/i18n";
import { normalizePhone } from "@/lib/phone";
import { rich } from "@/lib/rich";
import { useHydrated } from "@/lib/use-hydrated";

// Todos los formularios llevan method="post": si se envían antes de hidratar, la contraseña o el correo no acaban en la URL.
const email = z.string().email(t("validation.invalidEmail"));
const password = z.string().min(8, t("validation.minPassword"));

// Etiqueta flotante dentro del campo: sube al enfocar o escribir, sin fondo que tapar.
export function FloatingField({
  id, label, type = "text", error, hint, autoComplete, reg, className,
}: {
  id: string; label: string; type?: string; error?: string; autoComplete?: string;
  // Requisito visible antes de escribir; el error lo sustituye cuando aparece.
  hint?: string;
  reg: React.ComponentProps<"input">; className?: string;
}) {
  const [shown, setShown] = useState(false);
  const password = type === "password";
  return (
    <div className={cn("space-y-1", className)}>
      <div className="relative">
        <Input id={id} type={password && shown ? "text" : type} autoComplete={autoComplete} aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} placeholder=" "
          className={cn("peer h-14 rounded-xl px-4 pt-5 pb-1.5 text-base md:text-base", password && "pr-12")} {...reg} />
        <Label htmlFor={id} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-normal text-muted-foreground transition-all peer-focus:top-4 peer-focus:text-xs peer-focus:text-primary peer-[:not(:placeholder-shown)]:top-4 peer-[:not(:placeholder-shown)]:text-xs">
          {label}
        </Label>
        {password && (
          <button type="button" aria-label={t("auth.showPassword")} aria-pressed={shown} onClick={() => setShown(!shown)}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-xl text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
            {shown ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
          </button>
        )}
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">{error}</p>
      ) : hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

// Botones grandes y redondeados del flujo de acceso.
export const authButton = "h-12 w-full rounded-xl text-base font-semibold";

export function Divider({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
      {children}
    </p>
  );
}

// Logo oficial de Google para el botón de acceso (permitido por sus guías de marca).
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function Notice({ error, info }: { error?: string | null; info?: string | null }) {
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (info) return <p role="status" className="text-sm text-muted-foreground">{info}</p>;
  return null;
}

const origin = () => (typeof window === "undefined" ? env.siteUrl : window.location.origin);

// Sin `next`, vuelve a la URL actual (popover del header).
function GoogleButton({ next }: { next?: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" className={cn(authButton, "gap-3 font-medium")} onClick={async () => {
        const { error } = await createClient().auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: `${origin()}/auth/callback?next=${encodeURIComponent(
            next ?? safeNext(window.location.pathname + window.location.search),
          )}` },
        });
        if (error) setError(t("auth.googleFailed"));
      }}>
        <GoogleLogo />
        {t("auth.continueWithGoogle")}
      </Button>
      <Notice error={error} />
    </div>
  );
}

export function LoginForm({ next, onSuccess }: { next?: string; onSuccess?: () => void }) {
  const router = useRouter();
  const id = useId();
  const target = safeNext(next);
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const turnstile = useTurnstile();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(z.object({ email, password: z.string().min(1, t("validation.required")) })),
  });

  return (
    <form method="post" className="space-y-4" onSubmit={handleSubmit(async (v) => {
      setError(null);
      if (turnstile.required && !turnstile.token) return setError(t("auth.completeCaptcha"));
      const { error } = await createClient().auth.signInWithPassword({
        ...v, options: { captchaToken: turnstile.token },
      });
      turnstile.reset();
      if (error) return setError(t("auth.wrongCredentials"));
      // El carrito anónimo se une en Providers al recibir SIGNED_IN (también cubre Google).
      if (onSuccess) onSuccess();
      else router.replace(target);
      router.refresh();
    })}>
      <GoogleButton next={onSuccess ? undefined : target} />
      <Divider>{t("auth.orContinueWith")}</Divider>
      <FloatingField id={`${id}email`} label={t("auth.email")} type="email" autoComplete="email"
        error={errors.email?.message} reg={register("email")} />
      <div className="space-y-2">
        <FloatingField id={`${id}password`} label={t("auth.password")} type="password" autoComplete="current-password"
          error={errors.password?.message} reg={register("password")} />
        <Link href="/recuperar" className="-mt-2 -mb-2.5 ml-auto flex min-h-11 w-fit items-center text-sm font-medium text-primary hover:underline">{t("auth.forgotPassword")}</Link>
      </div>
      {turnstile.widget}
      <Notice error={error} />
      <Button type="submit" className={authButton} disabled={!hydrated || isSubmitting}>{t("auth.login.title")}</Button>
      <p className="text-center text-sm text-muted-foreground">
        {rich(t("auth.noAccount"), { link: (c) => (
          <Link href={next ? `/registro?next=${encodeURIComponent(target)}` : "/registro"} className="font-semibold text-primary hover:underline">{c}</Link>
        ) })}
      </p>
    </form>
  );
}

// Teléfono mexicano opcional: se quitan espacios, guiones y la lada +52 antes de exigir 10 dígitos.
const phone = z.string().transform(normalizePhone)
  .refine((v) => v === "" || /^\d{10}$/.test(v), t("validation.tenDigits"));

const legalLinks = {
  terms: (c: string) => <Link href="/terminos" className="underline">{c}</Link>,
  privacy: (c: string) => <Link href="/privacidad" className="underline">{c}</Link>,
};

function StrengthMeter({ value }: { value: string }) {
  const score = passwordStrength(value);
  if (!score) return null;
  const levels = t("auth.register.strengthLevels", { returnObjects: true });
  return (
    <div className="space-y-1" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span key={n} className={cn("h-1 flex-1 rounded-full bg-muted",
            n <= score && (score === 1 ? "bg-destructive" : score === 2 ? "bg-warn" : "bg-good"))} />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("auth.register.strength", { level: levels[score - 1] })}</p>
    </div>
  );
}

// `email` prellena el correo, p. ej. tras comprar como invitado (SPEC 25).
export function RegisterForm({ next }: { next?: string }) {
  const router = useRouter();
  const id = useId();
  // Destino tras confirmar el correo; sin `next` se conserva el de antes (/cuenta).
  const afterConfirm = safeNext(next);
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const turnstile = useTurnstile();
  const { register, handleSubmit, control, setValue, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(z.object({
      full_name: z.string().trim().min(2, t("validation.required")),
      email,
      password,
      phone,
      marketing_opt_in: z.boolean(),
    })),
    defaultValues: { full_name: "", email: "", password: "", phone: "", marketing_opt_in: false },
  });
  const pw = useWatch({ control, name: "password" });
  // Tras una compra de invitado, el correo llega por la pestaña (nunca por la URL) y se usa una sola vez.
  useEffect(() => {
    const saved = takeSignupEmail();
    if (saved) setValue("email", saved.slice(0, 254));
  }, [setValue]);

  return (
    <div className="space-y-4">
      <GoogleButton next={afterConfirm} />
      {LEGAL_REVIEWED && (
        <p className="text-xs text-muted-foreground">{rich(t("auth.register.googleLegalNote"), legalLinks)}</p>
      )}
      <Divider>{t("auth.register.orEmail")}</Divider>
      <form method="post" className="space-y-4" onSubmit={handleSubmit(async ({ full_name, phone, marketing_opt_in, ...v }) => {
        if (done) return;
        setError(null);
        if (turnstile.required && !turnstile.token) return setError(t("auth.completeCaptcha"));
        const { error } = await createClient().auth.signUp({
          ...v,
          options: {
            captchaToken: turnstile.token,
            // lentes-api copia estos datos al crear el cliente y los valida otra vez.
            data: { full_name, phone: phone || null, marketing_opt_in: LEGAL_REVIEWED && marketing_opt_in },
            emailRedirectTo: `${origin()}/auth/callback?next=${encodeURIComponent(afterConfirm)}`,
          },
        });
        turnstile.reset();
        // Sin distinguir "correo ya registrado": no se revela si existe.
        if (error) return setError(t("auth.register.failed"));
        setDone(true);
      })}>
        <p className="text-xs text-muted-foreground">{t("auth.register.requiredNote")}</p>
        <FloatingField id={`${id}name`} label={t("auth.register.fullNameRequired")} autoComplete="name"
          error={errors.full_name?.message} reg={register("full_name")} />
        <FloatingField id={`${id}email`} label={t("auth.register.emailRequired")} type="email" autoComplete="email"
          error={errors.email?.message} reg={register("email")} />
        <div className="space-y-2">
          <FloatingField id={`${id}password`} label={t("auth.register.passwordRequired")} type="password"
            autoComplete="new-password" error={errors.password?.message} hint={t("validation.minPassword")}
            reg={register("password")} />
          <StrengthMeter value={pw} />
        </div>
        <div className="ph-no-capture flex items-start gap-2">
          <span className="flex h-14 items-center rounded-xl border border-input px-4 text-base text-muted-foreground">
            {t("auth.register.phonePrefix")}<span className="sr-only">{t("auth.register.phonePrefixLabel")}</span>
          </span>
          <FloatingField id={`${id}phone`} label={t("auth.register.phone")} type="tel" autoComplete="tel-national"
            className="flex-1" error={errors.phone?.message} reg={{ ...register("phone"), inputMode: "numeric" }} />
        </div>
        {LEGAL_REVIEWED && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-primary" {...register("marketing_opt_in")} />
            <span>{rich(t("auth.register.marketing"), legalLinks)}</span>
          </label>
        )}
        {turnstile.widget}
        <Notice error={error} />
        <Button type="submit" className={authButton} disabled={!hydrated || isSubmitting || done}>{t("auth.register.title")}</Button>
        {LEGAL_REVIEWED && (
          <p className="text-xs text-muted-foreground">{rich(t("auth.register.legalNote"), legalLinks)}</p>
        )}
      </form>
      <Dialog.Root open={done} onOpenChange={(open) => {
        // Escape, clic fuera y "Continuar" llevan al mismo destino.
        if (!open) router.replace(safeNext(next, "/"));
      }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/30 supports-backdrop-filter:backdrop-blur-xs" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-xl bg-popover p-6 text-center text-popover-foreground shadow-lg">
            <CircleCheck className="mx-auto size-12 text-primary" aria-hidden="true" />
            <Dialog.Title className="text-xl font-semibold">{t("auth.register.successTitle")}</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">{t("auth.register.successBody")}</Dialog.Description>
            <Dialog.Close render={<Button className="w-full" />}>{t("auth.register.continue")}</Dialog.Close>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

export function RecoverForm() {
  const [info, setInfo] = useState<string | null>(null);
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const turnstile = useTurnstile();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(z.object({ email })),
  });

  return (
    <form method="post" className="space-y-4" onSubmit={handleSubmit(async ({ email }) => {
      setError(null);
      setInfo(null);
      if (turnstile.required && !turnstile.token) return setError(t("auth.completeCaptcha"));
      const { error } = await createClient().auth.resetPasswordForEmail(email, {
        redirectTo: `${origin()}/auth/callback?next=/cuenta/contrasena`,
        captchaToken: turnstile.token,
      });
      turnstile.reset();
      // Solo el captcha rechazado se avisa; lo demás recibe la respuesta neutra, que no revela si el correo existe.
      if (error?.code === "captcha_failed") return setError(t("auth.completeCaptcha"));
      setInfo(t("auth.recover.sent"));
    })}>
      <FloatingField id="email" label={t("auth.email")} type="email" autoComplete="email"
        error={errors.email?.message} reg={register("email")} />
      {turnstile.widget}
      <Notice error={error} info={info} />
      <Button type="submit" className={authButton} disabled={!hydrated || isSubmitting}>{t("auth.recover.send")}</Button>
    </form>
  );
}

export function NewPasswordForm() {
  const router = useRouter();
  const hydrated = useHydrated();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(z.object({ password })),
  });

  return (
    <form method="post" className="space-y-4" onSubmit={handleSubmit(async (v) => {
      const { error } = await createClient().auth.updateUser(v);
      if (error) return setError(t("auth.newPassword.failed"));
      router.replace("/cuenta");
    })}>
      <FloatingField id="password" label={t("auth.newPassword.title")} type="password" autoComplete="new-password"
        error={errors.password?.message} hint={t("validation.minPassword")} reg={register("password")} />
      <Notice error={error} />
      <Button type="submit" className={authButton} disabled={!hydrated || isSubmitting}>{t("common.save")}</Button>
    </form>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <Button variant="outline" onClick={async () => {
      await createClient().auth.signOut();
      router.replace("/");
      router.refresh();
    }}>
      {t("auth.signOut")}
    </Button>
  );
}
