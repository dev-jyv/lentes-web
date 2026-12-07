// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Sesión (R3): no se toca el carrito, las direcciones ni las recetas reales. GET /cart, /me/addresses y
// /me/prescriptions se simulan con page.route; POST /v1/checkout también, así no se crea ningún pedido.
const LENS = process.env.E2E_LENS_SLUG ?? "lente-e2e";

const stepHeader = (page: Page, title: string) =>
  page.getByRole("button", { name: new RegExp(`^${title}`) }).and(page.locator("[aria-controls]"));
const payButton = (page: Page) => page.getByRole("button", { name: "Pagar con Mercado Pago" });

const lensItem = (eye: "right" | "left", sphere: number) => ({
  id: `e2e-item-${eye}`,
  variant_id: `e2e-variant-${eye}`,
  sku: `E2E-${eye}`,
  eye,
  quantity: 2,
  unit_price_cents: 25000,
  line_total_cents: 50000,
  available: 50,
  on_demand: false,
  purchasable: true,
  category: "contact_lens",
  lens_package: null,
  frame_price_cents: null,
  package_price_cents: null,
  lens_treatment: null,
  treatment_price_cents: null,
  product: { name: "Lente E2E", slug: LENS, brand: "E2E", image_url: null, requires_prescription: true },
  sphere,
  cylinder: null,
  axis: null,
  addition: null,
  dominance: null,
  base_curve: 8.6,
  diameter: 14.2,
  color: null,
});

const cart = {
  frame_lead_time_days: null,
  items: [lensItem("right", -1.5), lensItem("left", -2)],
  subtotal_cents: 100000,
  item_count: 4,
};

const address = {
  id: "e2e-addr-1",
  recipient: "E2E Destinatario",
  street: "Av. Reforma",
  ext_number: "100",
  int_number: null,
  neighborhood: "Juárez",
  city: "CDMX",
  state: "CDMX",
  postal_code: "06600",
  phone: "5555555555",
  references: null,
  is_default: true,
};

const rx = (id: string, doctor: string, status: string, od: number, os: number, createdAt: string) => ({
  id,
  kind: "contact_lens",
  status,
  created_at: createdAt,
  reject_reason: null,
  file_url: null,
  od_sphere: od,
  od_cylinder: null,
  od_axis: null,
  od_addition: null,
  os_sphere: os,
  os_cylinder: null,
  os_axis: null,
  os_addition: null,
  issued_at: "2026-01-01",
  expires_at: "2099-01-01",
  doctor_name: doctor,
  doctor_license: null,
  pd_mm: null,
});

const prescriptions = [
  rx("e2e-rx-1", "Dra. E2E Uno", "approved", -1.5, -2, "2026-10-01T10:00:00Z"),
  rx("e2e-rx-2", "Dr. E2E Dos", "approved", -3, -3.25, "2026-09-01T10:00:00Z"),
];

