"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useGetOrder } from "@/lib/api/generated/api";
import { useCatalog } from "@/components/catalog-provider";
import { formatMxn } from "@/lib/format";
import { t } from "@/lib/i18n";
import { orderFolio } from "@/lib/order";

const FINAL = ["paid", "preparing", "shipped", "delivered", "cancelled", "refunded"];
// Un pedido vencido todavía puede pasar a pagado si el webhook de Mercado Pago llega tarde: se sigue consultando,
// más despacio y solo un rato.
const EXPIRED_POLL_MS = 10_000;
const EXPIRED_POLL_FOR_MS = 30 * 60_000;

// El estado real lo fija el webhook de Mercado Pago en el backend; aquí solo se consulta.
export function OrderStatus({ orderId }: { orderId: string }) {
  const catalog = useCatalog();
  // Momento en que se vio el pedido vencido por primera vez: la ventana de consulta corre desde ahí.
  const expiredSince = useRef<number | null>(null);
  const { data, isLoading } = useGetOrder(orderId, {
    query: {
      refetchInterval: (q) => {
        const d = q.state.data;
        if (d?.status !== 200) return 3000;
        if (d.data.status === "expired") {
          expiredSince.current ??= Date.now();
          return Date.now() - expiredSince.current < EXPIRED_POLL_FOR_MS ? EXPIRED_POLL_MS : false;
        }
        return FINAL.includes(d.data.status) ? false : 3000;
      },
    },
  });

  if (isLoading) return <p className="text-muted-foreground">{t("orderStatus.checking")}</p>;
  if (data?.status !== 200) return <h1 className="text-2xl font-semibold">{t("orderStatus.notFound")}</h1>;
  const o = data.data;
  const paid = ["paid", "preparing", "shipped", "delivered"].includes(o.status);
  const expired = o.status === "expired";
  const failed = ["cancelled", "refunded"].includes(o.status);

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
      <h1 className="text-2xl font-semibold">
        {/* Un pedido vencido puede recibir un pago tardío, y uno cancelado o reembolsado sí se cobró: a ninguno se le dice
            que su pago no se completó ni se le promete que un pago tardío se reflejará. */}
        {paid ? t("orderStatus.thanks")
          : expired ? t("orderStatus.expired")
          : o.status === "refunded" ? t("orderStatus.refunded")
          : failed ? t("orderStatus.cancelled")
          : t("orderStatus.confirming")}
      </h1>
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
      {!paid && !failed && !expired && (
        <p className="text-sm text-muted-foreground">
          {t("orderStatus.delayNote")}
        </p>
      )}
      <Button render={<Link href={paid ? "/lentes" : "/carrito"} />} nativeButton={false}>
        {paid ? t("orderStatus.keepShopping") : t("orderStatus.backToCart")}
      </Button>
    </div>
  );
}
