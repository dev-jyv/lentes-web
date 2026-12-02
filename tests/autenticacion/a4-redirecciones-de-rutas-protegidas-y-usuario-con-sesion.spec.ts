// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

test.describe("Autenticacion", () => {
  test.describe("A4 Redirecciones de rutas protegidas (anonimo)", () => {
    // Sin cookies de sesión: se ignora el storageState del proyecto.
    test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

    const rutasProtegidas = ["/cuenta", "/cuenta/perfil", "/checkout/resultado", "/recompra/abc"];

    for (const ruta of rutasProtegidas) {
      test(`anonimo en ${ruta} va a /login?next=${ruta}`, async ({ page }) => {
        // 1. ANONIMO: abrir la ruta protegida
        await page.goto(ruta);

        // El proxy redirige a /login conservando la ruta en next (codificado o no)
        await expect(page).toHaveURL(/\/login\?next=/);
        const url = new URL(page.url());
        expect(url.pathname).toBe("/login");
        expect(url.searchParams.get("next")).toBe(ruta);
      });
    }
  });

  test.describe("A4 Redirecciones con sesion", () => {
    // Usa la sesión del proyecto chromium (storageState del setup).
    test.use({ viewport: { width: 1440, height: 900 } });

    // 1. SESION: abrir /login y /registro
    test("con sesion, /login y /registro redirigen a /cuenta", async ({ page }) => {
      await page.goto("/login");
      await expect(page).toHaveURL(/\/cuenta$/);

      await page.goto("/registro");
      await expect(page).toHaveURL(/\/cuenta$/);
    });
  });
});
