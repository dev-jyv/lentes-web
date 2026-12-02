// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

// Anónimo y escritorio 1440x900. No se toca carrito, favoritos ni formularios.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

// Comprueba que el 404 está traducido y con estilo de marca.
async function verificar404(page: Page, ruta: string) {
  const respuesta = await page.goto(ruta);
  expect(respuesta?.status()).toBe(404);

  // HAL-03: el 404 sale en inglés y sin estilo de marca; las aserciones son soft a propósito.
  await expect.soft(page.getByText("This page could not be found")).toHaveCount(0);
  await expect.soft(page.getByRole("banner")).toBeVisible();
  await expect.soft(page.getByRole("main").getByRole("link").first()).toBeVisible();
  await expect.soft(page.getByRole("main")).toContainText(/no (se )?encontr|no existe|404/i);
  await expect.soft(page.getByRole("main")).not.toContainText(/could not be found|not found/i);
  await expect.soft(page).not.toHaveTitle(/could not be found|not found/i);
}

test.describe("Ficha de producto", () => {
  test("P3 Slug inexistente y redireccion", async ({ page }) => {
    // 1. Abrir /lentes/no-existe-xyz, /armazones/no-existe-xyz y /lentes/{slug de armazón}.
    await verificar404(page, "/lentes/no-existe-xyz");
    await verificar404(page, "/armazones/no-existe-xyz");

    // Tomar el slug del primer armazón del listado
    await page.goto("/armazones");
    const enlace = page.getByRole("main").locator('a[href^="/armazones/"]').first();
    await expect(enlace).toBeVisible();
    const href = await enlace.getAttribute("href");
    expect(href).toMatch(/^\/armazones\/[^/?#]+/);
    const slug = href!.replace("/armazones/", "").split(/[?#]/)[0];

    // Redirección permanente sin seguirla
    const respuesta = await page.request.get(`/lentes/${slug}`, { maxRedirects: 0 });
    expect([301, 308]).toContain(respuesta.status());
    expect(respuesta.headers()["location"]).toContain(`/armazones/${slug}`);

    // Navegación real y URL final
    await page.goto(`/lentes/${slug}`);
    await expect(page).toHaveURL(new RegExp(`/armazones/${slug}$`));
  });
});
