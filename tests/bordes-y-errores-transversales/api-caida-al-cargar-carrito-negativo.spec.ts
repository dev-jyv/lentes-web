// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario anónimo: nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

// Solo se aborta lo que pide el navegador al carrito (GET /cart y POST /cart/items).
async function abortarCarrito(page: Page) {
  await page.route(/\/v1\/cart(\?.*)?$/, (route) => route.abort("failed"));
  await page.route(/\/v1\/cart\/items(\?.*)?$/, (route) => route.abort("failed"));
}

test.describe("Bordes y errores transversales", () => {
  test("API caida al cargar carrito (negativo): pagina /carrito", async ({ page }) => {
    // 1. Anónimo. Abortar GET /cart y POST /cart/items con route.abort.
    await abortarCarrito(page);

    // --- /carrito: error o reintento, sin página en blanco ---
    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    // React Query reintenta GET /cart antes de rendirse: se espera a que salga del esqueleto.
    const main = page.getByRole("main");
    await expect(main.getByText(/No pudimos|Reintentar|Intenta de nuevo/i).first()).toBeVisible({ timeout: 30_000 });
    await expect(main).not.toBeEmpty();
  });

  test("API caida al cargar carrito (negativo): drawer", async ({ page }) => {
    await abortarCarrito(page);

    // --- Drawer del carrito: mismo comportamiento ---
    await page.goto("/");
    await page.getByRole("banner").getByRole("button", { name: /^Carrito/ }).or(
      page.getByRole("banner").getByRole("link", { name: /^Carrito/ }),
    ).first().click();
    const drawer = page.getByRole("dialog", { name: "Tu carrito" });
    if (await drawer.isVisible().catch(() => false)) {
      await expect(drawer.getByText(/No pudimos|Reintentar|Intenta de nuevo/i).first()).toBeVisible({ timeout: 30_000 });
    }
  });

  test("API caida al cargar carrito (negativo): ficha", async ({ page }) => {
    const lensSlug = process.env.E2E_LENS_SLUG;
    test.skip(!lensSlug, "Falta E2E_LENS_SLUG");

    await abortarCarrito(page);

    // --- Ficha: aviso al fallar el agregar ---
    await page.goto(`/lentes/${lensSlug}`);
    const ficha = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const od = ficha.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = ficha.getByRole("group", { name: "Ojo izquierdo (OI)" });
    test.skip((await ficha.getByRole("combobox").count()) !== 4, "La ficha no es de graduación simple (esfera + cajas por ojo)");
    const esferaOd = od.getByRole("combobox").first();
    test.skip(await esferaOd.isDisabled(), "Lente sin esferas disponibles");
    await esferaOd.click();
    await page.getByRole("option").first().click();
    await ficha.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    await expect(oi.getByRole("combobox").first()).not.toContainText("Requerido");
    await ficha.getByRole("checkbox").check();
    await ficha.getByRole("button", { name: "Agregar al carrito" }).click();

    await expect(ficha.getByRole("alert").filter({ hasText: "No pudimos agregar al carrito" })).toBeVisible({ timeout: 15_000 });
    // No debe abrirse el drawer como si se hubiera agregado.
    await expect(page.getByRole("dialog", { name: "Tu carrito" })).toBeHidden();
  });
});
