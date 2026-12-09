"use client";

import { cn } from "cn";
import { ArrowLeft, Check, Copy, Info, MapPin, Truck } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { OrderStatusBadge } from "@/components/cuenta/order-status-badge";
import { ReorderButton } from "@/components/tienda/reorder-action";
import { useGetOrder } from "@/lib/api/generated/api";
import type { Order, OrderItem, OrderPrescription, OrderPrescriptionEye } from "@/lib/api/generated/model";
import { formatMxn, productHref } from "@/lib/format";
import { canReorder, orderFolio, orderProgress } from "@/lib/order";
import { rxStatusLabel } from "@/lib/prescription";
import { t } from "@/lib/i18n";

const dateFmt = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Mexico_City" });
// Las fechas de la receta son de calendario (AAAA-MM-DD): se formatean en UTC para que no cambien de día.
const dayFmt = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const sign = (n?: number | null) => (n == null ? null : n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));
const steps = ["paid", "preparing", "shipped", "delivered"] as const;
const canCopy = () => typeof navigator !== "undefined" && !!navigator.clipboard;

function optics(i: OrderItem) {
  return [
    i.sphere != null && t("cart.rx.sphere", { value: sign(i.sphere) }),
    i.cylinder != null && t("cart.rx.cylinder", { value: sign(i.cylinder) }),
    i.axis != null && t("cart.rx.axis", { value: i.axis }),
    i.addition && t("cart.rx.addition", { value: i.addition }),
    i.dominance && t("cart.rx.dominance", { value: i.dominance }),
    i.base_curve != null && t("cart.rx.baseCurve", { value: i.base_curve }),
    i.diameter != null && t("cart.rx.diameter", { value: i.diameter }),
  ].filter(Boolean).join(" · ");
}

function Progress({ order }: { order: Order }) {
  const reached = orderProgress(order.status);
  if (reached === null) {
    return (
      <p className="flex items-start gap-2 rounded-2xl bg-secondary p-4 text-sm">
        <Info className="mt-0.5 size-4 shrink-0 text-blue" aria-hidden="true" />{t(`orders.notice.${order.status as "pending_payment" | "cancelled" | "refunded" | "expired"}`)}
      </p>
    );
  }
  return (
    <ol aria-label={t("orders.progressLabel")} className="flex flex-col gap-4 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center sm:gap-2">
      {steps.map((s, i) => {
        const done = i <= reached;
        return (
          <li key={s} aria-current={i === reached ? "step" : undefined} className="flex flex-1 items-center gap-3 sm:last:flex-none">
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold", done ? "bg-blue text-white" : "border border-border text-muted-foreground")}>
              {done ? <Check className="size-4" aria-hidden="true" /> : i + 1}
            </span>
            <span className={cn("text-sm", done ? "font-medium" : "text-muted-foreground")}>
              {t(`orders.progress.${s}`)}<span className="sr-only"> ({done ? t("orders.stepDone") : t("orders.stepPending")})</span>
            </span>
            {i < steps.length - 1 && <span aria-hidden="true" className={cn("hidden h-px flex-1 sm:block", i < reached ? "bg-blue" : "bg-border")} />}
          </li>
        );
      })}
    </ol>
  );
}

function ItemRow({ i }: { i: OrderItem }) {
  const isFrame = i.category === "frame";
  return (
    <li className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-4 text-sm">
      <div className="min-w-0 space-y-0.5">
        <Link href={productHref({ category: i.category, slug: i.product_slug })} className="font-medium hover:underline">{i.product_name}</Link>
        <p className="text-muted-foreground">{i.brand_name}{!isFrame && <> · {t(`orders.eye.${i.eye}`)}</>}{i.color && <> · {i.color}</>}</p>
        {isFrame ? (
          <>
            {i.lens_package_name && <p>{t("orders.lensPackage", { name: i.lens_package_name })}</p>}
            {i.lens_treatment && <p>{t("orders.treatment", { name: i.lens_treatment.name, price: formatMxn(i.treatment_price_cents ?? 0) })}</p>}
          </>
        ) : (
          <p className="optic text-xs">{optics(i)}</p>
        )}
      </div>
      <div className="text-right">
        <p className="font-medium">{formatMxn(i.unit_price_cents * i.quantity)}</p>
        <p className="text-xs text-muted-foreground">{t("orders.unitPrice", { count: i.quantity, price: formatMxn(i.unit_price_cents) })}</p>
      </div>
    </li>
  );
}

