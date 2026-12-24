"use client";

import { useCallback, useRef, useState } from "react";
import { env } from "@/lib/env";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.turnstile) return resolve();
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
    const s = existing ?? Object.assign(document.createElement("script"), { src: SCRIPT, async: true });
    s.addEventListener("load", () => resolve());
    s.addEventListener("error", () => {
      s.remove(); // el siguiente intento lo carga de nuevo
      reject(new Error("turnstile"));
    });
    if (!existing) document.head.appendChild(s);
  });
}

// Reto invisible. El contenedor reserva los 72 px que mide el widget flexible para que el botón de envío no se mueva
// al cargarlo (HAL-05). El token se valida en Go (o en Supabase, para login/registro).
// Sin site key (desarrollo) no se renderiza y `required` es false.
export function useTurnstile() {
  const [token, setToken] = useState<string | undefined>();
  const widgetId = useRef<string | undefined>(undefined);
  const required = !!env.turnstileSiteKey;

  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!required) return;
    // El contenedor se desmontó (p. ej. al cerrar el paso de Pago): su widget y su token ya no sirven, y al volver se crea
    // otro en el contenedor nuevo.
    if (!el) {
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = undefined;
      setToken(undefined);
      return;
    }
    loadScript().then(() => {
      if (!window.turnstile || widgetId.current || !el.isConnected) return;
      widgetId.current = window.turnstile.render(el, {
        sitekey: env.turnstileSiteKey,
        size: "flexible",
        callback: (t: string) => setToken(t),
        "expired-callback": () => setToken(undefined),
        "error-callback": () => setToken(undefined),
      });
    }).catch(() => setToken(undefined));
  }, [required]);

  // Los tokens son de un solo uso: reiniciar tras cada intento.
  const reset = useCallback(() => {
    setToken(undefined);
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
  }, []);

  return { token, required, reset, widget: required ? <div ref={ref} className="min-h-[72px]" /> : null };
}
