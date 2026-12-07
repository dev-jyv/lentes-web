// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";
import { addFrame, addLens, cleanupAddresses, emptyCart, getCart, listAddresses } from "../support/api";

const FRAME = process.env.E2E_FRAME_SLUG;
const LENS = process.env.E2E_LENS_SLUG;
const MP_INIT_POINT = "https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=e2e";

test.afterEach(async () => {
  await emptyCart();
  await cleanupAddresses();
});

const stepHeader = (page: Page, title: string) =>
  page.getByRole("button", { name: new RegExp(`^${title}`) }).and(page.locator("[aria-controls]"));
const payButton = (page: Page) => page.getByRole("button", { name: "Pagar con Mercado Pago" });

// Responde al checkout como la API (incluido el preflight CORS) sin crear pedidos reales (R1).
async function fakeCheckout(page: Page, status: number, body: object) {
  const origin = new URL(page.url() === "about:blank" ? (process.env.BASE_URL ?? "http://localhost:3000") : page.url()).origin;
  const cors = {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "authorization, content-type, x-cart-token",
    "access-control-allow-methods": "POST, OPTIONS",
  };
  const bodies: unknown[] = [];
  await page.route("**/v1/checkout", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    bodies.push(route.request().postDataJSON());
    await route.fulfill({
      status,
      headers: { ...cors, "content-type": status === 201 ? "application/json" : "application/problem+json" },
      body: JSON.stringify(body),
    });
  });
  await page.route(/mercadopago\.com/, (route) => route.abort());
  return bodies;
}

test.describe("Checkout con sesion: ampliaciones", () => {
  test("Carrito mixto lente + armazon", async ({ page }) => {
    test.skip(!FRAME || !LENS, "Define E2E_FRAME_SLUG y E2E_LENS_SLUG en .env");
    test.skip((await listAddresses()).length === 0, "La cuenta de prueba no tiene direcciones guardadas");

    // 1. Sesion con respaldo (R3). Carrito con E2E_FRAME_SLUG y E2E_LENS_SLUG.
    await emptyCart();
    await addFrame(FRAME!);
    await addLens(LENS!);
    const cart = await getCart();
    expect(cart.items).toHaveLength(2);

    // Abrir /checkout; POST /v1/checkout interceptado (R1).
    await page.goto("/checkout");
    const bodies = await fakeCheckout(page, 201, { order_id: "e2e", number: 0, total_cents: 0, init_point: MP_INIT_POINT });

    // Paso "Receta (opcional)" solo por el lente: el armazón "Solo armazón" no lleva micas graduadas (SPEC 29)
    const steps = page.getByRole("list", { name: "Pasos" });
    await expect(steps.getByRole("listitem")).toHaveCount(3);
    const rx = stepHeader(page, "Receta \\(opcional\\)");
    await expect(rx).toBeVisible();

    // Resumen lista ambos con subtotal correcto (el resumen lateral solo es visible en escritorio)
    const summary = page.getByRole("complementary", { name: "Resumen" });
    if (await summary.isVisible()) {
      await expect(summary.getByRole("listitem")).toHaveCount(2);
      const subtotal = (cart as unknown as { subtotal_cents: number }).subtotal_cents;
      const formatted = (subtotal / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
      await expect(summary.getByText("Subtotal")).toBeVisible();
      await expect(summary.getByText(formatted, { exact: false }).first()).toBeVisible();
    }

    // Ninguna receta preseleccionada; solo se puede seguir eligiendo una o con "Continuar sin receta"
    if ((await rx.getAttribute("aria-expanded")) === "false") await rx.click();
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Continuar", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Continuar sin receta" }).click();
    await expect(stepHeader(page, "Pago")).toHaveAttribute("aria-expanded", "true");

    // El cuerpo del POST incluye address_id y va sin receta (la graduación viaja en cada renglón del lente)
    await payButton(page).click();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toMatchObject({
      address_id: expect.any(String),
      prescription_id: null,
      glasses_prescription_id: null,
    });
  });
});
