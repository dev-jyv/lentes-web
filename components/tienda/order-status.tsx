"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { replaceEqualDeep } from "@tanstack/react-query";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useGetOrder, type getOrderResponse } from "@/lib/api/generated/api";
import { useCatalog } from "@/components/catalog-provider";
import { formatMxn } from "@/lib/format";
import { t } from "@/lib/i18n";
import { isFirstLoad } from "@/lib/keep-last-ok";
import { orderFolio } from "@/lib/order";

const FINAL = ["paid", "preparing", "shipped", "delivered", "cancelled", "refunded"];
// Un pedido vencido todavía puede pasar a pagado si el webhook de Mercado Pago llega tarde: se sigue consultando, más
// despacio, hasta 30 minutos después de vencer. El pedido vence 15 minutos después de crearse (ReservationTTL en
// lentes-api), así que la ventana se cuenta desde created_at y un enlace a un pedido vencido hace días deja de consultar
// pronto. Como created_at es hora del servidor y Date.now() la del dispositivo, se consulta además al menos
// EXPIRED_POLL_MIN_MS desde que esta página lo vio vencido: un reloj adelantado no corta la espera de un webhook reciente.
const EXPIRED_POLL_MS = 10_000;
const EXPIRED_POLL_UNTIL_MS = (15 + 30) * 60_000;
const EXPIRED_POLL_MIN_MS = 5 * 60_000;
// Sin ninguna respuesta buena todavía, se reintenta cada vez más despacio pero sin rendirse: la API puede tardar minutos en
// volver (un despliegue) y el pedido pudo cobrarse mientras tanto.
const errorPollMs = (elapsed: number) => (elapsed < 30_000 ? 3000 : elapsed < 2 * 60_000 ? 10_000 : 30_000);

// Id mal formado, pedido ajeno o inexistente: no cambia esperando. El contrato solo declara 200 y 404, pero el mutator
// devuelve cualquier status sin lanzar.
const isGone = (status: number | undefined) => status === 400 || status === 403 || status === 404 || status === 422;

