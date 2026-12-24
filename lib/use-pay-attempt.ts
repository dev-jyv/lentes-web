import { useCallback, useEffect, useRef } from "react";

// Entre pulsar "Pagar" y crear el pedido se relee el carrito: si en ese lapso el cliente sale del checkout, o el navegador
// restaura la página con "Atrás" (al volver de Mercado Pago queda tal como estaba, con el pago en curso), ese intento ya no
// vale. `begin` devuelve una función que dice si su intento sigue vigente; `onRestore` libera el formulario.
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
    return () => attempt.current === id;
  }, []);
}