// Simula la API (con CORS y preflight) y devuelve los cuerpos recibidos por POST /v1/checkout.
async function mockApi(page: Page) {
  const origin = new URL(process.env.BASE_URL ?? "http://localhost:3000").origin;
  const cors = {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "authorization, content-type, x-cart-token",
    "access-control-allow-methods": "GET, POST, OPTIONS",
  };
  const json = (body: object) => ({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(body) });

  await page.route(/\/v1\/cart(\?.*)?$/, (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill(json(cart)));
  await page.route(/\/v1\/me\/addresses(\?.*)?$/, (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill(json({ items: [address] })));
  await page.route(/\/v1\/me\/prescriptions(\?.*)?$/, (route) =>
    route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill(json({ items: prescriptions })));

  const bodies: Record<string, unknown>[] = [];
  await page.route(/\/v1\/checkout(\?.*)?$/, async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    bodies.push(route.request().postDataJSON());
    // Un 409 evita la redirección y permite volver a pagar con otra receta.
    await route.fulfill({
      status: 409,
      headers: { ...cors, "content-type": "application/problem+json" },
      body: JSON.stringify({ type: "about:blank", title: "Conflict", status: 409, detail: "E2E: pedido simulado, no se creó." }),
    });
  });
  await page.route(/mercadopago\.com/, (route) => route.abort());
  return bodies;
}

test.describe("Compra de lentes de contacto con receta", () => {
  // SPEC 29: el paso se llama "Receta (opcional)", no preselecciona ninguna receta y deja continuar sin ella.
  test("Lentes de contacto en checkout con sesion: receta opcional, elegida o sin receta", async ({ page }) => {
    const bodies = await mockApi(page);

    // 1. Sesión (R3), carrito con E2E_LENS_SLUG, abrir /checkout
    await page.goto("/checkout");

    // Hay 3 pasos (Dirección, Receta (opcional), Pago)
    const steps = page.getByRole("list", { name: "Pasos" });
    await expect(steps.getByRole("listitem")).toHaveCount(3);
    const receta = stepHeader(page, "Receta \\(opcional\\)");
    await expect(stepHeader(page, "Dirección de envío")).toBeVisible();
    await expect(receta).toBeVisible();
    await expect(stepHeader(page, "Pago")).toBeVisible();

    // Ninguna receta preseleccionada: el checkout abre en el paso de receta, con Continuar deshabilitado
    await expect(receta).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("radio")).toHaveCount(2);
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
    const continuar = page.getByRole("button", { name: "Continuar", exact: true });
    await expect(continuar).toBeDisabled();

    // Elegir una receta la envía en el POST interceptado, con una dirección no vacía
    // BUG (ver tests/checkout-receta-opcional-spec-29/con-sesion-lentes-de-contacto.spec.ts): con el paso abierto por
    // defecto, elegir la tarjeta ya salta a Pago; si el paso sigue abierto (comportamiento esperado), se usa Continuar.
    // click y no check: check() espera ver el radio marcado, y con el BUG el paso ya se colapsó.
    await page.getByRole("radio", { name: /Dra\. E2E Uno/ }).click({ force: true });
    await expect(continuar.and(page.locator(":enabled")).or(stepHeader(page, "Pago").and(page.locator("[aria-expanded=true]"))).first())
      .toBeVisible();
    if (await continuar.isVisible()) await continuar.click();
    await expect(stepHeader(page, "Pago")).toHaveAttribute("aria-expanded", "true");
    await payButton(page).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("E2E: pedido simulado, no se creó.");
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ address_id: "e2e-addr-1", prescription_id: "e2e-rx-1", glasses_prescription_id: null });
    expect(bodies[0].address_id).toBeTruthy();

    // Cambiar de receta actualiza el cuerpo del POST interceptado
    await receta.click();
    await page.getByRole("radio", { name: /Dr\. E2E Dos/ }).check({ force: true });
    await expect(page.getByRole("radio", { name: /Dr\. E2E Dos/ })).toBeChecked();
    await continuar.click();
    await expect(stepHeader(page, "Pago")).toHaveAttribute("aria-expanded", "true");
    await expect(payButton(page)).toBeEnabled();
    await payButton(page).click();
    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1]).toMatchObject({ address_id: "e2e-addr-1", prescription_id: "e2e-rx-2", glasses_prescription_id: null });

    // "Continuar sin receta" completa el paso y el POST va sin receta
    await receta.click();
    await page.getByRole("button", { name: "Continuar sin receta" }).click();
    await expect(stepHeader(page, "Pago")).toHaveAttribute("aria-expanded", "true");
    await expect(receta).toContainText("Cambiar");
    await payButton(page).click();
    await expect.poll(() => bodies.length).toBe(3);
    expect(bodies[2]).toMatchObject({ address_id: "e2e-addr-1", prescription_id: null, glasses_prescription_id: null });
  });
});
