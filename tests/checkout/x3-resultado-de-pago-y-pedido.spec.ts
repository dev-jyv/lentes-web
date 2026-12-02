// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

test.describe("Resultado de pago y pedido", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test.describe("ANONIMO", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("X3 Resultado de pago y pedido (anonimo)", async ({ page }) => {
      // 1. ANONIMO: abrir /checkout/resultado.
      await page.goto("/checkout/resultado");

      // Redirige a /login?next=/checkout/resultado (acepta ambas codificaciones).
      await expect(page).toHaveURL(/\/login\?next=(%2F|\/)checkout(%2F|\/)resultado/);
    });
  });

  test.describe("SESION", () => {
    test("X3 Resultado de pago y pedido (sesion)", async ({ page }) => {
      // 1. SESION: abrir /checkout/resultado.
      await page.goto("/checkout/resultado");
      const main = page.getByRole("main");

      // Estado vacío/error comprensible.
      await expect(main.getByText("No encontramos información del pago.")).toBeVisible();

      // HAL-10: /checkout/resultado no tiene h1 en el estado inicial.
      await expect.soft(main.getByRole("heading", { level: 1 })).toHaveCount(1);

      // 2. SESION: abrir /pedido/123.
      await page.goto("/pedido/123");
      await expect(page.getByRole("heading", { level: 1, name: "No encontramos este pedido" })).toBeVisible();
      await expect(main.getByText("Revisa el enlace de tu correo")).toBeVisible();

      // Enlace de salida en main hacia / , /cuenta/pedidos o un catálogo.
      const exit = main.getByRole("link", { name: "Seguir comprando" });
      await expect(exit).toBeVisible();
      await expect(exit).toHaveAttribute("href", /^\/($|cuenta\/pedidos|lentes|armazones)/);
    });
  });
});
