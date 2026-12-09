import type { UnavailableItem } from "@/lib/api/generated/model";

// Avisos de recompra por pedido (resultado parcial o error), fuera de los componentes: sobreviven a que la tarjeta
// se desmonte al cambiar de filtro. Providers los descarta en cada cambio de ruta, para que al volver a una página
// no reaparezca un aviso viejo sobre un carrito que pudo cambiar.
export type CartBefore = "empty" | "items" | "unknown";
export type ReorderResult = { added: number; unavailable: UnavailableItem[]; cartBefore: CartBefore };
export type ReorderNoticeState = { error: string | null; result: ReorderResult | null };
export const NO_NOTICE: ReorderNoticeState = { error: null, result: null };

const notices = new Map<string, ReorderNoticeState>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export const reorderNotices = {
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
  get: (orderId: string) => notices.get(orderId) ?? NO_NOTICE,
  set: (orderId: string, notice: ReorderNoticeState) => {
    if (notice.error || notice.result) notices.set(orderId, notice);
    else notices.delete(orderId);
    notify();
  },
  clear: () => {
    if (!notices.size) return;
    notices.clear();
    notify();
  },
};
