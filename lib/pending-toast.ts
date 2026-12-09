// Aviso que debe sobrevivir a una navegación completa (los toasts viven en memoria): quien navega lo guarda en
// sessionStorage con esta llave y Providers lo muestra al cargar la página siguiente.
export const PENDING_TOAST_KEY = "blinka:pending-toast";

export function takePendingToast(): string | null {
  try {
    const message = sessionStorage.getItem(PENDING_TOAST_KEY);
    if (message) sessionStorage.removeItem(PENDING_TOAST_KEY);
    return message;
  } catch {
    return null;
  }
}
