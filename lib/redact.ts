// El enlace privado del pedido de invitado lleva su token en ?t= (SPEC 25 y 27). Quien lo tenga ve nombre, dirección y
// graduación, así que nunca debe salir hacia PostHog ni Sentry: se reemplaza en cualquier texto del evento.
// Ancla también al inicio: Sentry manda `url.query` sin el `?` inicial ("t=…&_rsc=…").
const ORDER_TOKEN = /(^|[?&])t=[^&#\s"'<>]*/g;

export function redactUrl(value: string): string {
  return value.replace(ORDER_TOKEN, "$1t=[filtrado]");
}

// Recorre el evento (objetos y arreglos simples) y filtra el token en cada texto. Muta y devuelve el mismo valor.
export function redactDeep<T>(value: T, seen = new WeakSet<object>()): T {
  if (typeof value === "string") return redactUrl(value) as T;
  if (!value || typeof value !== "object" || seen.has(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = redactDeep(value[i], seen);
    return value;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) obj[key] = redactDeep(obj[key], seen);
  return value;
}
