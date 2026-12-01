// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

// Anónimo. No se toca carrito, favoritos ni formularios.
test.use({ storageState: { cookies: [], origins: [] } });

// Comprueba que el 404 global está en español, con estilo de marca y salidas útiles.
async function verificar404(page: Page) {
  // 1. Abrir /ruta-inexistente.
  const respuesta = await page.goto("/ruta-inexistente");
  expect(respuesta?.status()).toBe(404);

  // HAL-03: hoy sale el 404 por defecto de Next en inglés; las aserciones son soft a propósito.
  await expect.soft(page.getByText("This page could not be found")).toHaveCount(0);
  await expect.soft(page.getByRole("banner")).toBeVisible();
  await expect.soft(page.getByRole("contentinfo")).toBeVisible();

  const principal = page.getByRole("main");
  await expect.soft(principal).toContainText(/no (se )?encontr|no existe|404/i);
  await expect.soft(principal).not.toContainText(/could not be found|not found/i);
  await expect.soft(principal.locator('a[href="/"]').first()).toBeVisible();
  await expect.soft(principal.locator('a[href^="/armazones"], a[href^="/lentes"]').first()).toBeVisible();

  // El título debe indicar que no se encontró la página y no ser solo el genérico del sitio.
  await expect.soft(page).not.toHaveTitle(/could not be found|not found/i);
  await expect.soft(page).toHaveTitle(/no (se )?encontr|no existe|404/i);
}

test.describe("Páginas legales y errores globales (escritorio)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("L2 404 global", async ({ page }) => {
    await verificar404(page);
  });
});

test.describe("Páginas legales y errores globales (móvil)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("L2 404 global", async ({ page }) => {
    await verificar404(page);
  });
});
