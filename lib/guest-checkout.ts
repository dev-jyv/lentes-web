import type { AddressInput, GuestContact } from "@/lib/api/generated/model";

// Borrador del checkout de invitado (SPEC 25): vive en sessionStorage mientras dura la pestaña, para que un recargo o el
// regreso desde Mercado Pago no obliguen a escribir de nuevo. La receta nunca se guarda aquí.
export type GuestDraft = {
  contact?: Required<GuestContact>;
  address?: Omit<AddressInput, "is_default">;
  order?: { id: string; token: string };
};

const KEY = "guest-checkout";

// sessionStorage puede no existir o lanzar (navegación privada estricta): el flujo sigue, solo sin recordar.
export function readGuestDraft(): GuestDraft {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "{}") as GuestDraft;
  } catch {
    return {};
  }
}

export function writeGuestDraft(patch: GuestDraft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...readGuestDraft(), ...patch }));
  } catch {
    // sin almacenamiento
  }
}

// Tokens de pedido que la pestaña guardó al abrir un enlace privado (/pedido/[id]?t=).
export const ORDER_TOKEN_PREFIX = "guest-order-token:";

export function clearOrderTokens() {
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(ORDER_TOKEN_PREFIX)) sessionStorage.removeItem(k);
  } catch {
    // sin almacenamiento
  }
}

// Correo para prellenar el registro tras una compra de invitado. Va por la pestaña y no por la URL, para que no llegue
// a PostHog, Sentry ni a los logs del Worker (SPEC 25, req. 10). Se lee una sola vez.
const SIGNUP_EMAIL = "signup-email";

export function saveSignupEmail(email: string) {
  try {
    sessionStorage.setItem(SIGNUP_EMAIL, email);
  } catch {
    // sin almacenamiento: el registro queda sin prellenar
  }
}

export function takeSignupEmail(): string | null {
  try {
    const email = sessionStorage.getItem(SIGNUP_EMAIL);
    sessionStorage.removeItem(SIGNUP_EMAIL);
    return email;
  } catch {
    return null;
  }
}

export function clearGuestDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // sin almacenamiento
  }
}
