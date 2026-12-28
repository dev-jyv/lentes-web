import { expect, type Locator, type Page, type Route } from "@playwright/test";

// SPEC 29 (receta opcional). La API de producción todavía no aplica la regla nueva, así que estas pruebas simulan la API
// con page.route: carrito, direcciones, recetas, subida de la foto y los dos checkouts. Nada llega a la API real: no se
// escribe en el carrito ni en las recetas de la cuenta, y ningún checkout crea pedidos.

const LENS = process.env.E2E_LENS_SLUG ?? "lente-e2e";
const FRAME = process.env.E2E_FRAME_SLUG ?? "armazon-e2e";
export const FRAME_HREF = `/armazones/${FRAME}`;
export const MP_INIT_POINT = "https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=e2e-spec-29";
const API = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080/v1").replace(/\/$/, "");
// La subida simulada usa el origen de la API: la CSP solo deja conectar con orígenes conocidos (R2 en producción).
export const PUT_URL = `${API}/__e2e_r2_put/receta.png`;
export const R2_KEY = "recetas/invitados/e2e/receta.png";

// PNG de 1x1 pixel generado en memoria.
export const PNG_1X1 = {
  name: "receta.png",
  mimeType: "image/png",
  buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
};

const base = {
  available: 50, on_demand: false, purchasable: true, lens_treatment: null, treatment_price_cents: null,
  sphere: null, cylinder: null, axis: null, addition: null, dominance: null, color: null,
};

export const lensItem = (eye: "right" | "left", sphere: number) => ({
  ...base,
  id: `e2e-item-${eye}`, variant_id: `e2e-variant-${eye}`, sku: `E2E-${eye}`, eye, quantity: 2,
  unit_price_cents: 25000, line_total_cents: 50000, category: "contact_lens",
  lens_package: null, frame_price_cents: null, package_price_cents: null,
  product: { name: "Lente E2E", slug: LENS, brand: "E2E", image_url: null, requires_prescription: true },
  sphere, base_curve: 8.6, diameter: 14.2,
});

// Armazón con micas graduadas: el paquete pide receta de armazones (no existe en producción, por eso se simula).
export const micasItem = {
  ...base,
  id: "e2e-item-micas", variant_id: "e2e-variant-micas", sku: "E2E-MICAS", eye: "both", quantity: 1,
  unit_price_cents: 180000, line_total_cents: 180000, category: "frame",
  lens_package: { id: "00000000-0000-4000-8000-0000000000e9", name: "Micas E2E monofocal", requires_prescription: true },
  frame_price_cents: 120000, package_price_cents: 60000,
  product: { name: "Armazón E2E", slug: FRAME, brand: "E2E", image_url: null, requires_prescription: false },
  base_curve: null, diameter: null,
};

type Item = typeof micasItem | ReturnType<typeof lensItem>;
export const cartOf = (...items: Item[]) => ({
  frame_lead_time_days: null,
  items,
  subtotal_cents: items.reduce((s, i) => s + i.line_total_cents, 0),
  item_count: items.reduce((s, i) => s + i.quantity, 0),
});
export const lensCart = () => cartOf(lensItem("right", -1.5), lensItem("left", -2));

export const address = {
  id: "e2e-addr-1", recipient: "E2E Destinatario", street: "Av. Reforma", ext_number: "100", int_number: null,
  neighborhood: "Juárez", city: "CDMX", state: "CDMX", postal_code: "06600", phone: "5555555555", references: null,
  is_default: true,
};

type Rx = Record<string, unknown> & { id: string };
export const rx = (over: Partial<Rx> & { id: string }): Rx => ({
  kind: "contact_lens", status: "approved", created_at: "2026-10-01T10:00:00Z", reject_reason: null, file_url: null,
  od_sphere: -1.5, od_cylinder: null, od_axis: null, od_addition: null,
  os_sphere: -2, os_cylinder: null, os_axis: null, os_addition: null,
  issued_at: "2026-01-01", expires_at: "2099-01-01", doctor_name: "Dra. E2E Uno", doctor_license: null, pd_mm: null,
  ...over,
});

const problem = (status: number, detail: string) => ({
  status, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "Error", status, detail }),
});
export type Reply = { status: number; detail?: string };

export const cors = {
  "access-control-allow-origin": new URL(process.env.BASE_URL ?? "http://localhost:3000").origin,
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "authorization, content-type, x-cart-token, x-order-token",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
};

// Responde como la API, con CORS y preflight; `handler` recibe solo las peticiones que no son OPTIONS.
async function api(page: Page, url: RegExp, handler: (route: Route) => Promise<{ status: number; contentType?: string; body?: string }>) {
  await page.route(url, async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const res = await handler(route);
    await route.fulfill({ status: res.status, headers: { ...cors, "content-type": res.contentType ?? "application/json" }, body: res.body });
  });
}
const ok = (body: unknown, status = 200) => ({ status, body: JSON.stringify(body) });

