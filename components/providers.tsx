"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CatalogProvider } from "@/components/catalog-provider";
import { CartDrawerProvider } from "@/components/tienda/cart-drawer";
import { Toaster } from "@/components/ui/sonner";
import { getGetCartQueryKey, mergeCart } from "@/lib/api/generated/api";
import type { PublicCatalogs } from "@/lib/api/generated/model";
import { clearCartToken, getCartToken } from "@/lib/cart-token";
import { env } from "@/lib/env";
import { clearOrderTokens } from "@/lib/guest-checkout";
import { takePendingToast } from "@/lib/pending-toast";
import { reorderNotices } from "@/lib/reorder-notices";
import { createClient } from "@/lib/supabase/client";

let merging = false;

// Une el carrito anónimo al de la cuenta en cualquier inicio de sesión (correo o Google, SPEC 26).
// Si falla, el token se conserva y se reintenta en el siguiente inicio de sesión.
async function mergeAnonymousCart(client: QueryClient) {
  if (merging || !getCartToken()) return;
  merging = true;
  try {
    if ((await mergeCart()).status === 200) clearCartToken();
    await client.invalidateQueries({ queryKey: getGetCartQueryKey() });
  } catch {
    // Falla de red: el carrito anónimo sigue intacto.
  } finally {
    merging = false;
  }
}

export function Providers({ catalogs, children }: { catalogs: PublicCatalogs | null; children: React.ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } }),
  );
  useEffect(() => {
    if (!env.supabaseUrl) return;
    let current: string | null | undefined;
    const { data } = createClient().auth.onAuthStateChange((event, session) => {
      // Al cerrar sesión o cambiar de cuenta se descartan los datos de la cuenta anterior: la caché (las llaves de
      // /v1/me y /v1/cart no llevan el usuario) y los pedidos que la pestaña abrió con su enlace privado.
      const user = session?.user.id ?? null;
      if (current !== undefined && user !== current) {
        client.clear();
        clearOrderTokens();
      }
      current = user;
      // Diferido: llamar a Supabase dentro del callback puede bloquear su candado de sesión.
      if (event === "SIGNED_IN") setTimeout(() => mergeAnonymousCart(client), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [client]);
  // Los avisos de recompra son de la página donde se dieron: cada cambio de ruta (no de filtro) los descarta.
  const pathname = usePathname();
  useEffect(() => reorderNotices.clear(), [pathname]);
  // Aviso pendiente de una navegación completa (p. ej. el respaldo de la recompra). El efecto de <Toaster>, que es
  // hijo, ya corrió y está suscrito.
  useEffect(() => {
    const message = takePendingToast();
    if (message) toast(message);
  }, []);
  return (
    <QueryClientProvider client={client}>
      <CatalogProvider data={catalogs}>
        <CartDrawerProvider>{children}</CartDrawerProvider>
      </CatalogProvider>
      <Toaster />
    </QueryClientProvider>
  );
}
