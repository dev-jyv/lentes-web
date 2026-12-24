import { getCartToken, setCartToken } from "@/lib/cart-token";
import { env } from "@/lib/env";

// Solo navegador. En servidor las llamadas autenticadas pasan el header
// Authorization explícito (el mutator no puede importar next/headers porque
// los hooks generados también se usan desde componentes cliente).
async function getBrowserToken(): Promise<string | undefined> {
  if (typeof window === "undefined" || !env.supabaseUrl) return undefined;
  const { createClient } = await import("@/lib/supabase/client");
  return (await createClient().auth.getSession()).data.session?.access_token;
}

// Las rutas generadas son /v1/...; NEXT_PUBLIC_API_URL ya incluye /v1 (como en el SPEC).
const toUrl = (path: string) => `${env.apiUrl}${path.replace(/^\/v1/, "")}`;

// Orval interpola los parámetros de ruta sin codificar, y algunos ids vienen de la URL de la página (external_reference,
// /pedido/[id], /recompra/[orderId]). Un segmento "." o ".." (también %2e, o separado con "\", que el navegador toma como
// "/") haría que el navegador normalice la ruta y la petición, con la sesión del cliente, llegue a otro endpoint; un "#"
// cortaría la ruta. El parser de URL además borra tabs y saltos de línea en cualquier parte (".\t." queda en "..") y
// recorta espacios y controles al final (".. " también): se rechazan unos y se recortan los otros antes de revisar. Esas
// peticiones no salen: se responden aquí como un 400, igual que la API respondería a un id inválido.
const DOT_SEGMENT = /^(?:\.|%2e){1,2}$/i;
const isUnsafePath = (raw: string) => {
  const url = raw.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "");
  if (/[\t\n\r]/.test(url)) return true;
  // El query de orval sale de URLSearchParams, que codifica "/", "\" y "?": un "?" con query vacío o seguido de ellos
  // viene de un id y cortaría la ruta (".../<id>?/reorder" iría a ".../<id>").
  const q = url.indexOf("?");
  if (q >= 0 && (q === url.length - 1 || /[/\\?]/.test(url.slice(q + 1)))) return true;
  const path = q >= 0 ? url.slice(0, q) : url;
  return path.includes("#") || path.split(/[/\\]/).some((s) => DOT_SEGMENT.test(s));
};

// Mutator de orval: devuelve { data, status, headers } sin lanzar en 4xx/5xx
// (los errores llegan como application/problem+json en `data`).
export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  if (isUnsafePath(url)) {
    const data = { title: "Bad Request", status: 400, detail: "Solicitud no válida." };
    return { data, status: 400, headers: new Headers({ "Content-Type": "application/problem+json" }) } as T;
  }
  const headers = new Headers(init?.headers);
  const token = headers.has("Authorization") ? undefined : await getBrowserToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const cartToken = getCartToken();
  if (cartToken) headers.set("X-Cart-Token", cartToken);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(toUrl(url), { ...init, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  // La API devuelve el token del carrito anónimo en el cuerpo (`cart_token`) solo al crearlo.
  if (typeof window !== "undefined" && typeof data?.cart_token === "string") {
    setCartToken(data.cart_token);
  }
  return { data, status: res.status, headers: res.headers } as T;
}
