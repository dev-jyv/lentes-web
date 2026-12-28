"use client";

import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, ChevronDown, Lock, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AddressForm } from "@/components/cuenta/address-form";
import { PrescriptionForm } from "@/components/cuenta/prescription-form";
import { CartLoadError, isCartOutdated } from "@/components/tienda/cart-load-error";
import { FrameDetails, hasMicas, LensDetails, LineImage } from "@/components/tienda/cart-view";
import {
  createCheckout, getGetCartQueryKey,
} from "@/lib/api/generated/api";
import type { Address, Cart, CartItem, Prescription, PrescriptionKind } from "@/lib/api/generated/model";
import { track } from "@/lib/analytics";
import { confirmCart } from "@/lib/confirm-cart";
import { formatLeadTime, formatMxn, productHref } from "@/lib/format";
import { imageSrc } from "@/lib/images";
import { hasRxValues, isUsable, rxName, rxStatusLabel } from "@/lib/prescription";
import { t } from "@/lib/i18n";
import { isFirstLoad, useAddresses, useCart, usePrescriptions } from "@/lib/keep-last-ok";
import { rich } from "@/lib/rich";
import { usePayAttempt } from "@/lib/use-pay-attempt";

export type StepKey = "contact" | "address" | "prescription" | "payment";
export type StepState = "done" | "current" | "pending";

// La API manda `detail` en español y apto para el cliente en 409 (existencias, receta, carrito vacío) y en 422 (micas
// sin graduación o sin distancia pupilar, SPEC 29).
export function checkoutMessage(status?: number, detail?: string) {
  switch (status) {
    case 409:
      return detail ?? t("checkout.errors.unavailable");
    case 422:
      return detail ?? t("checkout.errors.micas");
    case 403:
      return t("checkout.errors.captcha");
    case 404:
      return t("checkout.errors.notFound");
    case 503:
      return t("checkout.errors.paymentsDown");
    default:
      return t("checkout.errors.generic");
  }
}

export const addressLine = (a: Pick<Address, "street" | "ext_number" | "int_number" | "neighborhood" | "postal_code">) =>
  `${a.street} ${a.ext_number}${a.int_number ? t("checkout.address.interior", { number: a.int_number }) : ""}, ${a.neighborhood}, ${a.postal_code}`;
const rxLine = (r: Prescription) => `${rxName(r)} · ${rxStatusLabel[r.status]}`;

// Las micas se fabrican con la esfera de cada ojo y la distancia pupilar (SPEC 29): solo esas recetas sirven.
export const servesMicas = (r: Pick<Prescription, "od_sphere" | "os_sphere" | "pd_mm">) => hasRxValues(r) && r.pd_mm != null;
// Renglón con micas graduadas: a su ficha se vuelve para configurarlas otra vez.
export const micasItem = (items: CartItem[]) => items.find((i) => i.lens_package?.requires_prescription);
export const micasHref = (items: CartItem[]) => {
  const item = micasItem(items);
  return item ? productHref({ category: "frame", slug: item.product.slug }) : "/armazones";
};

// Tarjeta seleccionable: el radio nativo queda oculto a la vista pero sigue siendo el control accesible.
function ChoiceCard({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-4 text-sm transition-colors hover:border-blue/50 has-[:checked]:border-blue has-[:checked]:bg-blue-soft has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
      <input type="radio" name={name} className="peer sr-only" checked={checked} onChange={onChange} />
      <span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 border-input peer-checked:border-blue">
        <span className={cn("size-2.5 rounded-full bg-blue transition-transform", checked ? "scale-100" : "scale-0")} />
      </span>
      <span className="min-w-0 leading-relaxed">{children}</span>
    </label>
  );
}

