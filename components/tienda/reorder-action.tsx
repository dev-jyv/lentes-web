"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { getCart, getGetCartQueryKey, getGetOrderQueryKey, getOrder, reorderOrder } from "@/lib/api/generated/api";
import type { Order } from "@/lib/api/generated/model";
import { t } from "@/lib/i18n";
import { PENDING_TOAST_KEY } from "@/lib/pending-toast";
import { type CartBefore, NO_NOTICE, type ReorderResult as Result, reorderNotices } from "@/lib/reorder-notices";
import { createClient } from "@/lib/supabase/client";

const reasonLabel = { out_of_stock: t("reorder.reason.outOfStock"), discontinued: t("reorder.reason.discontinued"), not_reorderable: t("reorder.reason.notReorderable") } as const;
// Si la navegación cliente no termina (chunk que no carga, red lenta), se hace una navegación completa.
const NAV_TIMEOUT_MS = 10_000;
// Tope por petición: una red que no responde no deja todos los botones bloqueados.
const REQUEST_TIMEOUT_MS = 15_000;

// Candado compartido por todos los botones de la página: una sola recompra a la vez, desde el clic hasta que
// termina la navegación, para que dos tarjetas no compitan por el carrito ni por la navegación.
// Los avisos por pedido viven en lib/reorder-notices.ts.
let owner: symbol | null = null;
let navTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const lock = {
  take: (id: symbol) => { if (owner) return false; owner = id; notify(); return true; },
  release: (id: symbol) => { if (owner !== id) return; owner = null; notify(); },
};
const setNotice = reorderNotices.set;

// Al volver con Atrás a una página guardada en la caché del navegador (bfcache) tras la navegación completa,
// nada se desmonta: se suelta el candado y se cancela el temporizador, que si no volvería a navegar.
if (typeof window !== "undefined") {
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    if (navTimer) clearTimeout(navTimer);
    navTimer = null;
    owner = null;
    notify();
  });
}

// Verdadero mientras alguna recompra de la página está en curso (p. ej. para bloquear los filtros de la lista).
export function useReorderLocked() {
  return useSyncExternalStore(subscribe, () => owner !== null, () => false);
}

// Líneas del carrito que no son de este pedido: otro producto u ojo, o más cajas de las pedidas. Las líneas que
// dejó una recompra anterior del mismo pedido no cuentan, así que volver atrás y repetir sigue yendo al pago.
// Solo se comparan los renglones que la recompra puede volver a agregar (lentes de contacto sin paquete): un
// armazón igual en el carrito nunca lo puso la recompra, así que es de antes.
// Los renglones que volvieron no disponibles tampoco: la recompra no los tocó, así que una línea igual es de antes.
function otherLines(cart: { sku: string; eye: string; quantity: number }[], order: Order, unavailable: string[]) {
  const reorderable = order.items.filter(
    (o) => o.category === "contact_lens" && o.lens_package_name == null && !unavailable.includes(o.product_name),
  );
  return cart.filter((c) => !reorderable.some((o) => o.sku === c.sku && o.eye === c.eye && c.quantity <= o.quantity));
}

type Outcome = { kind: "login" } | { kind: "error"; message: string } | { kind: "ok"; result: Result };