// El estado real lo fija el webhook de Mercado Pago en el backend; aquí solo se consulta.
export function OrderStatus({ orderId }: { orderId: string }) {
  const catalog = useCatalog();
  // Primera vez que esta página vio vencido el pedido (por id: si cambia el pedido de la URL, la cuenta empieza de nuevo).
  const expiredSeen = useRef<{ id: string; at: number } | null>(null);
  const errorSince = useRef<{ id: string; at: number } | null>(null);
  const orderQuery = useGetOrder(orderId, {
    query: {
      refetchInterval: (q) => {
        const d = q.state.data;
        if (isGone(d?.status)) return false;
        // Un 401 durante la renovación de sesión, un 408, un 429, un 5xx o un fallo de red pueden pasar: se reintenta con
        // espera creciente. Tras una respuesta buena estos errores ni llegan aquí (ver structuralSharing).
        if (d?.status !== 200) {
          if (errorSince.current?.id !== orderId) errorSince.current = { id: orderId, at: Date.now() };
          return errorPollMs(Date.now() - errorSince.current.at);
        }
        errorSince.current = null;
        if (d.data.status === "expired") {
          if (expiredSeen.current?.id !== orderId) expiredSeen.current = { id: orderId, at: Date.now() };
          const seen = expiredSeen.current.at;
          // created_at es hora del servidor: el plazo nunca pasa de 45 min ni baja de 5 min desde que se vio vencido, así
          // que un reloj del dispositivo atrasado o adelantado no lo alarga ni lo corta.
          const fromServer = (Date.parse(d.data.created_at) || 0) + EXPIRED_POLL_UNTIL_MS;
          const until = Math.max(Math.min(fromServer, seen + EXPIRED_POLL_UNTIL_MS), seen + EXPIRED_POLL_MIN_MS);
          return Date.now() < until ? EXPIRED_POLL_MS : false;
        }
        return FINAL.includes(d.data.status) ? false : 3000;
      },
      // Un error pasajero (401, 429, 5xx) después de una respuesta buena no reemplaza el pedido en pantalla por «No
      // encontramos este pedido»: se conserva la última respuesta buena. Un 403 o 404 sí la reemplaza.
      structuralSharing: (prev: unknown, next: unknown) => {
        const p = prev as getOrderResponse | undefined;
        const n = next as getOrderResponse;
        if (p?.status === 200 && n.status !== 200 && !isGone(n.status)) return prev;
        return replaceEqualDeep(prev, next);
      },
    },
  });

  const { data } = orderQuery;
  // Con la red caída, el aviso de no volver a pagar se queda a la vista durante los reintentos.
  if (isFirstLoad(orderQuery)) return <p className="text-muted-foreground">{t("orderStatus.checking")}</p>;
  if (isGone(data?.status)) return <h1 className="text-2xl font-semibold">{t("orderStatus.notFound")}</h1>;
  // Error pasajero sin ninguna respuesta buena: el pedido existe y pudo cobrarse, así que no se dice que no existe y se pide
  // no volver a pagar mientras se sigue consultando.
  if (data?.status !== 200) {
    return (
      <div role="status" className="space-y-2">
        <h1 className="text-2xl font-semibold">{t("orderStatus.unavailable")}</h1>
        <p className="text-sm text-muted-foreground">{t("orderStatus.noRepayNote")}</p>
      </div>
    );
  }
  const o = data.data;
  const paid = ["paid", "preparing", "shipped", "delivered"].includes(o.status);
  const expired = o.status === "expired";
  const failed = ["cancelled", "refunded"].includes(o.status);
  const orderHref = `/cuenta/pedidos/${encodeURIComponent(o.id)}`;

  return (
    <div className="space-y-4">
      {paid && (
        // Confirmación: la gota cae y el check aparece con un pequeño rebote.
        <div className="relative grid size-16 place-items-center" aria-hidden="true">
          <span className="absolute top-0 size-3 animate-drop rounded-[50%_50%_50%_0] bg-primary" />
          <span className="grid size-14 animate-pop place-items-center rounded-full bg-good text-background">
            <Check className="size-8" />
          </span>
        </div>
      )}
      {/* La consulta puede cambiar el estado sin que el cliente haga nada (un pago tardío convierte el vencido en pagado):
          role="status" lo anuncia a lectores de pantalla, con sus avisos. Va en un contenedor para no quitarle al h1 su rol
          de encabezado. */}
      <div role="status" className="space-y-2">
        <h1 className="text-2xl font-semibold">
          {/* Un pedido vencido puede recibir un pago tardío, y uno cancelado o reembolsado sí se cobró: a ninguno se le dice
              que su pago no se completó ni se le promete que un pago tardío se reflejará. */}
          {paid ? t("orderStatus.thanks")
            : expired ? t("orderStatus.expired")
            : o.status === "refunded" ? t("orderStatus.refunded")
            : failed ? t("orderStatus.cancelled")
            : t("orderStatus.confirming")}
        </h1>
        {!paid && !failed && !expired && <p className="text-sm text-muted-foreground">{t("orderStatus.delayNote")}</p>}
        {/* Un pedido pendiente o vencido pudo cobrarse y reflejarse tarde, o quedarse vencido si ya no había existencia:
            se pide no pagar otra vez sin prometer que el pago aparecerá aquí. */}
        {!paid && !failed && <p className="text-sm text-muted-foreground">{t("orderStatus.noRepayNote")}</p>}
      </div>
      <p>{t("orderStatus.order")} <strong className="optic">{orderFolio(o.number)}</strong> · {formatMxn(o.total_cents)}</p>
      {o.items.some((i) => i.category === "frame") && (
        <ul className="space-y-1 text-sm">
          {o.items.filter((i) => i.category === "frame").map((i) => (
            <li key={i.sku + (i.lens_package_name ?? "") + (i.lens_treatment?.slug ?? "")}>
              {t("format.quantity", { count: i.quantity })}{i.product_name}
              {i.color && ` · ${catalog.label("frame_color", i.color)}`}
              {/* Necesidad, tratamiento con su precio congelado y precio unitario pagado. */}
              <span className="block text-xs text-muted-foreground">
                {[
                  i.lens_package_name,
                  i.lens_treatment && t("orderStatus.treatmentPrice", {
                    name: i.lens_treatment.name, price: formatMxn(i.treatment_price_cents ?? 0),
                  }),
                  t("orderStatus.unitPrice", { quantity: i.quantity, price: formatMxn(i.unit_price_cents) }),
                ].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
      {/* Vencido: la acción principal es el detalle del pedido (pudo cobrarse tarde; Mis pedidos no lista los vencidos) y el
          carrito queda como enlace para quien no pagó y quiere reintentar. Pendiente: al revés, porque casi siempre es un pago
          rechazado que se reintenta. Cancelado y reembolsado sí se cobraron: solo el detalle. */}
      <div className="flex flex-wrap items-center gap-4">
        <Button
          render={<Link href={paid ? "/lentes" : expired || failed ? orderHref : "/carrito"} />}
          nativeButton={false}
        >
          {paid ? t("orderStatus.keepShopping") : expired || failed ? t("orderStatus.viewOrder") : t("orderStatus.backToCart")}
        </Button>
        {!paid && !failed && (
          <Link href={expired ? "/carrito" : orderHref} className="text-sm font-medium text-blue underline-offset-4 hover:underline">
            {expired ? t("orderStatus.backToCart") : t("orderStatus.viewOrder")}
          </Link>
        )}
      </div>
    </div>
  );
}
