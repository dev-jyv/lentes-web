"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, FileCheck2, Lock } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { AddressForm } from "@/components/cuenta/address-form";
import { PrescriptionForm, rxSummary } from "@/components/cuenta/prescription-form";
import { CartLoadError, isCartOutdated } from "@/components/tienda/cart-load-error";
import {
  addressLine, CartNotice, cartTotal, CheckoutSkeleton, EmptyCheckout, micasHref, PayTotal, StepPanel, Stepper, SummaryContent,
  type StepKey, type StepState,
} from "@/components/tienda/checkout-form";
import { useTurnstile } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createGuestCheckout, getGetCartQueryKey } from "@/lib/api/generated/api";
import type { GuestContact, GuestPrescriptionInput, Prescription, PrescriptionKind } from "@/lib/api/generated/model";
import { track } from "@/lib/analytics";
import { confirmCart } from "@/lib/confirm-cart";
import { formatMxn } from "@/lib/format";
import { readGuestDraft, writeGuestDraft, type GuestDraft } from "@/lib/guest-checkout";
import { isFirstLoad, useCart } from "@/lib/keep-last-ok";
import { LEGAL_REVIEWED } from "@/lib/legal";
import { normalizePhone } from "@/lib/phone";
import { t } from "@/lib/i18n";
import { revealFirstInvalid } from "@/lib/form";
import { rich } from "@/lib/rich";
import { usePayAttempt } from "@/lib/use-pay-attempt";

type Contact = Required<GuestContact>;
type Problem = { detail?: string; type?: string };

const contactSchema = z.object({
  email: z.string().trim().email(t("validation.invalidEmail")),
  first_name: z.string().trim().min(1, t("validation.required")).max(80, t("validation.max80")),
  last_name: z.string().trim().min(1, t("validation.required")).max(80, t("validation.max80")),
  phone: z.string().transform(normalizePhone).pipe(z.string().regex(/^\d{10}$/, t("validation.tenDigits"))),
  marketing_opt_in: z.boolean(),
});

// Paso Identificación: lo esencial para la compra y para escribirle sobre su pedido.
function ContactForm({ initial, onDone, onLogin }: { initial?: Contact; onDone: (c: Contact) => void; onLogin: () => void }) {
  const id = useId();
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(contactSchema),
    defaultValues: initial ?? { email: "", first_name: "", last_name: "", phone: "", marketing_opt_in: false },
  });
  const field = (name: "email" | "first_name" | "last_name" | "phone", label: string, extra: React.ComponentProps<"input">, wide = false) => {
    const err = errors[name]?.message;
    return (
      <div className={wide ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
        <Label htmlFor={`${id}${name}`}>{label}</Label>
        <Input id={`${id}${name}`} aria-invalid={!!err} aria-describedby={err ? `${id}${name}-error` : undefined} {...extra} {...register(name)} />
        {err && <p id={`${id}${name}-error`} className="text-xs text-destructive">{err}</p>}
      </div>
    );
  };
  return (
    <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((v) => onDone(v), (_, e) => revealFirstInvalid(e?.target))}>
      <p className="text-sm text-muted-foreground sm:col-span-2">{t("checkout.guest.contactIntro")}</p>
      {field("email", t("checkout.guest.email"), { type: "email", autoComplete: "email" }, true)}
      <p className="-mt-2 text-sm text-muted-foreground sm:col-span-2">
        {rich(t("checkout.guest.haveAccount"), { link: (c) => (
          <button type="button" onClick={onLogin} className="font-medium text-blue underline-offset-4 hover:underline">{c}</button>
        ) })}
      </p>
      {field("first_name", t("checkout.guest.firstName"), { autoComplete: "given-name" })}
      {field("last_name", t("checkout.guest.lastName"), { autoComplete: "family-name" })}
      {field("phone", t("checkout.guest.phone"), { type: "tel", inputMode: "tel", autoComplete: "tel-national" })}
      {LEGAL_REVIEWED && (
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--blue)]" {...register("marketing_opt_in")} />
          {t("checkout.guest.marketing")}
        </label>
      )}
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" size="lg" className="px-6">{t("checkout.guest.toShipping")}</Button>
      </div>
    </form>
  );
}