// Columnas de la tabla OD/OI de la receta (SPEC 28): solo se muestran las que traen algún valor.
const rxColumns = [
  { key: "sphere", label: () => t("orders.rx.sphere"), fmt: (e: OrderPrescriptionEye) => sign(e.sphere) },
  { key: "cylinder", label: () => t("orders.rx.cylinder"), fmt: (e: OrderPrescriptionEye) => sign(e.cylinder) },
  { key: "axis", label: () => t("orders.rx.axis"), fmt: (e: OrderPrescriptionEye) => (e.axis == null ? null : t("orders.rx.axisValue", { value: e.axis })) },
  { key: "addition", label: () => t("orders.rx.addition"), fmt: (e: OrderPrescriptionEye) => e.addition || null },
] as const;

// Una receta del pedido: estado de revisión y valores actuales, nunca el archivo (SPEC 28).
function RxBlock({ rx, n }: { rx: OrderPrescription; n: number }) {
  const eyes = [
    { key: "od", eye: rx.od, short: t("orders.rx.od"), full: t("orders.rx.odFull") },
    { key: "os", eye: rx.os, short: t("orders.rx.os"), full: t("orders.rx.osFull") },
  ] as const;
  const columns = rxColumns.filter((c) => eyes.some((e) => c.fmt(e.eye) != null));
  const rejected = rx.status === "rejected";
  const details = [
    rx.pd_mm != null && { key: "pd", label: t("orders.rx.pd"), value: <span className="optic">{t("orders.rx.pdValue", { value: rx.pd_mm })}</span> },
    rx.doctor_name && { key: "doctor", label: t("orders.rx.doctor"), value: rx.doctor_name },
    rx.issued_at && { key: "issued", label: t("orders.rx.issuedAt"), value: dayFmt.format(new Date(rx.issued_at)) },
    rx.expires_at && { key: "expires", label: t("orders.rx.expiresAt"), value: dayFmt.format(new Date(rx.expires_at)) },
  ].filter((d) => !!d);

  return (
    <section aria-labelledby={`order-rx-${n}`} className="space-y-3 rounded-2xl border bg-card p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`order-rx-${n}`} className="text-lg">
          {t("orders.rx.title")} <span className="font-normal text-muted-foreground">· {rx.kind === "glasses" ? t("common.frames") : t("common.contactLenses")}</span>
        </h2>
        <Badge variant={rejected ? "destructive" : rx.status === "approved" ? "secondary" : "outline"}>{rxStatusLabel[rx.status]}</Badge>
      </div>
      {rejected && rx.reject_reason && <p className="text-destructive">{t("orders.rx.rejectReason", { reason: rx.reject_reason })}</p>}
      {columns.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <caption className="sr-only">{t("orders.rx.tableLabel")}</caption>
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="py-1.5 pr-4 font-medium">{t("orders.rx.eye")}</th>
                {columns.map((c) => <th key={c.key} scope="col" className="py-1.5 pr-4 font-medium">{c.label()}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y border-t">
              {eyes.map((e) => (
                <tr key={e.key}>
                  <th scope="row" className="py-2 pr-4 font-medium"><abbr title={e.full} className="no-underline">{e.short}</abbr></th>
                  {columns.map((c) => <td key={c.key} className="optic py-2 pr-4">{c.fmt(e.eye) ?? "—"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        rx.has_file && <p className="text-muted-foreground">{t("orders.rx.photoOnly")}</p>
      )}
      {details.length > 0 && (
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {details.map((d) => (
            <div key={d.key} className="flex justify-between gap-3 sm:justify-start">
              <dt className="text-muted-foreground">{d.label}</dt><dd>{d.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function OrderDetail({ id }: { id: string }) {
  const query = useGetOrder(id);
  const back = (
    <Link href="/cuenta/pedidos" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue underline-offset-4 hover:underline">
      <ArrowLeft className="size-4" aria-hidden="true" />{t("orders.back")}
    </Link>
  );

  if (query.isLoading) {
    return <div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-20 w-full rounded-2xl" /><Skeleton className="h-64 w-full rounded-2xl" /></div>;
  }
  const status = query.data?.status;
  if (query.isError || (status !== 200 && status !== 404 && status !== 400)) {
    return (
      <div className="space-y-4">{back}
        <p className="text-sm text-destructive">{t("orders.loadFailed")}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>{t("common.retry")}</Button>
      </div>
    );
  }
  if (query.data?.status !== 200) {
    return (
      <div className="space-y-4">{back}
        <div className="rounded-2xl border border-dashed p-8 text-center">
          <p className="font-display text-xl">{t("orders.notFound")}</p>
        </div>
      </div>
    );
  }

  return <OrderView order={query.data.data} back={back} />;
}

// Vista del pedido. `guest` (SPEC 25): pedido de invitado, sin recompra (es de la cuenta).
export function OrderView({ order, back, guest = false, aside }: { order: Order; back?: React.ReactNode; guest?: boolean; aside?: React.ReactNode }) {
  const clipboard = useSyncExternalStore(() => () => {}, canCopy, () => false);
  const lenses = order.items.filter((i) => i.category !== "frame");
  const frames = order.items.filter((i) => i.category === "frame");
  const paid = order.paid_at != null || orderProgress(order.status) !== null;

  return (
    <div className="space-y-6">
      {back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl lg:text-3xl">{t("orders.detailTitle", { folio: orderFolio(order.number) })}</h1>
          <p className="text-sm text-muted-foreground">{t("orders.placedOn", { date: dateFmt.format(new Date(order.created_at)) })}</p>
        </div>
        <OrderStatusBadge status={order.status} className="text-sm" />
      </div>

      <Progress order={order} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <section aria-labelledby="order-items" className="rounded-2xl border bg-card px-5 pt-5">
            <h2 id="order-items" className="text-lg">{t("orders.items")}</h2>
            {lenses.length > 0 && (
              <>
                {frames.length > 0 && <h3 className="mt-4 text-sm font-semibold text-muted-foreground">{t("orders.lensesGroup")}</h3>}
                <ul className="divide-y">{lenses.map((i, n) => <ItemRow key={`l${n}`} i={i} />)}</ul>
              </>
            )}
            {frames.length > 0 && (
              <>
                {lenses.length > 0 && <h3 className="mt-4 text-sm font-semibold text-muted-foreground">{t("orders.framesGroup")}</h3>}
                <ul className="divide-y">{frames.map((i, n) => <ItemRow key={`f${n}`} i={i} />)}</ul>
              </>
            )}
          </section>
          {/* Recetas del pedido (SPEC 28). La API vieja no manda el campo: se trata como lista vacía. */}
          {(order.prescriptions ?? []).map((rx, n) => <RxBlock key={rx.kind} rx={rx} n={n} />)}
        </div>

        <div className="space-y-4">
          <section aria-labelledby="order-breakdown" className="rounded-2xl border bg-card p-5">
            <h2 id="order-breakdown" className="mb-3 text-lg">{t("orders.breakdown.title")}</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt>{t("orders.breakdown.subtotal")}</dt><dd>{formatMxn(order.subtotal_cents)}</dd></div>
              {(order.shipping_cents > 0 || paid) && (
                <div className="flex justify-between"><dt>{t("orders.breakdown.shipping")}</dt><dd>{order.shipping_cents > 0 ? formatMxn(order.shipping_cents) : t("orders.breakdown.free")}</dd></div>
              )}
              {order.discount_cents > 0 && (
                <div className="flex justify-between text-good"><dt>{t("orders.breakdown.discount")}</dt><dd>−{formatMxn(order.discount_cents)}</dd></div>
              )}
              <div className="flex items-baseline justify-between border-t pt-3"><dt className="font-medium">{t("orders.breakdown.total")}</dt><dd className="font-display text-2xl">{formatMxn(order.total_cents)}</dd></div>
            </dl>
          </section>

          {order.tracking_number && (
            <section aria-labelledby="order-tracking" className="rounded-2xl border bg-card p-5">
              <h2 id="order-tracking" className="mb-2 flex items-center gap-2 text-lg"><Truck className="size-5 text-blue" aria-hidden="true" />{t("orders.trackingTitle")}</h2>
              {order.tracking_carrier && <p className="text-sm text-muted-foreground">{order.tracking_carrier}</p>}
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <span className="optic min-w-0 break-all">{order.tracking_number}</span>
                {clipboard && (
                  <Button variant="outline" size="sm" onClick={async () => {
                    await navigator.clipboard.writeText(order.tracking_number!);
                    toast.success(t("orders.copied"));
                  }}>
                    <Copy aria-hidden="true" />{t("orders.copyTracking")}
                  </Button>
                )}
              </div>
            </section>
          )}

          {order.shipping_address && (
            <section aria-labelledby="order-address" className="rounded-2xl border bg-card p-5 text-sm">
              <h2 id="order-address" className="mb-2 flex items-center gap-2 text-lg"><MapPin className="size-5 text-blue" aria-hidden="true" />{t("orders.shipTo")}</h2>
              <p className="font-medium">{order.shipping_address.recipient}</p>
              <p>
                {order.shipping_address.street} {order.shipping_address.ext_number}
                {order.shipping_address.int_number ? t("checkout.address.interior", { number: order.shipping_address.int_number }) : ""}, {order.shipping_address.neighborhood}
              </p>
              <p>{order.shipping_address.city}, {order.shipping_address.state} {order.shipping_address.postal_code}</p>
              {order.shipping_address.references && <p className="mt-1 text-muted-foreground">{order.shipping_address.references}</p>}
            </section>
          )}
          {aside}
          {!guest && canReorder(order.status) && order.items.some((i) => i.category !== "frame") && (
            <div className="flex flex-col gap-3"><ReorderButton orderId={order.id} variant="default" className="h-11 w-full" /></div>
          )}
        </div>
      </div>
    </div>
  );
}
