import { useCallback, useEffect, useRef } from "react";

// Entre pulsar "Pagar" y crear el pedido se relee el carrito: si en ese lapso el cliente sale del checkout, o el navegador
// restaura la página con "Atrás" (al volver de Mercado Pago queda tal como estaba, con el pago en curso), ese intento ya no
// vale. `begin` devuelve `isCurrent`, que dice si su intento sigue vigente; `onRestore` libera el formulario.
// `isLatest` dice si nadie ha vuelto a pulsar "Pagar" desde entonces, aunque el checkout se haya cerrado y abierto de nuevo.
let latest: symbol | null = null;

export function usePayAttempt(onRestore: () => void) {
  const attempt = useRef<symbol | null>(null);
  const restore = useRef(onRestore);
  useEffect(() => { restore.current = onRestore; });
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      attempt.current = null;
      restore.current();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      attempt.current = null;
    };
  }, []);
  return useCallback(() => {
    const id = Symbol();
    attempt.current = id;
    latest = id;
    return { isCurrent: () => attempt.current === id, isLatest: () => latest === id };
  }, []);
}