// Receta opcional del invitado (SPEC 29): valores, foto o ambos con el mismo formulario de la cuenta. Lo capturado vive
// solo en el estado del checkout y viaja en POST /v1/checkout/guest; nunca va a sessionStorage.
function GuestRx({ title, intro, notice, kind, requireGraduation = false, value, onReady }: {
  title: string; intro: string; notice?: React.ReactNode; kind: PrescriptionKind; requireGraduation?: boolean;
  value?: GuestPrescriptionInput; onReady: (input: GuestPrescriptionInput | undefined) => void;
}) {
  // "Cambiar" vuelve al formulario con los valores capturados (la foto se adjunta de nuevo).
  const [editing, setEditing] = useState<GuestPrescriptionInput | null>(null);
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-semibold">{title}</legend>
      <p className="text-sm text-muted-foreground">{intro}</p>
      {notice}
      {value ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-soft p-3 text-sm">
          <span className="flex min-w-0 items-center gap-2">
            <FileCheck2 className="size-4 shrink-0 text-blue" aria-hidden="true" />
            <span className="optic min-w-0">{t("checkout.guest.rxReady", { name: rxSummary(value) })}</span>
          </span>
          <Button variant="ghost" onClick={() => { setEditing(value); onReady(undefined); }}>{t("checkout.guest.rxChange")}</Button>
        </div>
      ) : (
        <div className="rounded-xl border p-4">
          <PrescriptionForm kind={kind} requireGraduation={requireGraduation} initial={editing as Prescription | null}
            onGuestReady={onReady} />
        </div>
      )}
    </fieldset>
  );
}

