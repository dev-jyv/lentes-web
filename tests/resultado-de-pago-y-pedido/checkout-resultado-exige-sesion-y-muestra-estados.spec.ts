// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

const ORDER_ID = "00000000-0000-4000-8000-000000000e2e";

const CORS = {
  "access-control-allow-origin": "http://localhost:3000",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-credentials": "true",
  vary: "Origin",
};

// Simula GET /orders/{id} (incluido el preflight CORS) con el estado o status HTTP indicado.
async function mockOrder(page: Page, opts: { status?: string; http?: number }) {
  await page.route(`**/orders/${ORDER_ID}*`, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (opts.http && opts.http !== 200) {
      return route.fulfill({
        status: opts.http,
        headers: { ...CORS, "content-type": "application/problem+json" },
        body: JSON.stringify({ title: "Not found", status: opts.http, detail: "Pedido no encontrado" }),
      });
    }
    return route.fulfill({
      status: 200,
      headers: { ...CORS, "content-type": "application/json" },
      body: JSON.stringify({
        id: ORDER_ID,
        number: 987654,
        status: opts.status,
        total_cents: 129900,
        items: [],
      }),
    });
  });
}

test.describe("Resultado de pago y pedido", () => {
  test.describe("Anonimo", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("/checkout/resultado exige sesion y muestra estados (anonimo)", async ({ page }) => {
      // 1. Anonimo abrir /checkout/resultado: redirige a login con next.
      await page.goto(`/checkout/resultado?external_reference=${ORDER_ID}`);
      await expect(page).toHaveURL(/\/login\?next=/);
      expect(decodeURIComponent(page.url())).toContain("/checkout/resultado");
    });
  });

  test.describe("Sesion", () => {
    test("/checkout/resultado exige sesion y muestra estados", async ({ page }) => {
      const main = page.getByRole("main");

      // 2. Con sesion y estado pagado (respuesta simulada).
      await mockOrder(page, { status: "paid" });
      await page.goto(`/checkout/resultado?external_reference=${ORDER_ID}`);
      await expect(main.getByRole("heading", { level: 1, name: "¡Gracias por tu compra!" })).toBeVisible();
      await expect(main.getByText("Pedido", { exact: false }).first()).toBeVisible();
      // El Button de base-ui renderizado como <a> expone role="button".
      await expect(main.getByRole("button", { name: "Seguir comprando" })).toHaveAttribute("href", "/lentes");

      // 3. Estado pendiente: mensaje de confirmacion y enlace al carrito.
      await page.unroute(`**/orders/${ORDER_ID}*`);
      await mockOrder(page, { status: "pending_payment" });
      await page.goto(`/checkout/resultado?external_reference=${ORDER_ID}`);
      await expect(main.getByRole("heading", { level: 1, name: "Confirmando tu pago…" })).toBeVisible();
      await expect(main.getByText("Esto puede tardar unos minutos", { exact: false })).toBeVisible();
      await expect(main.getByRole("button", { name: "Volver al carrito" })).toHaveAttribute("href", "/carrito");

      // 4. Pedido cancelado: el admin solo cancela pedidos pagados, así que no dice que el pago no se completó.
      await page.unroute(`**/orders/${ORDER_ID}*`);
      await mockOrder(page, { status: "cancelled" });
      await page.goto(`/checkout/resultado?external_reference=${ORDER_ID}`);
      await expect(main.getByRole("heading", { level: 1, name: "Este pedido se canceló" })).toBeVisible();
      await expect(main.getByRole("button", { name: "Volver al carrito" })).toHaveAttribute("href", "/carrito");

      // 4b. Pedido vencido: puede recibir un pago tardío, así que no dice que el pago no se completó.
      await page.unroute(`**/orders/${ORDER_ID}*`);
      await mockOrder(page, { status: "expired" });
      await page.goto(`/checkout/resultado?external_reference=${ORDER_ID}`);
      await expect(main.getByRole("heading", { level: 1, name: "El tiempo para pagar este pedido terminó" })).toBeVisible();
      await expect(main.getByText("no se complet", { exact: false })).toHaveCount(0);

      // 5. Pedido inexistente: mensaje de no encontrado, sin crash.
      await page.unroute(`**/orders/${ORDER_ID}*`);
      await mockOrder(page, { http: 404 });
      await page.goto(`/checkout/resultado?external_reference=${ORDER_ID}`);
      await expect(main.getByRole("heading", { level: 1, name: "No encontramos este pedido." })).toBeVisible();

      // 6. Sin external_reference: estado vacio comprensible.
      await page.goto("/checkout/resultado");
      await expect(main.getByRole("heading", { level: 1, name: "Resultado del pago" })).toBeVisible();
      await expect(main.getByText("No encontramos información del pago.")).toBeVisible();
    });
  });
});
