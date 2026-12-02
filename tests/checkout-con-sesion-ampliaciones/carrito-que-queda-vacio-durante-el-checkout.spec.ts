// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

test.describe("Checkout con sesion: ampliaciones", () => {
  test("Carrito que queda vacio durante el checkout", async ({ page }) => {
    // GET /cart: la primera carga usa la respuesta real; tras vaciarlo se simula un carrito vacio.
    // No se toca el carrito real de la cuenta.
    let cartEmpty = false;
    await page.route(/\/v1\/cart$/, async (route) => {
      const req = route.request();
      if (req.method() !== "GET" || !cartEmpty) return route.continue();
      const origin = new URL(page.url()).origin;
      await route.fulfill({
        status: 200,
        headers: {
          "access-control-allow-origin": origin,
          "access-control-allow-credentials": "true",
          "content-type": "application/json",
        },
        body: JSON.stringify({ items: [], subtotal_cents: 0, item_count: 0, frame_lead_time_days: null }),
      });
    });
    // Seguridad: ningun checkout real ni navegacion a Mercado Pago.
    await page.route("**/v1/checkout", (route) => route.abort());
    await page.route(/mercadopago\.com/, (route) => route.abort());

    // 1. Sesion con item. Abrir /checkout, vaciar el carrito (simulado) y recargar.
    await page.goto("/checkout");
    await expect(page.getByRole("heading", { level: 1, name: "Finalizar compra" })).toBeVisible();
    const payButton = page.getByRole("button", { name: "Pagar con Mercado Pago" });
    const emptyText = page.getByText("Tu carrito está vacío.");
    await expect(payButton.or(emptyText)).toBeVisible();
    test.skip(await emptyText.isVisible(), "El carrito de la cuenta de prueba esta vacio: no hay item de partida");

    cartEmpty = true;
    await page.reload();

    // Estado vacio con enlaces a /armazones y /lentes
    const main = page.getByRole("main");
    await expect(emptyText).toBeVisible();
    await expect(main.getByRole("link", { name: "Ver armazones" })).toHaveAttribute("href", "/armazones");
    await expect(main.getByRole("link", { name: "Ver lentes de contacto" })).toHaveAttribute("href", "/lentes");

    // Pagar no esta disponible
    await expect(payButton).toHaveCount(0);
  });
});