// Checkout sin cuenta (SPEC 25): Identificación → Envío → Receta (si aplica) → Pago, en el mismo acordeón de SPEC 19.
export function GuestCheckout({ onLogin }: { onLogin: () => void }) {
  const queryClient = useQueryClient();
  const cartQuery = useCart();
  const turnstile = useTurnstile();
  const started = useRef(false);
  // El borrador de la pestaña se lee una vez: este componente solo se monta en el navegador.
  const [draft, setDraft] = useState<GuestDraft>(() => readGuestDraft());
  // Receta de lentes de contacto: valores, "none" ("Continuar sin receta") o sin decidir; la de micas es obligatoria.
  const [rx, setRx] = useState<{ lens?: GuestPrescriptionInput | "none"; glasses?: GuestPrescriptionInput }>({});
  const [openStep, setOpenStep] = useState<StepKey | null>(null);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<{ step: StepKey; text: string } | null>(null);
  const [cartNotice, setCartNotice] = useState<string | null>(null);

  const beginAttempt = usePayAttempt(() => setPaying(false));

  const cart = cartQuery.data?.status === 200 ? cartQuery.data.data : undefined;
  const cartReady = !!cart && cart.items.length > 0;
  useEffect(() => {
    if (cartReady && !started.current) {
      started.current = true;
      track("checkout_started", { guest: true });
    }
  }, [cartReady]);

  if (isFirstLoad(cartQuery)) return <CheckoutSkeleton />;
  if (!cart || (cart.items.length === 0 && isCartOutdated(cartQuery))) {
    return <CartLoadError onRetry={() => void cartQuery.refetch()} retrying={cartQuery.isFetching} className="py-12" />;
  }
  // El carrito vacío se muestra igual que con sesión.
  if (cart.items.length === 0) return <EmptyCheckout />;

  const needsRx = cart.items.some((i) => i.product.requires_prescription);
  const needsGlassesRx = cart.items.some((i) => i.lens_package?.requires_prescription);
  const contact = draft.contact;
  const address = draft.address;
  const steps: { key: StepKey; label: string }[] = [
    { key: "contact", label: t("checkout.steps.contact") },
    { key: "address", label: t("checkout.steps.shipping") },
    ...(needsRx || needsGlassesRx ? [{
      key: "prescription" as const, label: needsGlassesRx ? t("checkout.steps.prescription") : t("checkout.steps.prescriptionOptional"),
    }] : []),
    { key: "payment", label: t("checkout.steps.payment") },
  ];
  const glassesDone = !needsGlassesRx || !!rx.glasses;
  const rxDone = (!needsRx || rx.lens !== undefined) && glassesDone;
  const lensInput = needsRx && rx.lens && rx.lens !== "none" ? rx.lens : undefined;
  const rxSummaryLine = [
    lensInput ? rxSummary(lensInput) : needsRx && rx.lens === "none" ? t("checkout.rx.none") : null,
    needsGlassesRx && rx.glasses ? rxSummary(rx.glasses) : null,
  ].filter(Boolean).join(" / ");
  const complete: Record<StepKey, boolean> = { contact: !!contact, address: !!address, prescription: rxDone, payment: false };
  const openable = (k: StepKey) => steps.slice(0, steps.findIndex((s) => s.key === k)).every((s) => complete[s.key]);
  const current: StepKey = openStep && openable(openStep) ? openStep : (steps.find((s) => !complete[s.key])?.key ?? "payment");
  const states = Object.fromEntries(steps.map((s) => [
    s.key, s.key === current ? "current" : complete[s.key] ? "done" : "pending",
  ])) as Record<StepKey, StepState>;
  const go = (k: StepKey) => {
    // Mientras se confirma el carrito y se crea el pedido no se cambia la dirección ni la receta que ya se enviaron.
    if (paying) return;
    setCartNotice(null);
    setOpenStep(k);
    requestAnimationFrame(() => document.getElementById(`step-${k}-header`)?.focus());
  };
  // Tras un paso, el siguiente que falte: si el cliente solo corrigió un paso ya hecho, no se le pide confirmar de nuevo
  // los demás.
  const next = (k: StepKey) => {
    const following = steps.slice(steps.findIndex((s) => s.key === k) + 1);
    const target = following.find((s) => !complete[s.key]);
    if (target) go(target.key);
  };
  const save = (patch: GuestDraft) => {
    writeGuestDraft(patch);
    setDraft((d) => ({ ...d, ...patch }));
  };
  // Envío se prellena con el nombre y el teléfono del contacto: si el cliente los corrige, la dirección que los conserva
  // iguales también cambia. Con otro destinatario o teléfono, se respeta lo que escribió.
  const saveContact = (c: Contact) => {
    const fullName = (v: Contact) => `${v.first_name} ${v.last_name}`;
    if (!contact || !address) return save({ contact: c });
    save({ contact: c, address: {
      ...address,
      recipient: address.recipient === fullName(contact) ? fullName(c) : address.recipient,
      phone: address.phone === contact.phone ? c.phone : address.phone,
    } });
  };
  const panel = (k: StepKey, title: string) => ({
    stepKey: k, index: steps.findIndex((s) => s.key === k) + 1, title, state: states[k],
    open: current === k, openable: openable(k) && !paying, onOpen: () => go(k),
  });
  const stepError = (k: StepKey) => error?.step === k && (
    <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error.text}</p>
  );

  async function pay() {
    if (!cart || !contact || !address || !rxDone || paying) return;
    setCartNotice(null);
    if (turnstile.required && !turnstile.token) return setError({ step: "payment", text: t("checkout.errors.captcha") });
    setPaying(true);
    setError(null);
    const { isCurrent, isLatest } = beginAttempt();
    const confirmed = await confirmCart(queryClient, cart);
    if (!isCurrent()) return;
    if (confirmed !== "same") {
      setPaying(false);
      return setCartNotice(t(confirmed === "changed" ? "checkout.errors.cartChanged" : "checkout.errors.cartUnconfirmed"));
    }
    const res = await createGuestCheckout({
      contact, address,
      prescription_upload: lensInput ?? null,
      glasses_prescription_upload: needsGlassesRx && rx.glasses ? rx.glasses : null,
      captcha_token: turnstile.token ?? "",
    }).catch(() => null);
    turnstile.reset();
    // Salió del checkout, o su sesión cambió, mientras se creaba el pedido: no se le lleva a pagar. El pedido queda sin pagar y
    // el siguiente intento lo reemplaza.
    if (!isCurrent()) {
      if (res?.status !== 201) void queryClient.invalidateQueries({ queryKey: getGetCartQueryKey() });
      // Si ya está pagando otra vez, el aviso del intento anterior lo confundiría.
      else if (isLatest()) toast(t("checkout.errors.leftBeforePaying"));
      return;
    }
    if (res?.status === 201) {
      writeGuestDraft({ order: { id: res.data.order_id, token: res.data.order_token } });
      // El pago ocurre en Mercado Pago; regresa a /pedido/[id] con el enlace privado.
      return window.location.assign(res.data.init_point);
    }
    setPaying(false);
    const problem = (res?.data as Problem | undefined) ?? {};
    // Con sesión abierta en otra pestaña, la página cambia al checkout de la cuenta.
    if (problem.type === "use-account-checkout") return window.location.reload();
    const text = Number(res?.status) === 503 ? t("checkout.errors.paymentsDown") : (problem.detail ?? t("checkout.errors.generic"));
    // La receta se corrige en su paso (archivo inválido, o micas sin graduación ni DP con 422); existencias, CAPTCHA y
    // límite de intentos, en Pago.
    const rxProblem = (res?.status === 409 && /receta/i.test(text)) || res?.status === 422;
    if (rxProblem && steps.some((s) => s.key === "prescription")) {
      setRx({});
      setError({ step: "prescription", text });
      return go("prescription");
    }
    setError({ step: "payment", text });
    await queryClient.invalidateQueries({ queryKey: getGetCartQueryKey() });
  }

  return (
    <div className="ph-no-capture">
      <Stepper steps={steps} states={states} locked={paying} onOpen={go} />
      {/* El carrito nuevo puede reabrir un paso anterior y cerrar Pago: el aviso se ve igual. */}
      {cartNotice && current !== "payment" && <CartNotice text={cartNotice} />}
      {isCartOutdated(cartQuery) && (
        <CartLoadError outdated onRetry={() => { setCartNotice(null); void cartQuery.refetch(); }} retrying={cartQuery.isFetching}
          className="mb-6 rounded-2xl border bg-card p-5 text-sm" />
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_380px] lg:gap-8">
        <details className="group rounded-2xl border bg-card lg:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2 font-medium">
              {t("checkout.summaryToggle")}
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
            </span>
            <strong className="font-display text-lg">{formatMxn(cartTotal(cart))}</strong>
          </summary>
          <div className="border-t p-4"><SummaryContent cart={cart} /></div>
        </details>

        <div className="space-y-3">
          <StepPanel {...panel("contact", t("checkout.guest.contactTitle"))} summary={contact && (
            <>{contact.email}<br />{contact.first_name} {contact.last_name} · {contact.phone}</>
          )}>
            <ContactForm initial={contact} onLogin={onLogin} onDone={(c) => { saveContact(c); next("contact"); }} />
          </StepPanel>

          <StepPanel {...panel("address", t("checkout.address.title"))} summary={address && (
            <><strong className="text-foreground">{address.recipient}</strong> · {addressLine(address)}<br />{address.references}</>
          )}>
            <AddressForm
              idPrefix="guest-address"
              submitLabel={t("checkout.guest.toNext")}
              initial={address ?? (contact && { recipient: `${contact.first_name} ${contact.last_name}`, phone: contact.phone })}
              onSubmit={({ is_default: _default, ...rest }) => {
                void _default;
                save({ address: rest });
                next("address");
              }}
            />
          </StepPanel>

          {(needsRx || needsGlassesRx) && (
            <StepPanel {...panel("prescription", needsGlassesRx ? t("checkout.rx.title") : t("checkout.rx.titleOptional"))} summary={rxSummaryLine}>
              {stepError("prescription")}
              {needsRx && (
                <GuestRx title={t("checkout.rx.lensesTitleOptional")} intro={t("checkout.guest.rxIntro")} kind="contact_lens"
                  value={lensInput} onReady={(input) => { setRx((r) => ({ ...r, lens: input })); setOpenStep("prescription"); }} />
              )}
              {needsGlassesRx && (
                <GuestRx title={t("checkout.rx.framesTitle")} intro={t("checkout.rx.framesIntro")} kind="glasses" requireGraduation
                  notice={!rx.glasses && (
                    <p className="rounded-xl border border-dashed p-4 text-sm">
                      {rich(t("checkout.rx.framesMissing"), { link: (c) => <Link href={micasHref(cart.items)} className="font-medium text-blue underline">{c}</Link> })}
                    </p>
                  )}
                  value={rx.glasses} onReady={(input) => { setRx((r) => ({ ...r, glasses: input })); setOpenStep("prescription"); }} />
              )}
              <div className="flex flex-wrap justify-end gap-2">
                {needsRx && (
                  <Button variant="outline" size="lg" className="px-6" disabled={!glassesDone}
                    onClick={() => { setError(null); setRx((r) => ({ ...r, lens: "none" })); next("prescription"); }}>
                    {t("checkout.rx.skip")}
                  </Button>
                )}
                <Button size="lg" className="px-6" disabled={!rxDone} onClick={() => { setError(null); next("prescription"); }}>{t("checkout.continue")}</Button>
              </div>
            </StepPanel>
          )}

          <StepPanel {...panel("payment", t("checkout.payment.title"))}>
            <dl className="space-y-2 rounded-xl bg-secondary p-4 text-sm">
              {contact && (
                <div>
                  <dt className="text-muted-foreground">{t("checkout.guest.contactTitle")}</dt>
                  <dd>{contact.email} · {contact.phone}</dd>
                </div>
              )}
              {address && (
                <div>
                  <dt className="text-muted-foreground">{t("checkout.payment.shipTo")}</dt>
                  <dd><strong>{address.recipient}</strong> · {addressLine(address)}</dd>
                </div>
              )}
            </dl>
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("checkout.payment.note")}
            </p>
            {turnstile.widget}
            {cartNotice && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{cartNotice}</p>}
            {stepError("payment")}
            <PayTotal cart={cart} />
            <Button size="lg" className="h-12 w-full text-base" aria-busy={paying || undefined}
              disabled={!contact || !address || !rxDone || paying} onClick={pay}>
              {paying ? t("checkout.redirecting") : t("checkout.pay")}
            </Button>
          </StepPanel>
        </div>

        <aside aria-label={t("checkout.summary")} className="hidden h-fit rounded-2xl border bg-card p-6 lg:sticky lg:top-36 lg:block">
          <h2 className="mb-4 text-lg">{t("checkout.summary")}</h2>
          <SummaryContent cart={cart} />
        </aside>
      </div>
    </div>
  );
}
