"use client";

import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { cn } from "cn";

// Si falla una relectura, React Query conserva el carrito anterior: puede faltarle lo que se acaba de agregar.
export function isCartOutdated(q: { isError: boolean; isPaused: boolean; isFetching: boolean; failureCount: number }) {
  return q.isError || q.isPaused || (q.isFetching && q.failureCount > 0);
}

// GET /cart falló (red caída o error de la API): no se sabe qué hay en el carrito, así que nunca se dice que está vacío.
// Con `outdated` hay líneas de una lectura anterior a la vista, que pueden no estar al día.
export function CartLoadError({ onRetry, retrying, outdated = false, className }: {
  onRetry: () => void; retrying: boolean; outdated?: boolean; className?: string;
}) {
  return (
    <div className={cn("space-y-4 text-center", className)}>
      <p role="alert" className="text-destructive">{t(outdated ? "cart.refreshFailed" : "cart.loadFailed")}</p>
      <Button variant="outline" onClick={onRetry} disabled={retrying}>
        {retrying ? t("common.loading") : t("common.retry")}
      </Button>
    </div>
  );
}