// Recompra en un clic: copia el pedido al carrito y lleva directo al pago si el carrito no trae nada más que este
// pedido. Si trae otras cosas, o no se pudo leer, lleva a revisarlo con un aviso. Si algo del pedido no se pudo
// agregar, se queda en la página para avisar. Repetir la recompra es seguro: la API solo asegura una cantidad
// mínima por renglón y nunca suma, así que cualquier fallo se puede reintentar.
export function useReorder(orderId: string) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const queryClient = useQueryClient();
  const [id] = useState(() => Symbol("reorder"));
  const locked = useReorderLocked();
  const mine = useSyncExternalStore(subscribe, () => owner === id, () => false);
  const notice = useSyncExternalStore(reorderNotices.subscribe, () => reorderNotices.get(orderId), () => NO_NOTICE);
  useEffect(() => () => {
    if (owner === id && navTimer) { clearTimeout(navTimer); navTimer = null; }
    lock.release(id);
  }, [id]);

  function go(href: string, message?: string) {
    if (message) toast(message);
    router.push(href);
    navTimer = setTimeout(() => {
      // El aviso se guarda para mostrarlo tras la recarga: los toasts viven en memoria.
      if (message) { try { sessionStorage.setItem(PENDING_TOAST_KEY, message); } catch { /* sin almacenamiento */ } }
      window.location.assign(href);
    }, NAV_TIMEOUT_MS);
  }

  // Deja en caché el carrito ya con el pedido, para que /checkout y /carrito no pinten el carrito anterior.
  // Se cancela antes cualquier lectura en curso (p. ej. al volver a la pestaña): fetchQuery la reutilizaría y
  // traería el carrito anterior. Si falla, se invalida sin esperar, para no retener el candado en una red caída.
  async function refreshCart() {
    const queryKey = getGetCartQueryKey();
    await queryClient.cancelQueries({ queryKey });
    await queryClient
      .fetchQuery({
        queryKey,
        staleTime: 0,
        // Como la mutación: TanStack no debe pausar la lectura con el candado tomado si cree que no hay red.
        networkMode: "always",
        // Un 5xx no se guarda como dato fresco: el mutator no lanza y el carrito mostraría su error de carga.
        queryFn: async () => {
          const r = await getCart({ signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
          if (r.status !== 200) throw new Error(`cart ${r.status}`);
          return r;
        },
      })
      .catch(() => { void queryClient.invalidateQueries({ queryKey }); });
  }

  // El pedido suele estar ya en caché (detalle, /recompra); en la lista se pide una vez.
  async function loadOrder() {
    return queryClient
      .fetchQuery({
        queryKey: getGetOrderQueryKey(orderId),
        networkMode: "always",
        queryFn: async () => {
          const r = await getOrder(orderId, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
          if (r.status !== 200) throw new Error(`order ${r.status}`);
          return r;
        },
      })
      .then((r) => r.data, () => null);
  }

  async function postReorder() {
    const res = await reorderOrder(orderId, { method: "POST", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    // 401 no está en el contrato de esta operación, pero llega si el token venció. Se intenta renovar la sesión una
    // vez y repetir (repetir es seguro); solo si sigue rechazado se manda a iniciar sesión.
    if ((res.status as number) !== 401) return res;
    const { error } = await createClient().auth.refreshSession();
    if (error) return res;
    return reorderOrder(orderId, { method: "POST", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  }

  const mutation = useMutation({
    // Sin conexión TanStack pausaría la mutación con el candado tomado; así falla al momento y ofrece reintento.
    networkMode: "always",
    mutationFn: async (): Promise<Outcome> => {
      // El carrito se lee antes: lo que traiga y no sea de este pedido es de antes. Si no se puede leer, "unknown".
      const [before, order] = await Promise.all([
        getCart({ signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }).catch(() => null),
        loadOrder(),
      ]);
      let res;
      try {
        res = await postReorder();
      } catch {
        // Tiempo agotado, conexión cortada o respuesta ilegible: el carrito pudo cambiar, se marca viejo.
        void queryClient.invalidateQueries({ queryKey: getGetCartQueryKey() });
        return { kind: "error", message: t("reorder.noResponse") };
      }
      if ((res.status as number) === 401) return { kind: "login" };
      if (res.status !== 200) {
        void queryClient.invalidateQueries({ queryKey: getGetCartQueryKey() });
        const detail = (res.data as { detail?: string } | undefined)?.detail;
        return { kind: "error", message: detail || t("reorder.prepareFailed") };
      }
      const unavailable = res.data.unavailable.map((u) => u.product_name);
      const cartBefore: CartBefore =
        before?.status !== 200 || !order ? "unknown" : otherLines(before.data.items, order, unavailable).length === 0 ? "empty" : "items";
      await refreshCart();
      return { kind: "ok", result: { ...res.data, cartBefore } };
    },
  });

  function run() {
    if (!lock.take(id)) return;
    setNotice(orderId, NO_NOTICE);
    // Callbacks de mutate(): no corren si el componente ya se desmontó (el cliente se fue a otra página).
    mutation.mutate(undefined, {
      onSuccess: (out) => {
        if (out.kind === "login") {
          const qs = search.toString();
          const here = qs ? `${pathname}?${qs}` : pathname;
          // La sesión no se pudo renovar: se cierra la local para que /login no rebote de vuelta (GUEST_ONLY).
          void createClient().auth.signOut({ scope: "local" }).catch(() => undefined)
            .finally(() => go(`/login?next=${encodeURIComponent(here)}`));
          return;
        }
        if (out.kind === "error") {
          lock.release(id);
          return setNotice(orderId, { error: out.message, result: null });
        }
        if (out.result.unavailable.length > 0) {
          lock.release(id);
          return setNotice(orderId, { error: null, result: out.result });
        }
        if (out.result.cartBefore !== "empty") {
          return go("/carrito", out.result.cartBefore === "items" ? t("reorder.cartHadItems") : t("reorder.reviewBeforePay"));
        }
        go("/checkout", t("reorder.currentPrices"));
      },
      onError: () => {
        lock.release(id);
        setNotice(orderId, { error: t("reorder.prepareFailed"), result: null });
      },
    });
  }

  return { run, busy: mine, blocked: locked, error: notice.error, result: notice.result };
}

// Aviso de lo que no se pudo agregar. Pagar lo disponible solo si el carrito trae únicamente lo del pedido.
export function ReorderNotice({ error, result }: Pick<ReturnType<typeof useReorder>, "error" | "result">) {
  if (error) return <p role="alert" className="w-full text-sm text-destructive">{error}</p>;
  if (!result) return null;
  const canPay = result.added > 0 && result.cartBefore === "empty";
  return (
    <div role="alert" className="w-full space-y-2 rounded-lg border border-destructive p-4 text-sm">
      <p className="font-medium">{t("reorder.someUnavailable")}</p>
      <ul className="list-disc pl-5">
        {result.unavailable.map((u, i) => <li key={i}>{u.product_name}: {reasonLabel[u.reason]}</li>)}
      </ul>
      {!canPay && result.added > 0 && <p>{result.cartBefore === "items" ? t("reorder.cartHadItems") : t("reorder.reviewBeforePay")}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        {canPay && <Link href="/checkout" className={buttonVariants({ size: "lg", className: "h-11 px-4" })}>{t("reorder.payAvailable")}</Link>}
        <Link href="/carrito" className={buttonVariants({ variant: canPay ? "outline" : "default", size: "lg", className: "h-11 px-4" })}>{t("reorder.reviewCart")}</Link>
      </div>
    </div>
  );
}

// Botón «Volver a pedir» de la lista y del detalle del pedido.
export function ReorderButton({ orderId, className, variant = "outline" }: { orderId: string; className?: string; variant?: "outline" | "default" }) {
  const { run, busy, blocked, error, result } = useReorder(orderId);
  return (
    <>
      {/* Con resultado parcial el aviso reemplaza al botón (como en /recompra): un reintento no aporta nada. */}
      {!result && (
        <Button type="button" variant={variant} size="lg" className={className} onClick={run} disabled={blocked} aria-busy={busy}>
          {busy ? t("reorder.preparing") : t("orders.reorder")}
        </Button>
      )}
      <ReorderNotice error={error} result={result} />
    </>
  );
}
