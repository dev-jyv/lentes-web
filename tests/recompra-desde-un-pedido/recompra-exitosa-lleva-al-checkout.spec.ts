// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

const ORDER_ID = "00000000-0000-4000-8000-000000000e2e";

const pedidoSimulado = {
  id: ORDER_ID,
  number: 987654,
  status: "delivered",
  items: [
    {
      category: "contact_lens",
      lens_package_name: null,
      lens_treatment: null,
      treatment_price_cents: null,
      product_name: "Lente de prueba E2E",
      brand_name: "Marca E2E",
      product_slug: "lente-de-prueba-e2e",
      sku: "E2E-LENS-1",
      eye: "right",
      quantity: 2,
      unit_price_cents: 45000,
      sphere: -2.75,
      cylinder: -0.5,
      axis: 90,
      addition: null,
      dominance: null,
      base_curve: 8.6,
      diameter: 14.2,
    },
  ],
};

test.describe("Recompra desde un pedido", () => {
  test("Recompra exitosa desde el enlace del correo lleva al checkout", async ({ page }) => {
    // 1. Sesión (R3, con respaldo). Interceptar GET /me/orders/{id} y POST /me/orders/{id}/reorder (200, unavailable vacío); abrir /recompra/<id falso>.
    let reorderLlamadas = 0;
    await page.route(`**/me/orders/${ORDER_ID}`, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(pedidoSimulado) });
    });
    await page.route(`**/me/orders/${ORDER_ID}/reorder`, (route) => {
      reorderLlamadas++;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ added: 1, unavailable: [] }) });
    });

    // El carrito tras la recompra solo trae lo del pedido: se va directo al pago (sin depender del carrito real).
    await page.route(/\/cart(\?.*)?$/, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], subtotal_cents: 0, item_count: 0, frame_lead_time_days: null, cart_token: null }) });
    });

    await page.goto(`/recompra/${ORDER_ID}`);

    // Lista artículos con precio anterior, ojo, cajas y graduación
    await expect(page.getByRole("heading", { level: 1, name: "Vuelve a pedir tus lentes" })).toBeVisible();
    await expect(page.getByText("Pedido LC-987654.")).toBeVisible();
    await expect(page.getByText("Lente de prueba E2E")).toBeVisible();
    await expect(page.getByText("Ojo derecho · 2 cajas")).toBeVisible();
    await expect(page.getByText(/Antes\s+\$450/)).toBeVisible();
    await expect(page.getByText("Esf -2.75 · Cil -0.50 · Eje 90°")).toBeVisible();

    // Un clic en "Volver a pedir" copia el pedido al carrito y lleva directo al pago
    const agregar = page.getByRole("button", { name: "Volver a pedir" });
    await expect(agregar).toBeEnabled();
    await agregar.click();
    await expect(page).toHaveURL(/\/checkout$/);

    // El carrito real no se modifica porque reorder está interceptado
    expect(reorderLlamadas).toBe(1);
  });
});
