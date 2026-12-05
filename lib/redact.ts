// Parámetros de URL que nunca deben salir hacia PostHog ni Sentry (URLs de página, de fetch y de spans):
// - t: token del enlace privado del pedido (SPEC 25 y 27); quien lo tenga ve nombre, dirección y graduación.
// - email: correo de contacto (SPEC 25, req. 10).
// - sphere…diameter: graduación de la consulta de variantes (/v1/products/{slug}/variant), dato de salud.
// - X-Amz-*: firma de las URLs prefirmadas de R2 para subir recetas.
// Ancla también al inicio: Sentry manda `url.query` sin el `?` inicial ("t=…&_rsc=…").
const SENSITIVE_PARAMS = /(^|[?&])(t|email|sphere|cylinder|axis|addition|dominance|base_curve|diameter|x-amz-[a-z-]+)=[^&#\s"'<>]*/gi;

export function redactUrl(value: string): string {
  return value.replace(SENSITIVE_PARAMS, "$1$2=[filtrado]");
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
