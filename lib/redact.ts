// Parámetros de URL que nunca deben salir hacia PostHog ni Sentry (URLs de página, de fetch y de spans):
// - t: token del enlace privado del pedido (SPEC 25 y 27); quien lo tenga ve nombre, dirección y graduación.
// - email: correo de contacto (SPEC 25, req. 10).
// - password, full_name, phone, contact y number (folio): campos de acceso, registro y consulta de pedidos, por si llegaran a una URL.
// - sphere…diameter: graduación de la consulta de variantes (/v1/products/{slug}/variant), dato de salud.
// - od_*, os_*, pd_mm, doctor_* y sus fechas: campos del formulario de recetas, también datos de salud.
// - X-Amz-*: firma de las URLs prefirmadas de R2 para subir recetas.
// Ancla también al inicio: Sentry manda `url.query` sin el `?` inicial ("t=…&_rsc=…").
// Acepta también los separadores codificados: `/login?next=` lleva dentro la URL privada con sus parámetros.
const EYE_PARAMS = ["sphere", "cylinder", "axis", "addition", "dominance"];
// Lista única: también la usa PostHog para enmascarar la URL de llegada, que no pasa por `redactUrl`.
export const PERSONAL_PARAMS = [
  "t", "email", "password", "full_name", "phone", "contact",
  ...EYE_PARAMS, ...["od", "os"].flatMap((eye) => EYE_PARAMS.map((p) => `${eye}_${p}`)),
  "base_curve", "diameter", "pd_mm", "doctor_name", "doctor_license", "issued_at", "expires_at", "number",
];
// `%26` solo termina el valor si el `=` también va codificado: tras un `=` normal es un "&" escrito dentro del valor.
const SENSITIVE_PARAMS = new RegExp(
  `(^|[?&]|%3F|%26)(${PERSONAL_PARAMS.join("|")}|x-amz-[a-z-]+)(?:(=)[^&#\\s"'<>]*|(%3D)(?:(?!%26)[^&#\\s"'<>])*)`, "gi",
);

export function redactUrl(value: string): string {
  return value.replace(SENSITIVE_PARAMS, "$1$2$3$4[filtrado]");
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