export function Stepper({ steps, states, locked = false, onOpen }: {
  steps: { key: StepKey; label: string }[]; states: Record<StepKey, StepState>; locked?: boolean; onOpen: (k: StepKey) => void;
}) {
  return (
    <ol aria-label={t("checkout.stepsLabel")} className="mb-8 flex items-center gap-2 text-sm sm:gap-3">
      {steps.map((s, i) => {
        const state = states[s.key];
        const dot = (
          <span className={cn(
            "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold transition-colors",
            state === "done" && "bg-blue text-white",
            state === "current" && "bg-blue text-white ring-4 ring-blue-soft",
            state === "pending" && "border border-border text-muted-foreground",
          )}>
            {state === "done" ? <Check className="size-4" aria-hidden="true" /> : i + 1}
          </span>
        );
        const label = <span className={cn("hidden sm:inline", state === "pending" ? "text-muted-foreground" : "font-medium text-foreground")}>{s.label}</span>;
        return (
          <li key={s.key} className="flex flex-1 items-center gap-2 last:flex-none sm:gap-3" aria-current={state === "current" ? "step" : undefined}>
            {state === "done" ? (
              <button type="button" aria-disabled={locked || undefined} onClick={() => onOpen(s.key)} className="flex items-center gap-2 rounded-full outline-none aria-disabled:cursor-not-allowed focus-visible:ring-3 focus-visible:ring-ring/50">
                {/* El nombre accesible es solo "Paso: completado"; la etiqueta visible lo repetiría. */}
                {dot}<span aria-hidden="true" className="contents">{label}</span><span className="sr-only">{t("checkout.stepDone", { step: s.label })}</span>
              </button>
            ) : (
              <span className="flex items-center gap-2">{dot}{label}<span className="sr-only sm:hidden">{s.label}</span></span>
            )}
            {i < steps.length - 1 && <span aria-hidden="true" className={cn("h-px flex-1", state === "done" ? "bg-blue" : "bg-border")} />}
          </li>
        );
      })}
    </ol>
  );
}

export function StepPanel({
  stepKey, index, title, state, open, openable, summary, onOpen, children,
}: {
  stepKey: StepKey; index: number; title: string; state: StepState; open: boolean; openable: boolean;
  summary?: ReactNode; onOpen: () => void; children: ReactNode;
}) {
  const headerId = `step-${stepKey}-header`;
  const panelId = `step-${stepKey}-panel`;
  return (
    <section className={cn("rounded-2xl border bg-card transition-shadow", open && "border-blue/40 shadow-sm")}>
      <h2 className="text-lg">
        <button
          id={headerId} type="button" aria-expanded={open} aria-controls={panelId}
          aria-disabled={!openable || undefined}
          onClick={() => { if (openable && !open) onOpen(); }}
          className={cn(
            "flex w-full items-center gap-3 rounded-2xl p-5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            !openable && "cursor-not-allowed",
          )}
        >
          <span aria-hidden="true" className={cn(
            "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold",
            state === "done" ? "bg-blue text-white" : state === "current" ? "bg-blue text-white" : "border border-border text-muted-foreground",
          )}>
            {state === "done" ? <Check className="size-4" aria-hidden="true" /> : index}
          </span>
          <span className={cn("font-display", state === "pending" && "text-muted-foreground")}>{title}</span>
          {!open && state === "done" && <span className="ml-auto text-sm font-medium text-blue">{t("checkout.change")}</span>}
        </button>
      </h2>
      {!open && state === "done" && summary && (
        <div className="-mt-2 px-5 pb-5 pl-15 text-sm text-muted-foreground">{summary}</div>
      )}
      <div id={panelId} role="region" aria-labelledby={headerId} hidden={!open} className="space-y-4 px-5 pb-5">
        {open && children}
      </div>
    </section>
  );
}

