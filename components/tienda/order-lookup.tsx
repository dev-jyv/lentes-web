"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { authButton, FloatingField } from "@/components/auth/auth-forms";
import { useTurnstile } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics";
import { lookupOrder } from "@/lib/api/generated/api";
import { t } from "@/lib/i18n";
import { useHydrated } from "@/lib/use-hydrated";

// Folio como lo muestra la tienda (LC-000123) o solo su número; devuelve el entero o null.
export function parseFolio(value: string): number | null {
  const m = /^\s*(?:lc\s*-?\s*)?(\d{1,15})\s*$/i.exec(value);
  const n = m ? Number(m[1]) : 0;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// Correo si lleva @; si no, teléfono de 10 dígitos (sin espacios, guiones ni lada 52). Null si no es ninguno.
export function parseContact(value: string): { email: string } | { phone: string } | null {
  const v = value.trim();
  if (v.includes("@")) return z.string().email().safeParse(v).success ? { email: v } : null;
  if (/[^\d\s()+-]/.test(v)) return null;
  let digits = v.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("52")) digits = digits.slice(2);
  return digits.length === 10 ? { phone: digits } : null;
}

const schema = z.object({
  number: z.string().refine((v) => parseFolio(v) !== null, t("orderLookup.invalidNumber")),
  contact: z.string().refine((v) => parseContact(v) !== null, t("orderLookup.invalidContact")),
});

// Consulta de pedidos sin sesión (SPEC 27): folio y correo o teléfono abren el pedido con su enlace privado.
export function OrderLookup() {
  const router = useRouter();
  const hydrated = useHydrated();
  const turnstile = useTurnstile();
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { number: "", contact: "" },
  });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    if (turnstile.required && !turnstile.token) return setError(t("auth.completeCaptcha"));
    const res = await lookupOrder({
      number: parseFolio(v.number)!,
      ...parseContact(v.contact)!,
      captcha_token: turnstile.token ?? "",
    }).catch(() => null);
    turnstile.reset();
    if (res?.status === 200) {
      track("order_lookup", { result: "found" });
      setOpening(true);
      return router.push(`/pedido/${res.data.order_id}?t=${encodeURIComponent(res.data.order_token)}`);
    }
    const detail = (res?.data as { detail?: string } | undefined)?.detail;
    switch (res?.status) {
      case 404:
        track("order_lookup", { result: "not_found" });
        return setError(detail ?? t("orderLookup.notFound"));
      case 429:
        track("order_lookup", { result: "rate_limited" });
        return setError(t("orderLookup.tooMany"));
      case 403:
        return setError(t("auth.completeCaptcha"));
      case 400:
        return setError(detail ?? t("orderLookup.failed"));
      case 503:
        return setError(t("orderLookup.unavailable"));
      default:
        return setError(t("orderLookup.failed"));
    }
  });

  return (
    <form method="post" noValidate className="space-y-4" onSubmit={onSubmit}>
      <FloatingField id="lookup-number" label={t("orderLookup.number")} autoComplete="off"
        hint={t("orderLookup.numberHint")} error={errors.number?.message} reg={register("number")} />
      <FloatingField id="lookup-contact" label={t("orderLookup.contact")} autoComplete="email"
        hint={t("orderLookup.contactHint")} error={errors.contact?.message} reg={register("contact")} />
      {turnstile.widget}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className={authButton} disabled={!hydrated || isSubmitting || opening} aria-busy={isSubmitting || opening || undefined}>
        {t("orderLookup.submit")}
      </Button>
    </form>
  );
}
