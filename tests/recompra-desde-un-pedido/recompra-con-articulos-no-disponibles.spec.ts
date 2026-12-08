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
  test("Recompra con articulos no disponibles", async ({ page }) => {
    // 1. Sesión. Reorder simulado con unavailable (out_of_stock, discontinued, not_reorderable).
    let reorderLlamadas = 0;
    await page.route(`**/me/orders/${ORDER_ID}`, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(pedidoSimulado) });
    });
    await page.route(`**/me/orders/${ORDER_ID}/reorder`, (route) => {
      reorderLlamadas++;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          added: 0,
          unavailable: [
            { product_name: "Producto agotado E2E", reason: "out_of_stock" },
            { product_name: "Producto descontinuado E2E", reason: "discontinued" },
            { product_name: "Micas a medida E2E", reason: "not_reorderable" },
          ],
        }),
      });
    });

    await page.goto(`/recompra/${ORDER_ID}`);
    await page.getByRole("button", { name: "Volver a pedir" }).click();

    // Alerta con cada motivo en español
    // Se filtra por texto: Next también expone un role="alert" (route announcer)
    const alerta = page.getByRole("alert").filter({ hasText: "Algunos artículos no se pudieron agregar:" });
    await expect(alerta).toBeVisible();
    await expect(alerta).toContainText("Algunos artículos no se pudieron agregar:");
    await expect(alerta.getByText("Producto agotado E2E: agotado")).toBeVisible();
    await expect(alerta.getByText("Producto descontinuado E2E: ya no se vende")).toBeVisible();
    await expect(
      alerta.getByText("Micas a medida E2E: las micas se fabrican a medida; elígelo de nuevo en su ficha"),
    ).toBeVisible();

    // Sin renglones agregados (`added` 0) solo se ofrece revisar el carrito; el botón de recompra se oculta
    await expect(alerta.getByRole("link", { name: "Revisar el carrito" })).toHaveAttribute("href", "/carrito");
    await expect(alerta.getByRole("link", { name: "Pagar lo disponible" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Volver a pedir" })).toHaveCount(0);

    // No se navega automáticamente
    await expect(page).toHaveURL(new RegExp(`/recompra/${ORDER_ID}$`));
    expect(reorderLlamadas).toBe(1);
  });
});
