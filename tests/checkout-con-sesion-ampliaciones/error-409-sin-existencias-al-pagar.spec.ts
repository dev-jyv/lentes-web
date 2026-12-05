// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";
import { addFrame, cleanupAddresses, emptyCart, getCart, listAddresses } from "../support/api";

const FRAME = process.env.E2E_FRAME_SLUG;
const DETAIL = "E2E: ya no hay existencias de este producto.";

const payButton = (page: Page) => page.getByRole("button", { name: "Pagar con Mercado Pago" });

// Responde al checkout como la API (incluido el preflight CORS) sin crear pedidos reales.
async function fakeCheckout(page: Page, status: number, body: object) {
  const origin = new URL(page.url() === "about:blank" ? (process.env.BASE_URL ?? "http://localhost:3000") : page.url()).origin;
  const cors = {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "authorization, content-type, x-cart-token",
    "access-control-allow-methods": "POST, OPTIONS",
  };
  let posts = 0;
  await page.route("**/v1/checkout", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    posts++;
    await route.fulfill({
      status,
      headers: { ...cors, "content-type": "application/problem+json" },
      body: JSON.stringify(body),
    });
  });
  return { count: () => posts };
}

test.describe("Checkout con sesion: ampliaciones", () => {
  test.skip(!FRAME, "Define E2E_FRAME_SLUG en .env");
  test.afterEach(async () => {
    await emptyCart();
    await cleanupAddresses();
  });

  test("Error 409 sin existencias al pagar", async ({ page }) => {
    test.skip((await listAddresses()).length === 0, "La cuenta de prueba no tiene direcciones guardadas");
    await emptyCart();
    await addFrame(FRAME!);

    // 1. Sesion. POST /v1/checkout simulado con 409 y detail sobre existencias.
    await page.goto("/checkout");
    const checkout = await fakeCheckout(page, 409, { type: "about:blank", title: "Conflict", status: 409, detail: DETAIL });
    const mpRequests: string[] = [];
    await page.route(/mercadopago\.com/, (route) => {
      mpRequests.push(route.request().url());
      return route.abort();
    });
    page.on("request", (r) => /mercadopago\.com/.test(r.url()) && mpRequests.push(r.url()));
    await payButton(page).click();

    // Alerta con el detail, boton Pagar reactivado
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(DETAIL);
    await expect(payButton(page)).toBeEnabled();
    expect(checkout.count()).toBe(1);

    // No hay redireccion a Mercado Pago
    await expect(page).toHaveURL(/\/checkout$/);
    expect(mpRequests).toHaveLength(0);

    // El carrito no se vacia
    const cart = await getCart();
    expect(cart.items).toHaveLength(1);
    await page.reload();
    await expect(page.getByText("Tu carrito está vacío.")).toHaveCount(0);
    await expect(payButton(page)).toBeVisible();
  });
});
