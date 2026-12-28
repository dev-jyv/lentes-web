import type { QueryClient } from "@tanstack/react-query";
import { getCart, getGetCartQueryKey } from "@/lib/api/generated/api";
import type { Cart } from "@/lib/api/generated/model";

// Una conexión que no responde no debe dejar el botón de pago esperando sin aviso.
const TIMEOUT_MS = 15_000;

const contents = (cart: Cart) =>
  JSON.stringify([cart.subtotal_cents, cart.shipping_cents ?? 0, cart.items.map((i) => [
    i.id, i.quantity, i.line_total_cents, i.product.requires_prescription, i.lens_package?.requires_prescription ?? false,
  ]).sort()]);

// El pedido se crea con el carrito que tiene la API, no con el resumen a la vista: antes de pagar se relee para no cobrar
// un total distinto. Se llama a la API directo porque una consulta de React Query se queda en pausa sin conexión.
export async function confirmCart(queryClient: QueryClient, shown: Cart): Promise<"same" | "changed" | "unknown"> {
  // El límite cubre toda la lectura: antes de la petición, el mutator puede estar renovando la sesión sin límite propio.
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const expired = new Promise<null>((resolve) => signal.addEventListener("abort", () => resolve(null)));
  const res = await Promise.race([getCart({ signal }).catch(() => null), expired]);
  if (res?.status !== 200) return "unknown";
  // Si el carrito cambió en esta página mientras se leía, esa versión es más nueva que la respuesta.
  const current = queryClient.getQueryData<Awaited<ReturnType<typeof getCart>>>(getGetCartQueryKey());
  if (current?.status === 200 && contents(current.data) !== contents(shown)) return "changed";
  // Una relectura en curso pudo salir antes: que no pise esta.
  await queryClient.cancelQueries({ queryKey: getGetCartQueryKey() });
  queryClient.setQueryData(getGetCartQueryKey(), res);
  return contents(res.data) === contents(shown) ? "same" : "changed";
}
