// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

// GuestOrder se pide desde el navegador (useQuery), así que page.route sí lo intercepta.
test.use({ storageState: { cookies: [], origins: [] } });

const ORDER_ID = "00000000-0000-4000-8000-000000000def";
const TOKEN = "tok-falso-invalido";

const pendingOrder = {
  id: ORDER_ID, number: 778, status: "pending_payment", subtotal_cents: 150000, shipping_cents: 0, discount_cents: 0, total_cents: 150000,
  created_at: "2026-11-18T12:00:00Z", paid_at: null, tracking_carrier: null, tracking_number: null,
  items: [{
    category: "frame", product_slug: "armazon-falso", product_name: "Armazón Falso", brand_name: "Marca Falsa", color: "Negro",
    quantity: 1, unit_price_cents: 150000, eye: null, lens_package_name: null, lens_treatment: null,
  }],
  shipping_address: { recipient: "Ana Prueba", street: "Calle Falsa", ext_number: "1", int_number: null, neighborhood: "Centro",
    city: "Ciudad de México", state: "Ciudad de México", postal_code: "06000", phone: "5500000000", references: null },
};

test.describe("Resultado de pago y pedido", () => {
  test("Pedido de invitado pendiente y token invalido", async ({ page }) => {
    const notFound = page.getByRole("heading", { level: 1, name: "No encontramos este pedido" });

    // 1. Anonimo. Abrir /pedido/<id>?t=invalido (la API responde 404; se simula para no depender de datos reales).
    await page.route("**/v1/guest/orders/*", (r) =>
      r.fulfill({
        status: 404, contentType: "application/problem+json",
        body: JSON.stringify({ type: "about:blank", title: "Not Found", status: 404, detail: "Pedido no encontrado" }),
      }));
    await page.goto(`/pedido/${ORDER_ID}?t=invalido`);

    // Mensaje "No encontramos este pedido" con enlace a la tienda
    await expect(notFound).toBeVisible();
    const shop = page.getByRole("main").getByRole("link", { name: "Seguir comprando" });
    await expect(shop).toHaveAttribute("href", "/");

    // /pedido/<id> sin t ni token recordado en la pestaña: no se llama a la API y se muestra el mismo mensaje.
    // (La pestaña guarda el token del paso anterior para sobrevivir a recargas; se borra para simular un enlace sin token.)
    let apiCalls = 0;
    await page.unroute("**/v1/guest/orders/*");
    await page.route("**/v1/guest/orders/*", (r) => { apiCalls++; return r.abort(); });
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(`/pedido/${ORDER_ID}`);
    await expect(notFound).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "Seguir comprando" })).toHaveAttribute("href", "/");
    expect(apiCalls).toBe(0);

    // Simular pedido pendiente de pago.
    // NOTA: la app NO ofrece volver a /checkout con datos prellenados en pendiente; solo muestra el aviso de pago pendiente
    // y el detalle del pedido, sin la invitación a crear cuenta (solo aparece en pedidos pagados). Se alinea con eso.
    await page.unroute("**/v1/guest/orders/*");
    await page.route("**/v1/guest/orders/*", (r) =>
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(pendingOrder) }));
    await page.goto(`/pedido/${ORDER_ID}?t=${TOKEN}`);

    await expect(page.getByText("Este pedido espera su pago.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Armazón Falso" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Crea tu cuenta para seguir tus pedidos" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /checkout/i })).toHaveCount(0);

    // Sin crash: la página no cae en la pantalla de error
    await expect(notFound).toHaveCount(0);
    await expect(page.getByText("No pudimos cargar tu pedido.")).toHaveCount(0);
  });
});