// Ruta de subida simulada (URL prefirmada de invitado o de cuenta + PUT al almacenamiento). Cuenta las llamadas.
async function mockUpload(page: Page, path: RegExp) {
  const calls = { url: 0, put: 0 };
  await api(page, path, async () => {
    calls.url++;
    return ok({ upload_url: PUT_URL, r2_key: R2_KEY, expires_in: 600 });
  });
  await page.route("**/__e2e_r2_put/**", (r) => {
    if (r.request().method() === "PUT") calls.put++;
    return r.fulfill({ status: 200, headers: {
      "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "PUT", "Access-Control-Allow-Headers": "Content-Type",
    } });
  });
  return calls;
}

// Checkout con sesión: carrito, direcciones y recetas simulados; POST /v1/me/prescriptions agrega la receta a la lista
// (como la API) y POST /v1/checkout responde con la cola `checkout` (por defecto 201 a Mercado Pago, que se bloquea).
export async function mockSessionApi(page: Page, opts: {
  cart: object; prescriptions?: Rx[]; createRx?: Reply; checkout?: Reply[];
}) {
  const list = [...(opts.prescriptions ?? [])];
  const sent = { checkout: [] as Record<string, unknown>[], prescriptions: [] as Record<string, unknown>[] };
  const queue = [...(opts.checkout ?? [])];

  await api(page, /\/v1\/cart(\?.*)?$/, async () => ok(opts.cart));
  await api(page, /\/v1\/me\/addresses(\?.*)?$/, async () => ok({ items: [address] }));
  await api(page, /\/v1\/me\/prescriptions(\?.*)?$/, async (route) => {
    if (route.request().method() !== "POST") return ok({ items: list });
    const body = route.request().postDataJSON() as Record<string, unknown>;
    sent.prescriptions.push(body);
    if (opts.createRx && opts.createRx.status !== 201) return problem(opts.createRx.status, opts.createRx.detail ?? "E2E");
    const created = rx({
      ...body, id: `e2e-rx-nueva-${sent.prescriptions.length}`, status: "pending", created_at: "2026-12-01T10:00:00Z",
      doctor_name: (body.doctor_name as string | undefined) ?? null, issued_at: (body.issued_at as string | undefined) ?? null,
      expires_at: (body.expires_at as string | undefined) ?? null, file_url: null,
    });
    list.unshift(created);
    return ok(created, 201);
  });
  const upload = await mockUpload(page, /\/v1\/me\/prescriptions\/upload-url$/);
  await api(page, /\/v1\/checkout(\?.*)?$/, async (route) => {
    sent.checkout.push(route.request().postDataJSON());
    const next = queue.shift() ?? { status: 201 };
    if (next.status !== 201) return problem(next.status, next.detail ?? "E2E");
    return ok({ order_id: "e2e", number: 0, total_cents: 0, init_point: MP_INIT_POINT }, 201);
  });
  await page.route(/mercadopago\.com/, (route) => route.abort());
  return { sent, upload };
}

