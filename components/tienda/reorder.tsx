"use client";

import Link from "next/link";
import { ReorderNotice, useReorder } from "@/components/tienda/reorder-action";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useGetOrder } from "@/lib/api/generated/api";
import { formatMxn } from "@/lib/format";
import { t } from "@/lib/i18n";
import { orderFolio } from "@/lib/order";
import { rich } from "@/lib/rich";

const eyeLabel = { right: t("cart.rightEye"), left: t("cart.leftEye"), both: t("cart.bothEyes") } as const;
const sign = (n?: number | null) => (n == null ? null : n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));

// Página del enlace del correo de recompra: muestra el pedido y, en un clic, lo copia al carrito y lleva al pago.
export function Reorder({ orderId }: { orderId: string }) {
  const { data, isLoading } = useGetOrder(orderId);
  const { run, busy, blocked, error, result } = useReorder(orderId);

  if (isLoading) return <Skeleton className="h-40 w-full" />;
  if (data?.status !== 200) {
    return <p>{rich(t("reorder.notFound"), { link: (c) => <Link href="/lentes" className="underline">{c}</Link> })}</p>;
  }
  const order = data.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">{t("reorder.title")}</h1>
        <p className="text-sm text-muted-foreground">
          {t("reorder.note", { folio: orderFolio(order.number) })}
        </p>
      </div>
      <ul className="divide-y rounded-lg border">
        {(order.items ?? []).map((i, idx) => (
          <li key={idx} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
            <div>
              <p className="font-medium">{i.product_name} <span className="text-muted-foreground">· {i.brand_name}</span></p>
              {i.category === "frame" ? (
                <p>{t("reorder.frames", { count: i.quantity })}{i.lens_package_name ? ` · ${i.lens_package_name}` : ""}{i.lens_treatment ? ` · ${i.lens_treatment.name}` : ""}</p>
              ) : (
                <p>{eyeLabel[i.eye]} · {t("reorder.boxes", { count: i.quantity })}</p>
              )}
              <p className="optic text-xs text-muted-foreground">
                {[i.sphere != null && t("cart.rx.sphere", { value: sign(i.sphere) }),
                  i.cylinder != null && t("cart.rx.cylinder", { value: sign(i.cylinder) }),
                  i.axis != null && t("cart.rx.axis", { value: i.axis }),
                  i.addition && t("cart.rx.addition", { value: i.addition }),
                  i.dominance && t("cart.rx.dominance", { value: i.dominance })].filter(Boolean).join(" · ")}
              </p>
            </div>
            <span className="text-muted-foreground">{t("reorder.previousPrice", { price: formatMxn(i.unit_price_cents) })}</span>
          </li>
        ))}
      </ul>
      <ReorderNotice error={error} result={result} />
      {!result && (
        <Button size="lg" className="h-11" onClick={run} disabled={blocked} aria-busy={busy}>
          {busy ? t("reorder.preparing") : t("reorder.cta")}
        </Button>
      )}
    </div>
  );
}
