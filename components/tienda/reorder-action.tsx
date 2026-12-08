"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { getCart, getGetCartQueryKey, reorderOrder } from "@/lib/api/generated/api";
import type { UnavailableItem } from "@/lib/api/generated/model";
import { t } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/client";

const reasonLabel = { out_of_stock: t("reorder.reason.outOfStock"), discontinued: t("reorder.reason.discontinued"), not_reorderable: t("reorder.reason.notReorderable") } as const;
// Si la navegación cliente no termina (chunk que no carga, red lenta), se hace una navegación completa:
// el botón nunca se reactiva tras una recompra exitosa, así que no hay segundo clic que duplique el carrito.
const NAV_TIMEOUT_MS = 10_000;
// Tope por petición: una red que no responde no deja todos los botones bloqueados.
const REQUEST_TIMEOUT_MS = 15_000;

// Una sola recompra a la vez en toda la página, desde el clic hasta que termina la navegación:
// dos tarjetas no deben llenar el mismo carrito ni competir por la navegación.
let owner: symbol | null = null;
const listeners = new Set<() => void>();
const lock = {
  take: (id: symbol) => { if (owner) return false; owner = id; listeners.forEach((l) => l()); return true; },
  release: (id: symbol) => { if (owner !== id) return; owner = null; listeners.forEach((l) => l()); },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
};

// Verdadero mientras alguna recompra de la página está en curso (p. ej. para bloquear los filtros de la lista).
export function useReorderLocked() {
  return useSyncExternalStore(lock.subscribe, () => owner !== null, () => false);
}

// Estado del carrito antes de la recompra: "unknown" si no se pudo leer.
type CartBefore = "empty" | "items" | "unknown";
type Result = { added: number; unavailable: UnavailableItem[]; cartBefore: CartBefore };
// "unknown": el POST no respondió a tiempo; el servidor pudo haber agregado el pedido, así que no se ofrece reintento.
type Outcome = { kind: "login" } | { kind: "unknown" } | { kind: "error"; message: string } | { kind: "ok"; result: Result };

// Recompra en un clic: copia el pedido al carrito y lleva directo al pago si el carrito estaba vacío
// (entonces solo trae lo del pedido). Si ya tenía algo, o no se pudo leer, lleva a revisarlo con un aviso.
// La idea de "vacío" se toma del carrito antes del clic: tras un resultado parcial el botón se oculta, así que
// un segundo clic no confunde las líneas recién agregadas con artículos previos.
// Si algo del pedido no se pudo agregar, se queda en la página para avisar.
export function useReorder(orderId: string) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const queryClient = useQueryClient();
  const [id] = useState(() => Symbol("reorder"));
  const locked = useReorderLocked();
  const mine = useSyncExternalStore(lock.subscribe, () => owner === id, () => false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    lock.release(id);
  }, [id]);

  function go(href: string) {
    router.push(href);
    timer.current = setTimeout(() => window.location.assign(href), NAV_TIMEOUT_MS);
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
        // Un 5xx no se guarda como dato fresco: el mutator no lanza y el carrito lo pintaría como vacío.
        queryFn: async () => {
          const r = await getCart({ signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
          if (r.status !== 200) throw new Error(`cart ${r.status}`);
          return r;
        },
      })
      .catch(() => { void queryClient.invalidateQueries({ queryKey }); });
  }

  // Resultado incierto: no se lee el carrito ahora (el servidor puede seguir escribiendo); se marca viejo para que
  // /carrito lo pida al montar.
  async function unknown(): Promise<Outcome> {
    const queryKey = getGetCartQueryKey();
    // Una lectura en curso guardaría el carrito anterior como fresco y anularía la invalidación.
    await queryClient.cancelQueries({ queryKey });
    await queryClient.invalidateQueries({ queryKey, refetchType: "none" });
    return { kind: "unknown" };
  }

  const mutation = useMutation({
    // Sin conexión TanStack pausaría la mutación con el candado tomado; así falla al momento y ofrece reintento.
    networkMode: "always",
    mutationFn: async (): Promise<Outcome> => {
      // El carrito se lee antes: lo que traiga ya no es del pedido. Si no se puede leer, se trata como no vacío.
      const before = await getCart({ signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }).catch(() => null);
      const cartBefore: CartBefore = before?.status !== 200 ? "unknown" : before.data.items.length === 0 ? "empty" : "items";
      // Sin conexión el POST no sale: se avisa con reintento sin riesgo de duplicar. Se mira antes de enviarlo:
      // después, un corte a medio camino no dice si el servidor ya copió el pedido.
      if (typeof navigator !== "undefined" && !navigator.onLine) return { kind: "error", message: t("reorder.prepareFailed") };
      let res;
      try {
        res = await reorderOrder(orderId, { method: "POST", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      } catch {
        // Ya se envió (o pudo enviarse): tiempo agotado, conexión cortada o respuesta ilegible.
        // El servidor pudo haber copiado el pedido, así que no se ofrece reintento.
        return unknown();
      }
      // Errores de pasarela: la API pudo haber respondido detrás de ellos.
      if ([502, 503, 504].includes(res.status as number)) return unknown();
      // 401 no está en el contrato de esta operación, pero llega si la sesión venció.
      if ((res.status as number) === 401) return { kind: "login" };
      if (res.status !== 200) {
        const detail = (res.data as { detail?: string } | undefined)?.detail;
        return { kind: "error", message: detail || t("reorder.prepareFailed") };
      }
      await refreshCart();
      return { kind: "ok", result: { ...res.data, cartBefore } };
    },
  });

  function run() {
    if (!lock.take(id)) return;
    setError(null);
    setResult(null);
    // Callbacks de mutate(): no corren si el componente ya se desmontó (el cliente se fue a otra página).
    mutation.mutate(undefined, {
      onSuccess: (out) => {
        if (out.kind === "login") {
          const qs = search.toString();
          const here = qs ? `${pathname}?${qs}` : pathname;
          // La API rechazó el token: se cierra la sesión local para que /login no rebote de vuelta (GUEST_ONLY).
          void createClient().auth.signOut({ scope: "local" }).catch(() => undefined)
            .finally(() => go(`/login?next=${encodeURIComponent(here)}`));
          return;
        }
        if (out.kind === "unknown") {
          toast(t("reorder.slowCheckCart"));
          return go("/carrito");
        }
        if (out.kind === "error") {
          lock.release(id);
          return setError(out.message);
        }
        if (out.result.unavailable.length > 0) {
          lock.release(id);
          return setResult(out.result);
        }
        if (out.result.cartBefore !== "empty") {
          toast(out.result.cartBefore === "items" ? t("reorder.cartHadItems") : t("reorder.reviewBeforePay"));
          return go("/carrito");
        }
        toast(t("reorder.currentPrices"));
        go("/checkout");
      },
      onError: () => {
        lock.release(id);
        setError(t("reorder.prepareFailed"));
      },
    });
  }

  return { run, busy: mine, blocked: locked, error, result };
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
