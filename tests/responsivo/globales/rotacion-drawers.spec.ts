// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO con tactil
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const V3 = { width: 390, height: 844 };
const V4 = { width: 844, height: 390 };
const V5 = { width: 768, height: 1024 };

const hoja = (page: Page) => page.getByRole("dialog");

const bloqueado = (page: Page) =>
  page.evaluate(
    () =>
      getComputedStyle(document.body).overflow.includes("hidden") ||
      getComputedStyle(document.documentElement).overflow.includes("hidden"),
  );

test.describe("Componentes globales (header, menu movil, mega menu, footer)", () => {
  test("G6 Rotacion con el carrito abierto (V3 -> V4 -> V5)", async ({ page }) => {
    // 1. Abrir el carrito (drawer) en V3 y rotar a V4, luego a V5
    await page.setViewportSize(V3);
    await page.goto("/");
    await page.getByRole("button", { name: /Carrito/ }).tap();
    await expect(hoja(page)).toBeVisible();

    for (const vp of [V3, V4, V5]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(400);
      await expect(hoja(page)).toBeVisible();

      // El drawer sigue dentro del viewport
      const box = (await hoja(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(-1);
      expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
      expect(box.width).toBeLessThanOrEqual(vp.width);
      expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);

      // Boton de cierre visible
      await expect(hoja(page).getByRole("button", { name: "Cerrar" })).toBeInViewport();

      // Fondo atenuado y sin scroll del body detras
      const fondo = await page
        .locator("[data-slot=sheet-overlay]")
        .evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(fondo).not.toMatch(/, 0\)$|\/ 0\)$/);
      expect(await bloqueado(page)).toBe(true);
      const y0 = await page.evaluate(() => window.scrollY);
      await page.mouse.move(5, vp.height / 2);
      await page.mouse.wheel(0, 300);
      expect(await page.evaluate(() => window.scrollY)).toBe(y0);

      // Sin scroll horizontal
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    }

    // El contenido interno conserva su scroll (el drawer no desborda la pantalla)
    const interno = await hoja(page).evaluate((el) => {
      const h = el.getBoundingClientRect().height;
      return h <= window.innerHeight + 1;
    });
    expect(interno).toBe(true);

    // Cierra con el boton
    await hoja(page).getByRole("button", { name: "Cerrar" }).tap();
    await expect(hoja(page)).toBeHidden();
    expect(await bloqueado(page)).toBe(false);
  });

  test("G6 Cuenta sin sesion: en movil es un enlace, no abre hoja", async ({ page }) => {
    // 2. Repetir con la hoja de cuenta (adaptado: ANONIMO bajo lg es un enlace a /login)
    await page.setViewportSize(V3);
    await page.goto("/");
    for (const vp of [V3, V4, V5]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(200);
      const enlace = page.getByRole("link", { name: "Iniciar sesión" }).first();
      await expect(enlace).toBeVisible();
      await expect(enlace).toHaveAttribute("href", "/login");
      await expect(hoja(page)).toHaveCount(0);
    }
  });

  test("G6 Favoritos sin sesion (popover) tras rotar", async ({ page }) => {
    // 3. Repetir con favoritos (adaptado: es un popover, no una hoja)
    await page.setViewportSize(V3);
    await page.goto("/");
    const boton = page.getByRole("button", { name: /Favoritos/ });
    await boton.tap();
    await expect(page.getByText("Favoritos").first()).toBeVisible();

    for (const vp of [V4, V5]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(400);
      // Si el popover se cerro al rotar, se vuelve a abrir
      const popup = page.locator("[data-slot], [role=dialog]").filter({ hasText: "Aún no" });
      if (!(await popup.first().isVisible().catch(() => false))) {
        await boton.tap();
      }
      const caja = page.getByRole("dialog");
      if (await caja.count()) {
        const box = (await caja.first().boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
        expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    }
  });
});
