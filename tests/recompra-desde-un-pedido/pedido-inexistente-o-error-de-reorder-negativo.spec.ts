// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

const ORDER_MISSING = "00000000-0000-4000-8000-0000000404e2";
const ORDER_ID = "00000000-0000-4000-8000-000000000e2f";

const pedidoSimulado = {
  id: ORDER_ID,
  number: 987655,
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
      quantity: 1,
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
  test("Pedido inexistente o error de reorder (negativo)", async ({ page }) => {
    // 1. Sesión. /recompra/<id inexistente> (404 simulado); luego reorder con 500.
    await page.route(`**/me/orders/${ORDER_MISSING}`, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 404,
        contentType: "application/problem+json",
        body: JSON.stringify({ title: "Not Found", status: 404, detail: "Pedido no encontrado" }),
      });
    });

    await page.goto(`/recompra/${ORDER_MISSING}`);
    await expect(page.getByText("No encontramos este pedido.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ver catálogo" })).toHaveAttribute("href", "/lentes");
    await expect(page.getByRole("button", { name: "Agregar al carrito" })).toHaveCount(0);

    // Reorder con 500 (POST siempre interceptado)
    let reorderLlamadas = 0;
    await page.route(`**/me/orders/${ORDER_ID}`, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(pedidoSimulado) });
    });
    await page.route(`**/me/orders/${ORDER_ID}/reorder`, (route) => {
      reorderLlamadas++;
      return route.fulfill({
        status: 500,
        contentType: "application/problem+json",
        body: JSON.stringify({ title: "Internal Server Error", status: 500, detail: "Error simulado" }),
      });
    });

    await page.goto(`/recompra/${ORDER_ID}`);
    const boton = page.getByRole("button", { name: "Agregar al carrito" });
    await boton.click();

    await expect(page.getByText("No pudimos preparar tu carrito. Intenta de nuevo.")).toBeVisible();
    await expect(boton).toBeEnabled();
    await expect(page).toHaveURL(new RegExp(`/recompra/${ORDER_ID}$`));
    expect(reorderLlamadas).toBe(1);
  });
});
