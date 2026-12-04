import type { Metadata } from "next";
import { OrderLookup } from "@/components/tienda/order-lookup";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("orderLookup.metaTitle"), robots: { index: false } };

// Consulta de pedidos sin sesión (SPEC 27). El folio y el contacto son datos personales: fuera de las grabaciones.
export default function OrderLookupPage() {
  return (
    <div className="ph-no-capture container-page py-8 lg:py-12">
      <div className="mx-auto max-w-md space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-3xl">{t("orderLookup.title")}</h1>
          <p className="text-muted-foreground">{t("orderLookup.intro")}</p>
        </div>
        <OrderLookup />
      </div>
    </div>
  );
}