// Recetas de la cuenta para elegir y "Agregar una receta nueva", que abre el formulario dentro del paso (SPEC 29).
function RxGroup({
  title, name, intro, notice, items, value, onPick, kind, requireGraduation = false,
}: {
  title: string; name: string; intro: string; notice?: ReactNode; items: Prescription[]; value: string | undefined;
  onPick: (id: string) => void; kind: PrescriptionKind; requireGraduation?: boolean;
}) {
  // Micas sin ninguna receta que sirva: el formulario se abre de una vez.
  const [adding, setAdding] = useState(requireGraduation && items.length === 0);
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-semibold">{title}</legend>
      <p className="text-sm text-muted-foreground">{intro}</p>
      {notice}
      {items.length > 0 && (
        <ul className="space-y-2">
          {items.map((r) => (
            <li key={r.id}>
              <ChoiceCard name={name} checked={value === r.id} onChange={() => onPick(r.id)}>
                <strong>{rxName(r)}</strong> · {rxStatusLabel[r.status]}<br />
                {hasRxValues(r) ? <span className="optic">{t("rx.eyes", { od: r.od_sphere, os: r.os_sphere })}</span> : t("checkout.rx.photoOnly")}
                {r.pd_mm != null && <> · <span className="optic">{t("rx.pd", { value: r.pd_mm })}</span></>}
                {r.expires_at && <span className="text-muted-foreground"> · {t("rx.validUntil", { date: r.expires_at })}</span>}
              </ChoiceCard>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <div className="space-y-3 rounded-xl border p-4">
          <PrescriptionForm kind={kind} requireGraduation={requireGraduation}
            onCreated={(id) => { setAdding(false); onPick(id); }} />
          {items.length > 0 && (
            <Button variant="ghost" onClick={() => setAdding(false)}>{t("checkout.rx.cancelNew")}</Button>
          )}
        </div>
      ) : (
        <Button variant="outline" onClick={() => setAdding(true)}>{t("checkout.rx.addNew")}</Button>
      )}
    </fieldset>
  );
}

// Total con envío. La API calcula el envío vigente desde que lo agregó al carrito; una API anterior no lo manda y entonces
// el resumen muestra solo el subtotal, como antes.
export const cartShipping = (cart: Cart): number | null => cart.shipping_cents ?? null;
export const cartTotal = (cart: Cart) => cart.subtotal_cents + (cartShipping(cart) ?? 0);

// Monto junto al botón de pago: en celular el resumen queda arriba, plegado, y lejos de "Pagar".
export function PayTotal({ cart }: { cart: Cart }) {
  return (
    <p className="flex items-baseline justify-between gap-2">
      <span>{cartShipping(cart) != null ? t("checkout.total") : t("cart.subtotal")}</span>
      <strong className="font-display text-2xl">{formatMxn(cartTotal(cart))}</strong>
    </p>
  );
}

export function SummaryContent({ cart }: { cart: Cart }) {
  const hasFrames = cart.items.some((i) => i.category === "frame");
  const shipping = cartShipping(cart);
  const total = cartTotal(cart);
  return (
    <div className="space-y-4">
      <ul className="space-y-4">
        {cart.items.map((i) => (
          <li key={i.id} className="flex gap-3 text-sm">
            <span className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-secondary">
              <LineImage src={imageSrc(i.product.image_url)} />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex justify-between gap-2">
                <span className="font-medium">{t("format.quantity", { count: i.quantity })}{i.product.name}</span>
                <span className="shrink-0">{formatMxn(i.line_total_cents)}</span>
              </div>
              {i.category === "frame" ? <FrameDetails item={i} /> : i.category === "contact_lens" && <LensDetails item={i} />}
            </div>
          </li>
        ))}
      </ul>
      <dl className="space-y-2 border-t pt-4">
        {shipping != null && (
          <div className="flex justify-between text-sm">
            <dt>{t("checkout.shipping")}</dt>
            <dd>{shipping > 0 ? formatMxn(shipping) : t("checkout.shippingFree")}</dd>
          </div>
        )}
        <div className="flex items-baseline justify-between">
          <dt>{shipping != null ? t("checkout.total") : t("cart.subtotal")}</dt>
          <dd><strong className="font-display text-2xl">{formatMxn(total)}</strong></dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">{shipping != null ? t("checkout.priceNoteWithShipping") : t("checkout.priceNote")}</p>
      {hasFrames && (
        <p className="text-xs text-muted-foreground">
          {cart.frame_lead_time_days != null && <>{t("checkout.leadTime", { time: formatLeadTime(cart.frame_lead_time_days) })} </>}
          {hasMicas(cart.items) && rich(t("checkout.customLenses"), { link: (c) => <Link href="/cambios-y-devoluciones" className="underline">{c}</Link> })}
        </p>
      )}
    </div>
  );
}

export function CheckoutSkeleton() {
  return (
    <div aria-busy="true" aria-label={t("common.loading")}>
      <Skeleton className="mb-8 h-7 w-full max-w-md" />
      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-3">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-16 w-full rounded-2xl" />
        </div>
        <Skeleton className="hidden h-72 w-full rounded-2xl lg:block" />
      </div>
    </div>
  );
}

// El paso de Pago se cerró con el botón que tenía el foco: el aviso lo recibe y queda a la vista.
const focusOnMount = (el: HTMLElement | null) => el?.focus();
export function CartNotice({ text }: { text: string }) {
  return (
    <p ref={focusOnMount} tabIndex={-1} role="alert" className="mb-6 scroll-mt-40 rounded-lg bg-destructive/10 p-3 text-sm text-destructive outline-none">
      {text}
    </p>
  );
}

function ListLoadError({ text, query }: { text: string; query: { isFetching: boolean; refetch: () => unknown } }) {
  return (
    <div className="space-y-3 text-sm">
      <p role="alert" className="text-destructive">{text}</p>
      <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
        {query.isFetching ? t("common.loading") : t("common.retry")}
      </Button>
    </div>
  );
}

export function EmptyCheckout() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-2xl border bg-card px-6 py-12 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-blue-soft text-blue"><ShoppingBag className="size-7" aria-hidden="true" /></span>
      <p className="text-lg">{t("checkout.emptyCart")}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href="/armazones" className={buttonVariants({ size: "lg", className: "px-4" })}>{t("checkout.browseFrames")}</Link>
        <Link href="/lentes" className={buttonVariants({ size: "lg", variant: "outline", className: "px-4" })}>{t("checkout.browseLenses")}</Link>
      </div>
    </div>
  );
}

