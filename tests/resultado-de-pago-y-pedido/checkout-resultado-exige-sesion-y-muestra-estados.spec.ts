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

// Simula GET /orders/{id} (incluido el preflight CORS) con el estado o status HTTP indicado. Devuelve cuántos GET recibió.
async function mockOrder(page: Page, opts: { status?: string; http?: number }) {
  const calls = { get: 0 };
  await page.route(`**/orders/${ORDER_ID}*`, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: CORS });
    }
    calls.get++;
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
        created_at: new Date().toISOString(),
        items: [],
      }),
    });
  });
  return calls;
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
      await expect(main.getByText("Si ya pagaste, no vuelvas a pagar", { exact: false })).toBeVisible();
      await expect(main.getByRole("button", { name: "Volver al carrito" })).toHaveAttribute("href", "/carrito");
      await expect(main.getByRole("link", { name: "Ver el pedido" })).toHaveAttribute("href", `/cuenta/pedidos/${ORDER_ID}`);

      // 3b. Un error pasajero de la API durante la consulta no borra el pedido de la pantalla.
      await page.unroute(`**/orders/${ORDER_ID}*`);
      const transient = await mockOrder(page, { http: 503 });
      await expect.poll(() => transient.get, { timeout: 15_000 }).toBeGreaterThan(0);
      await expect(main.getByRole("heading", { level: 1, name: "Confirmando tu pago…" })).toBeVisible();
      await expect(main.getByText("No encontramos este pedido.")).toHaveCount(0);

      // 4. Pedido cancelado: el admin solo cancela pedidos pagados, así que no dice que el pago no se completó ni manda
      //    al carrito.
      await page.unroute(`**/orders/${ORDER_ID}*`);
      await mockOrder(page, { status: "cancelled" });
      await page.goto(`/checkout/resultado?external_reference=${ORDER_ID}`);
      await expect(main.getByRole("heading", { level: 1, name: "Este pedido se canceló" })).toBeVisible();
      await expect(main.getByRole("button", { name: "Ver el pedido" })).toHaveAttribute("href", `/cuenta/pedidos/${ORDER_ID}`);

      // 4b. Pedido vencido: puede recibir un pago tardío, así que no dice que el pago no se completó.
      await page.unroute(`**/orders/${ORDER_ID}*`);
      await mockOrder(page, { status: "expired" });
      await page.goto(`/checkout/resultado?external_reference=${ORDER_ID}`);
      await expect(main.getByRole("heading", { level: 1, name: "El tiempo para pagar este pedido terminó" })).toBeVisible();
      await expect(main.getByText("no se complet", { exact: false })).toHaveCount(0);
      // Pudo cobrarse tarde: pide no volver a pagar, la acción principal es el detalle (Mis pedidos no lista los vencidos)
      // y el carrito queda como enlace.
      await expect(main.getByText("Si ya pagaste, no vuelvas a pagar", { exact: false })).toBeVisible();
      await expect(main.getByRole("button", { name: "Ver el pedido" })).toHaveAttribute("href", `/cuenta/pedidos/${ORDER_ID}`);
      await expect(main.getByRole("button", { name: "Volver al carrito" })).toHaveCount(0);
      await expect(main.getByRole("link", { name: "Volver al carrito" })).toHaveAttribute("href", "/carrito");

      // 5. Pedido inexistente: mensaje de no encontrado, sin crash.
      await page.unroute(`**/orders/${ORDER_ID}*`);
      const notFound = await mockOrder(page, { http: 404 });
      await page.goto(`/checkout/resultado?external_reference=${ORDER_ID}`);
      await expect(main.getByRole("heading", { level: 1, name: "No encontramos este pedido." })).toBeVisible();
      // Un 404 no se vuelve a consultar (antes repetía cada 3 s sin fin).
      const seen = notFound.get;
      await page.waitForTimeout(4000);
      expect(notFound.get).toBe(seen);

      // 5b. Error del servidor: puede pasar, así que no dice que el pedido no existe, pide no volver a pagar y se sigue
      //     consultando.
      await page.unroute(`**/orders/${ORDER_ID}*`);
      const serverError = await mockOrder(page, { http: 500 });
      await page.goto(`/checkout/resultado?external_reference=${ORDER_ID}`);
      await expect(main.getByRole("heading", { level: 1, name: "No pudimos consultar tu pedido." })).toBeVisible();
      await expect(main.getByText("Si ya pagaste, no vuelvas a pagar", { exact: false })).toBeVisible();
      await expect(main.getByText("No encontramos este pedido.")).toHaveCount(0);
      await expect.poll(() => serverError.get, { timeout: 15_000 }).toBeGreaterThan(1);

      // 5c. Un external_reference con ".." no lleva la consulta con sesión a otro endpoint de la API: no sale y se trata
      //     como pedido no encontrado. (El header pide /v1/cart en cada página, así que solo se vigila /me/addresses.)
      await page.unroute(`**/orders/${ORDER_ID}*`);
      const escaped: string[] = [];
      page.on("request", (r) => { if (/\/v1\/me\/addresses/.test(r.url())) escaped.push(r.url()); });
      await page.goto(`/checkout/resultado?external_reference=..%2F..%2Fcart`);
      await expect(main.getByRole("heading", { level: 1, name: "No encontramos este pedido." })).toBeVisible();
      await page.goto(`/checkout/resultado?external_reference=..%2Faddresses`);
      await expect(main.getByRole("heading", { level: 1, name: "No encontramos este pedido." })).toBeVisible();
      // Variantes que el parser de URL también convierte en "..": tab dentro del segmento y espacio al final.
      for (const ref of [".%09.%2Faddresses", "..%2F..%2Fme%2Faddresses%20", "%2e%2E%2Faddresses"]) {
        await page.goto(`/checkout/resultado?external_reference=${ref}`);
        await expect(main.getByRole("heading", { level: 1, name: "No encontramos este pedido." })).toBeVisible();
      }
      expect(escaped).toEqual([]);

      // 6. Sin external_reference: estado vacio comprensible.
      await page.goto("/checkout/resultado");
      await expect(main.getByRole("heading", { level: 1, name: "Resultado del pago" })).toBeVisible();
      await expect(main.getByText("No encontramos información del pago.")).toBeVisible();
    });
  });
});
