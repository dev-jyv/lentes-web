// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

const ORDER_ID = "00000000-0000-4000-8000-0000000000aa";

const order = {
  id: ORDER_ID,
  number: 42,
  status: "paid",
  subtotal_cents: 210000,
  shipping_cents: 0,
  discount_cents: 0,
  total_cents: 210000,
  created_at: "2026-01-15T18:00:00Z",
  paid_at: "2026-01-15T18:05:00Z",
  tracking_carrier: null,
  tracking_number: null,
  items: [
    {
      category: "frame",
      lens_package_name: "Paquete E2E Antirreflejante",
      lens_treatment: { name: "Filtro luz azul E2E", slug: "filtro-luz-azul-e2e" },
      treatment_price_cents: 35000,
      product_name: "Armazon E2E",
      brand_name: "Marca E2E",
      product_slug: "armazon-e2e",
      sku: "E2E-FRAME-1",
      eye: "both",
      quantity: 1,
      unit_price_cents: 120000,
      base_curve: null,
      diameter: null,
      color: "Negro",
    },
    {
      category: "contact_lens",
      lens_package_name: null,
      lens_treatment: null,
      treatment_price_cents: null,
      product_name: "Lente E2E",
      brand_name: "Marca E2E",
      product_slug: "lente-e2e",
      sku: "E2E-LENS-R",
      eye: "right",
      quantity: 2,
      unit_price_cents: 45000,
      sphere: -2.5,
      cylinder: -0.75,
      axis: 90,
      base_curve: 8.6,
      diameter: 14.2,
    },
    {
      category: "contact_lens",
      lens_package_name: null,
      lens_treatment: null,
      treatment_price_cents: null,
      product_name: "Lente E2E",
      brand_name: "Marca E2E",
      product_slug: "lente-e2e",
      sku: "E2E-LENS-L",
      eye: "left",
      quantity: 2,
      unit_price_cents: 45000,
      sphere: -3,
      base_curve: 8.6,
      diameter: 14.2,
    },
  ],
};

test.describe("Resultado de pago y pedido", () => {
  test("Detalle de pedido con sesion muestra desglose (ampliacion de pedidos.spec)", async ({ page }) => {
    // 1. Sesion. Respuesta simulada de GET /me/orders/{id} con linea de armazon con paquete y tratamiento y linea de lente por ojo.
    await page.route(`**/me/orders/${ORDER_ID}`, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(order) });
    });

    await page.goto(`/cuenta/pedidos/${ORDER_ID}`);

    // Folio formateado con orderFolio (LC-000042)
    await expect(page.getByRole("heading", { level: 1, name: "Pedido LC-000042" })).toBeVisible();

    const items = page.getByRole("region", { name: "Artículos" });
    await expect(page.getByRole("heading", { name: "Armazones" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Lentes de contacto" })).toBeVisible();

    // Necesidad y tratamiento del armazon
    await expect(items.getByText("Micas: Paquete E2E Antirreflejante")).toBeVisible();
    await expect(items.getByText(/Tratamiento: Filtro luz azul E2E \(\$350\.00\)/)).toBeVisible();
    await expect(items.getByText("1 × $1,200.00")).toBeVisible();

    // Lente por ojo
    await expect(items.getByText(/Ojo derecho \(OD\)/)).toBeVisible();
    await expect(items.getByText(/Ojo izquierdo \(OI\)/)).toBeVisible();
    await expect(items.getByText("2 × $450.00")).toHaveCount(2);

    // Importes
    const breakdown = page.getByRole("region", { name: "Importes" });
    await expect(breakdown.getByText("Subtotal")).toBeVisible();
    await expect(breakdown.getByText("Envío")).toBeVisible();
    await expect(breakdown.getByText("Gratis")).toBeVisible();
    await expect(breakdown.getByText("$2,100.00").first()).toBeVisible();
    await expect(breakdown.getByText("Total", { exact: true })).toBeVisible();

    // Pedido pagado con sesion: ofrece recompra (hay lentes)
    await expect(page.getByRole("link", { name: "Volver a pedir" })).toHaveAttribute("href", `/recompra/${ORDER_ID}`);
  });
});
