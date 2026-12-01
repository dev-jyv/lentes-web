// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

// Viewport móvil fijado aquí para correr con --project=chromium.
test.use({ viewport: { width: 390, height: 844 } });

// Solo lectura: el carrito se simula con page.route (GET /cart); el real no se toca.
const CART_URL = /\/v1\/cart(\?.*)?$/;

const FRAME_CENTS = 150_000;
const LENSES_CENTS = 50_000;
const TREATMENT_CENTS = 20_000;
const TOTAL_CENTS = FRAME_CENTS + LENSES_CENTS + TREATMENT_CENTS;

const fakeCart = {
  frame_lead_time_days: 7,
  item_count: 1,
  subtotal_cents: TOTAL_CENTS,
  items: [
    {
      id: "00000000-0000-4000-8000-0000000000e2",
      variant_id: "00000000-0000-4000-8000-0000000000e3",
      sku: "E2E-FRAME",
      eye: "both",
      quantity: 1,
      unit_price_cents: TOTAL_CENTS,
      line_total_cents: TOTAL_CENTS,
      available: 5,
      on_demand: false,
      purchasable: true,
      category: "frame",
      lens_package: { id: "00000000-0000-4000-8000-0000000000e4", name: "Micas E2E monofocal", requires_prescription: false },
      frame_price_cents: FRAME_CENTS,
      package_price_cents: LENSES_CENTS,
      lens_treatment: { name: "Antirreflejante E2E", slug: "antirreflejante-e2e" },
      treatment_price_cents: TREATMENT_CENTS,
      product: { name: "Armazón E2E", slug: "armazon-e2e", brand: "E2E", image_url: null, requires_prescription: false },
      color: null,
      base_curve: null,
      diameter: null,
    },
  ],
};

test.describe("Checkout con sesion: ampliaciones", () => {
  test("Resumen colapsable en movil con desglose de micas", async ({ page }) => {
    await page.route(CART_URL, async (route) => {
      const origin = new URL(page.url() === "about:blank" ? (process.env.BASE_URL ?? "http://localhost:3000") : page.url()).origin;
      const cors = {
        "access-control-allow-origin": origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-headers": "authorization, content-type, x-cart-token",
        "access-control-allow-methods": "GET, OPTIONS",
      };
      const method = route.request().method();
      if (method === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (method !== "GET") return route.abort();
      await route.fulfill({
        status: 200,
        headers: { ...cors, "content-type": "application/json" },
        body: JSON.stringify(fakeCart),
      });
    });

    // 1. Proyecto mobile. Sesión con armazón y tratamiento (simulados). Abrir /checkout y tocar Ver resumen.
    await page.goto("/checkout");
    await expect(page.getByRole("heading", { level: 1, name: "Finalizar compra" })).toBeVisible();

    const toggle = page.locator("summary", { hasText: "Ver resumen" });
    const details = page.locator("details", { has: toggle });

    // El total está visible con el resumen cerrado.
    await expect(toggle).toBeVisible();
    await expect(toggle).toContainText(/\$\s?2,200\.00/);
    await expect(details).not.toHaveAttribute("open");

    await toggle.click();
    await expect(details).toHaveAttribute("open");

    // Abierto muestra armazón, necesidad (micas), tratamiento y subtotal.
    // Diferencia con el plan: hoy no hay líneas separadas de envío ni total; se muestra el subtotal
    // y la nota "Envío e impuestos se confirman en el pago" aplica al carrito. En el checkout la nota es priceNote.
    await expect(details.getByText("Armazón E2E")).toBeVisible();
    await expect(details.getByText("Micas E2E monofocal", { exact: false }).first()).toBeVisible();
    await expect(details.getByText("Antirreflejante E2E", { exact: false }).first()).toBeVisible();
    await expect(details.getByText(/Armazón \$1,500\.00 \+ micas \$500\.00 \+ Antirreflejante E2E \$200\.00/)).toBeVisible();
    await expect(details.getByText("Subtotal")).toBeVisible();
    // El total aparece dos veces: en el summary (text-lg) y en el subtotal del cuerpo (text-2xl).
    await expect(details.locator("strong.text-2xl", { hasText: /\$\s?2,200\.00/ })).toBeVisible();
    await expect(details.getByText(/el total final puede variar por envío/)).toBeVisible();

    // Sin scroll horizontal.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