// Checkout de invitado: carrito simulado (sin cart_token real), CP, Turnstile y POST /v1/checkout/guest con la cola
// `checkout` (por defecto 201 a Mercado Pago, que se bloquea). Salvo `seedDraft: false`, el borrador de Identificación
// y Envío se siembra en sessionStorage para abrir directo en el paso de receta (como al recargar); la receta nunca va ahí.
export async function mockGuestApi(page: Page, opts: { cart: object; checkout?: Reply[]; seedDraft?: boolean }) {
  const sent = { checkout: [] as Record<string, unknown>[] };
  const queue = [...(opts.checkout ?? [])];
  // Con site key configurada el pago exige token: el script de Cloudflare se reemplaza por uno que lo entrega al momento.
  // Tras un intento de pago la app reinicia el widget; como el real, el falso entrega un token nuevo al reiniciarse.
  await page.route("https://challenges.cloudflare.com/**", (r) => r.fulfill({
    status: 200, contentType: "application/javascript",
    body: `window.turnstile = {
      render: function (_el, opts) {
        window.__e2eTurnstile = opts;
        setTimeout(function () { opts.callback("e2e-fake-token"); }, 0);
        return "e2e-widget";
      },
      reset: function () {
        var opts = window.__e2eTurnstile;
        if (opts) setTimeout(function () { opts.callback("e2e-fake-token-2"); }, 0);
      },
      remove: function () {}
    };`,
  }));
  await api(page, /\/v1\/cart(\?.*)?$/, async () => ok(opts.cart));
  await api(page, /\/v1\/postal-codes\/[^/]+$/, async () => ok({
    postal_code: "06600", state: "Ciudad de México", municipality: "Cuauhtémoc", city: "Ciudad de México",
    neighborhoods: [{ name: "Juárez", type: "Colonia" }],
  }));
  const upload = await mockUpload(page, /\/v1\/guest\/prescriptions\/upload-url$/);
  await api(page, /\/v1\/checkout\/guest$/, async (route) => {
    sent.checkout.push(route.request().postDataJSON());
    const next = queue.shift() ?? { status: 201 };
    if (next.status !== 201) return problem(next.status, next.detail ?? "E2E");
    return ok({ order_id: "0f0e0d0c-0b0a-4908-8706-050403020100", number: 321, total_cents: 0, order_token: "tok", init_point: MP_INIT_POINT }, 201);
  });
  // Cualquier checkout con sesión queda bloqueado por si acaso.
  await page.route(/\/v1\/checkout(\?.*)?$/, (r) => r.abort());
  await page.route(/mercadopago\.com/, (route) => route.abort());
  if (opts.seedDraft === false) return { sent, upload };
  await page.addInitScript(() => {
    if (sessionStorage.getItem("guest-checkout")) return;
    sessionStorage.setItem("guest-checkout", JSON.stringify({
      contact: { email: "invitada@example.test", first_name: "Ana", last_name: "Prueba", phone: "5512345678", marketing_opt_in: false },
      address: {
        recipient: "Ana Prueba", street: "Reforma", ext_number: "100", int_number: null, neighborhood: "Juárez",
        city: "Ciudad de México", state: "Ciudad de México", postal_code: "06600", phone: "5512345678", references: "Portón negro",
      },
    }));
  });
  return { sent, upload };
}

export const stepHeader = (page: Page, title: string) =>
  page.getByRole("button", { name: new RegExp(`^${title}`) }).and(page.locator("[aria-controls]"));
export const payButton = (page: Page) => page.getByRole("button", { name: "Pagar con Mercado Pago" });
export const rxHeader = (page: Page) => page.locator("#step-prescription-header");
export const rxPanel = (page: Page) => page.locator("#step-prescription-panel");

// Paga y espera la salida a Mercado Pago (bloqueada).
export async function payAndLeave(page: Page) {
  const toMp = page.waitForRequest(/mercadopago\.com/);
  await payButton(page).click();
  expect((await toMp).url()).toBe(MP_INIT_POINT);
}

// Llena la esfera de cada ojo dentro de `scope` (formulario de receta).
export async function fillSpheres(scope: ReturnType<Page["locator"]>, od: string, os: string) {
  await scope.getByRole("group", { name: "Ojo derecho (OD)" }).getByRole("textbox", { name: "Poder (esfera)" }).fill(od);
  await scope.getByRole("group", { name: "Ojo izquierdo (OI)" }).getByRole("textbox", { name: "Poder (esfera)" }).fill(os);
}

// El elemento o un ancestro lleva ph-no-capture (PostHog no graba datos de salud).
export const insidePhNoCapture = (loc: ReturnType<Page["locator"]>) =>
  loc.locator("xpath=ancestor-or-self::*[contains(concat(' ', normalize-space(@class), ' '), ' ph-no-capture ')]");

// El paso de receta debe seguir abierto tras elegir o guardar algo en él (no salta solo a Pago).
export async function keepRxOpen(page: Page, readyWhenOpen: Locator) {
  await expect(readyWhenOpen).toBeVisible();
  await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
}
export const enabledContinue = (page: Page) =>
  page.getByRole("button", { name: "Continuar", exact: true }).and(page.locator(":enabled"));

// Recorre Identificación y Envío como un invitado nuevo (CP simulado) hasta abrir el paso de receta.
export async function guestToRx(page: Page) {
  await page.getByRole("button", { name: "Continuar como invitado" }).click();
  await page.getByLabel("Correo electrónico").fill("invitada@example.test");
  await page.getByLabel("Nombre", { exact: true }).fill("Ana");
  await page.getByLabel("Apellidos").fill("Prueba");
  await page.getByLabel("Teléfono celular (10 dígitos)").fill("5512345678");
  await page.getByRole("button", { name: "Continuar al envío" }).click();
  await page.getByLabel("Código postal").fill("06600");
  await expect(page.getByText("Ciudad de México, Ciudad de México")).toBeVisible();
  await page.getByLabel("Calle").fill("Reforma");
  await page.getByLabel("No. exterior").fill("100");
  await page.getByLabel("Referencias de entrega").fill("Portón negro");
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
}
