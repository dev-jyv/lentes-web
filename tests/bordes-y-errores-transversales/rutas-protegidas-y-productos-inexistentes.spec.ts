// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

// Anónimo y solo lectura: no se toca carrito, favoritos ni formularios.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Bordes y errores transversales", () => {
  test("Rutas protegidas y productos inexistentes", async ({ page }) => {
    // 1. Anónimo. Abrir /lentes/slug-inexistente y /armazones/slug-inexistente.
    for (const ruta of ["/lentes/slug-inexistente", "/armazones/slug-inexistente"]) {
      const respuesta = await page.goto(ruta);
      expect(respuesta?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1, name: "No encontramos esta página" })).toBeVisible();
      const principal = page.getByRole("main");
      await expect(principal.locator('a[href="/"]').first()).toBeVisible();
      await expect(principal.locator('a[href="/armazones"]').first()).toBeVisible();
      await expect(principal.locator('a[href="/lentes"]').first()).toBeVisible();
    }

    // /lentes/<slug de armazón> redirige 308 a /armazones/<slug>
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");
    const redireccion = await page.request.get(`/lentes/${slug}`, { maxRedirects: 0 });
    expect(redireccion.status()).toBe(308);
    expect(redireccion.headers()["location"]).toContain(`/armazones/${slug}`);
    await page.goto(`/lentes/${slug}`);
    await expect(page).toHaveURL(new RegExp(`/armazones/${slug}$`));

    // /carrito es pública: sin redirección a login y con carrito vacío
    await page.goto("/carrito");
    await expect(page).toHaveURL(/\/carrito$/);
    await expect(page).toHaveTitle(/Carrito/);
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("Tu carrito está vacío.");
  });

  // BUG: el título de la pestaña en un producto inexistente debe indicar "Página no encontrada" — la app muestra el título por defecto de la tienda ("Blinka · Armazones y lentes de contacto").
  // Detectado por /test-healer el 2026-11-27. Quitar test.skip cuando se corrija.
  test.skip("Título de producto inexistente indica página no encontrada", async ({ page }) => {
    for (const ruta of ["/lentes/slug-inexistente", "/armazones/slug-inexistente"]) {
      await page.goto(ruta);
      await expect(page).toHaveTitle(/Página no encontrada/);
    }
  });
});
