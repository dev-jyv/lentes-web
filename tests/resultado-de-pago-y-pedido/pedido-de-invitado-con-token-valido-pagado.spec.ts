// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

// El pedido de invitado se pide desde el navegador (GuestOrder, useQuery), así que page.route sí lo intercepta.
test.use({ storageState: { cookies: [], origins: [] } });

const ORDER_ID = "00000000-0000-4000-8000-000000000abc";
const TOKEN = "tok-falso-abc123";
const EMAIL = "invitada@example.test";

const order = {
  id: ORDER_ID, number: 777, status: "paid", subtotal_cents: 150000, shipping_cents: 0, discount_cents: 0, total_cents: 150000,
  created_at: "2026-11-18T12:00:00Z", paid_at: "2026-11-18T12:05:00Z", tracking_carrier: null, tracking_number: null,
  items: [{
    category: "frame", product_slug: "armazon-falso", product_name: "Armazón Falso", brand_name: "Marca Falsa", color: "Negro",
    quantity: 1, unit_price_cents: 150000, eye: null, lens_package_name: null, lens_treatment: null,
  }],
  shipping_address: { recipient: "Ana Prueba", street: "Calle Falsa", ext_number: "1", int_number: null, neighborhood: "Centro",
    city: "Ciudad de México", state: "Ciudad de México", postal_code: "06000", phone: "5500000000", references: null },
};

test.describe("Resultado de pago y pedido", () => {
  test("Pedido de invitado con token valido pagado", async ({ page }) => {
    // 1. Anonimo. Simular GET guest order pagado en /pedido/<id falso>?t=<token falso>.
    let tokenSent: string | undefined;
    await page.route("**/v1/guest/orders/*", (r) => {
      tokenSent = r.request().headers()["x-order-token"];
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(order) });
    });
    // El correo del borrador de invitado prellena el registro.
    await page.addInitScript((email) => {
      sessionStorage.setItem("guest-checkout", JSON.stringify({ contact: { email, first_name: "Ana", last_name: "Prueba", phone: "5500000000" } }));
    }, EMAIL);

    await page.goto(`/pedido/${ORDER_ID}?t=${TOKEN}`);

    // Se ve OrderDetail sin datos de receta
    await expect(page.getByRole("heading", { level: 1, name: /Pedido/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Armazón Falso" })).toBeVisible();
    await expect(page.getByText(/Esf |Cil |Eje /)).toHaveCount(0);
    expect(tokenSent).toBe(TOKEN);

    // Aparece "Crea tu cuenta para seguir tus pedidos" que abre /registro con correo prellenado
    await expect(page.getByRole("heading", { name: "Crea tu cuenta para seguir tus pedidos" })).toBeVisible();
    const cta = page.getByRole("link", { name: "Crear mi cuenta" });
    await expect(cta).toHaveAttribute("href", `/registro?email=${encodeURIComponent(EMAIL)}`);

    // Página con ph-no-capture y robots noindex; el token no sale en el título
    await expect(page.locator(".ph-no-capture")).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    expect(await page.title()).not.toContain(TOKEN);

    await cta.click();
    await expect(page).toHaveURL(new RegExp(`/registro\\?email=${encodeURIComponent(EMAIL).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  });
});