export function CheckoutForm() {
  const queryClient = useQueryClient();
  const cartQuery = useCart();
  const addressesQuery = useAddresses();
  const rxQuery = usePrescriptions();
  const started = useRef(false);
  // Receta de lentes de contacto: un id, "none" ("Continuar sin receta") o null mientras el cliente no decide.
  const [pickedRx, setPickedRx] = useState<string | null>(null);
  const [pickedGlassesRx, setPickedGlassesRx] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState<{ address: Address; at: number }[]>([]);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rxError, setRxError] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState<string | null>(null);
  const [openStep, setOpenStep] = useState<StepKey | null>(null);

  const beginAttempt = usePayAttempt(() => setPaying(false));

  const cartReady = cartQuery.data?.status === 200 && cartQuery.data.data.items.length > 0;
  useEffect(() => {
    if (cartReady && !started.current) {
      started.current = true;
      track("checkout_started", { guest: false });
    }
  }, [cartReady]);

  if (isFirstLoad(cartQuery) || isFirstLoad(addressesQuery) || isFirstLoad(rxQuery)) return <CheckoutSkeleton />;
  if (cartQuery.data?.status !== 200 || (cartQuery.data.data.items.length === 0 && isCartOutdated(cartQuery))) {
    // La misma falla suele tirar direcciones y recetas: se releen también.
    const retry = () => {
      void cartQuery.refetch();
      if (addressesQuery.data?.status !== 200) void addressesQuery.refetch();
      if (rxQuery.data?.status !== 200) void rxQuery.refetch();
    };
    return <CartLoadError onRetry={retry} retrying={cartQuery.isFetching} className="py-12" />;
  }
  const cart = cartQuery.data.data;
  // Sin una lista leída no se sabe si el cliente tiene direcciones: ofrecer el formulario como si no tuviera cambiaría su
  // dirección predeterminada por la nueva.
  const addressesLoaded = addressesQuery.data?.status === 200;
  const listed = addressesQuery.data?.status === 200 ? addressesQuery.data.data.items : [];
  // Si la relectura tras guardar una dirección falla o queda en pausa sin conexión, la lista anterior no la trae: se agrega
  // hasta que llegue una lista leída después de guardarla.
  const unlisted = saved.filter((s) => s.at >= addressesQuery.dataUpdatedAt && !listed.some((a) => a.id === s.address.id));
  const addresses = [...listed, ...unlisted.map((s) => s.address)];
  if (cart.items.length === 0) return <EmptyCheckout />;

  const needsRx = cart.items.some((i) => i.product.requires_prescription);
  const needsGlassesRx = cart.items.some((i) => i.lens_package?.requires_prescription);
  const rxLoaded = rxQuery.data?.status === 200;
  const usable = (rxQuery.data?.status === 200 ? rxQuery.data.data.items : []).filter(isUsable);
  // Una receta de armazones y una de lentes de contacto no son intercambiables. Para micas solo sirven las que traen la
  // esfera de cada ojo y la distancia pupilar (SPEC 29).
  const prescriptions = usable.filter((r) => (r.kind ?? "contact_lens") === "contact_lens");
  const glassesPrescriptions = usable.filter((r) => r.kind === "glasses" && servesMicas(r));
  // La de armazones más reciente, aunque siga en revisión: es la que se acaba de capturar en el configurador (SPEC 17).
  const newest = (list: typeof usable) => list.reduce<Prescription | undefined>((a, r) => (!a || r.created_at > a.created_at ? r : a), undefined)?.id;
  // La receta de lentes de contacto es opcional (SPEC 29): el paso se completa al elegir una o "Continuar sin receta".
  const prescriptionId = needsRx && pickedRx && pickedRx !== "none" ? pickedRx : undefined;
  const glassesPrescriptionId = needsGlassesRx ? (pickedGlassesRx ?? newest(glassesPrescriptions)) : undefined;
  const lensDone = !needsRx || pickedRx !== null;
  const glassesDone = !needsGlassesRx || !!glassesPrescriptionId;
  const rxMissing = !lensDone || !glassesDone;
  // Con micas el paso no es opcional; solo con lentes de contacto se llama "Receta (opcional)".
  const rxTitle = needsGlassesRx ? t("checkout.rx.title") : t("checkout.rx.titleOptional");
  const addressId = picked ?? addresses.find((a) => a.is_default)?.id ?? addresses[0]?.id;
  const address = addresses.find((a) => a.id === addressId);

  const steps: { key: StepKey; label: string }[] = [
    { key: "address", label: t("checkout.steps.address") },
    ...(needsRx || needsGlassesRx ? [{
      key: "prescription" as const, label: needsGlassesRx ? t("checkout.steps.prescription") : t("checkout.steps.prescriptionOptional"),
    }] : []),
    { key: "payment", label: t("checkout.steps.payment") },
  ];
  const complete: Record<StepKey, boolean> = { contact: true, address: !!address, prescription: !rxMissing && !rxError, payment: false };
  const openable = (k: StepKey) => steps.slice(0, steps.findIndex((s) => s.key === k)).every((s) => complete[s.key]);
  // Se abre el primer paso incompleto hasta que el cliente elija otro. Elegir algo dentro de un paso lo fija abierto: si
  // no, al completarse se cerraría solo y saltaría al siguiente sin que el cliente pulse "Continuar".
  const current: StepKey = openStep && openable(openStep) ? openStep : (steps.find((s) => !complete[s.key])?.key ?? "payment");
  const states = Object.fromEntries(steps.map((s) => [
    s.key, s.key === current ? "current" : complete[s.key] ? "done" : "pending",
  ])) as Record<StepKey, StepState>;
  // El foco sigue al paso que se abre con "Continuar" o "Cambiar", una vez pintado.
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
  const pickedRxs = [
    needsRx ? prescriptions.find((r) => r.id === prescriptionId) : undefined,
    needsGlassesRx ? glassesPrescriptions.find((r) => r.id === glassesPrescriptionId) : undefined,
  ].filter((r): r is Prescription => !!r);
  const rxSummaryLine = [
    ...pickedRxs.map(rxLine),
    ...(needsRx && pickedRx === "none" ? [t("checkout.rx.none")] : []),
  ].join(" / ");

  async function pay() {
    if (!addressId || rxMissing || paying) return;
    setPaying(true);
    setError(null);
    setCartNotice(null);
    const { isCurrent, isLatest } = beginAttempt();
    const confirmed = await confirmCart(queryClient, cart);
    if (!isCurrent()) return;
    if (confirmed !== "same") {
      setPaying(false);
      return setCartNotice(t(confirmed === "changed" ? "checkout.errors.cartChanged" : "checkout.errors.cartUnconfirmed"));
    }
    // El mutator lanza si falla la red: sin el catch el botón se quedaría en "Redirigiendo…" sin aviso.
    const res = await createCheckout({
      address_id: addressId, prescription_id: prescriptionId ?? null, glasses_prescription_id: glassesPrescriptionId ?? null,
    }).catch(() => null);
    // Salió del checkout, o su sesión cambió, mientras se creaba el pedido: no se le lleva a pagar. El pedido queda sin pagar y
    // el siguiente intento lo reemplaza.
    if (!isCurrent()) {
      if (res?.status !== 201) void queryClient.invalidateQueries({ queryKey: getGetCartQueryKey() });
      // Si ya está pagando otra vez, el aviso del intento anterior lo confundiría.
      else if (isLatest()) toast(t("checkout.errors.leftBeforePaying"));
      return;
    }
    if (res?.status !== 201) {
      setPaying(false);
      const text = checkoutMessage(res?.status, (res?.data as { detail?: string } | undefined)?.detail);
      // Micas sin graduación o sin DP (422): se corrige en el paso de receta.
      if (res?.status === 422 && needsGlassesRx) {
        setPickedGlassesRx(null);
        setRxError(text);
        return go("prescription");
      }
      setError(text);
      return queryClient.invalidateQueries({ queryKey: getGetCartQueryKey() });
    }
    // El pago ocurre en Mercado Pago; regresamos a /checkout/resultado.
    window.location.assign(res.data.init_point);
  }

  const panel = (k: StepKey) => ({
    stepKey: k,
    index: steps.findIndex((s) => s.key === k) + 1,
    title: k === "address" ? t("checkout.address.title") : k === "prescription" ? rxTitle : t("checkout.payment.title"),
    state: states[k],
    open: current === k,
    openable: openable(k) && !paying,
    onOpen: () => go(k),
  });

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
          <StepPanel {...panel("address")} summary={address && <><strong className="text-foreground">{address.recipient}</strong> · {addressLine(address)}</>}>
            {!addressesLoaded ? (
              <ListLoadError text={t("checkout.address.loadFailed")} query={addressesQuery} />
            ) : addresses.length > 0 && !adding ? (
              <>
                <fieldset>
                  <legend className="sr-only">{t("checkout.address.title")}</legend>
                  <ul className="space-y-2">
                    {addresses.map((a) => (
                      <li key={a.id}>
                        <ChoiceCard name="address" checked={addressId === a.id} onChange={() => setPicked(a.id)}>
                          <strong>{a.recipient}</strong><br />
                          {a.street} {a.ext_number}{a.int_number ? t("checkout.address.interior", { number: a.int_number }) : ""}, {a.neighborhood}<br />
                          <span className="text-muted-foreground">{a.city}, {a.state} {a.postal_code} · {a.phone}</span>
                        </ChoiceCard>
                      </li>
                    ))}
                  </ul>
                </fieldset>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button variant="ghost" size="lg" className="text-blue" onClick={() => setAdding(true)}>{t("checkout.address.addAnother")}</Button>
                  <Button size="lg" className="px-6" disabled={!address} onClick={() => next("address")}>{t("checkout.continue")}</Button>
                </div>
              </>
            ) : (
              <AddressForm
                idPrefix="checkout-address"
                // Con direcciones guardadas, la nueva solo pasa a ser la predeterminada si el cliente lo marca.
                showDefault={addresses.length > 0}
                onCancel={addresses.length > 0 ? () => setAdding(false) : undefined}
                onSaved={(a) => { setSaved((list) => [...list, { address: a, at: Date.now() }]); setPicked(a.id); setAdding(false); next("address"); }}
              />
            )}
          </StepPanel>

          {(needsRx || needsGlassesRx) && (
            <StepPanel {...panel("prescription")} summary={rxSummaryLine}>
              {rxError && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{rxError}</p>}
              {/* Sin la lista leída no se dice que no hay recetas ni se pide capturar una que quizá ya está guardada.
                  Con una lista anterior, puede faltar la que se acaba de guardar. */}
              {(!rxLoaded || rxQuery.isError) && <ListLoadError text={t("checkout.rx.loadFailed")} query={rxQuery} />}
              {rxLoaded && needsRx && (
                <RxGroup
                  title={t("checkout.rx.lensesTitleOptional")} name="rx" kind="contact_lens"
                  intro={t("checkout.rx.lensesIntro")}
                  items={prescriptions} value={prescriptionId} onPick={(id) => { setRxError(null); setPickedRx(id); setOpenStep("prescription"); }}
                />
              )}
              {rxLoaded && needsGlassesRx && (
                <RxGroup
                  title={t("checkout.rx.framesTitle")} name="glasses-rx" kind="glasses" requireGraduation
                  intro={t("checkout.rx.framesIntro")}
                  notice={glassesPrescriptions.length === 0 && !(rxQuery.isError && glassesPrescriptionId) && (
                    <p className="rounded-xl border border-dashed p-4 text-sm">
                      {rich(t("checkout.rx.framesMissing"), { link: (c) => <Link href={micasHref(cart.items)} className="font-medium text-blue underline">{c}</Link> })}
                    </p>
                  )}
                  items={glassesPrescriptions} value={glassesPrescriptionId} onPick={(id) => { setRxError(null); setPickedGlassesRx(id); setOpenStep("prescription"); }}
                />
              )}
              <div className="flex flex-wrap justify-end gap-2">
                {needsRx && (
                  <Button variant="outline" size="lg" className="px-6" disabled={!glassesDone}
                    onClick={() => { setRxError(null); setPickedRx("none"); next("prescription"); }}>
                    {t("checkout.rx.skip")}
                  </Button>
                )}
                <Button size="lg" className="px-6" disabled={rxMissing} onClick={() => { setRxError(null); next("prescription"); }}>{t("checkout.continue")}</Button>
              </div>
            </StepPanel>
          )}

          <StepPanel {...panel("payment")}>
            <dl className="space-y-2 rounded-xl bg-secondary p-4 text-sm">
              {address && (
                <div>
                  <dt className="text-muted-foreground">{t("checkout.payment.shipTo")}</dt>
                  <dd><strong>{address.recipient}</strong> · {addressLine(address)}</dd>
                </div>
              )}
              {rxSummaryLine && (
                <div>
                  <dt className="text-muted-foreground">{t("checkout.payment.prescription")}</dt>
                  <dd>{rxSummaryLine}</dd>
                </div>
              )}
            </dl>
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("checkout.payment.note")}
            </p>
            {(cartNotice ?? error) && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{cartNotice ?? error}</p>}
            <PayTotal cart={cart} />
            <Button size="lg" className="h-12 w-full text-base" aria-busy={paying || undefined}
              disabled={!addressId || rxMissing || paying} onClick={pay}>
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
