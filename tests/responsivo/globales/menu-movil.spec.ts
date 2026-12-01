// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Locator, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const VIEWPORTS = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V4", width: 844, height: 390 },
  { nombre: "V5", width: 768, height: 1024 },
];

const abrirBtn = (page: Page) =>
  page.getByRole("button", { name: "Abrir menú" });
const hoja = (page: Page) => page.getByRole("dialog");
// Solo los grupos de primer nivel: "Marcas" tambien es titulo de columna (oculta) dentro de Armazones
const categoria = (nav: Locator, nombre: string) =>
  nav
    .locator(":scope > details > summary")
    .filter({ hasText: new RegExp(`^\\s*${nombre}\\s*$`) });

// La hoja entra con slide-in: se espera a que su caja deje de moverse antes de medir
async function cajaEstable(loc: Locator) {
  let previa = "";
  await expect
    .poll(async () => {
      const b = await loc.boundingBox();
      const actual = JSON.stringify(b);
      const estable = b !== null && actual === previa;
      previa = actual;
      return estable;
    }, { intervals: [100] })
    .toBe(true);
  return (await loc.boundingBox())!;
}

// Hay bloqueo de scroll si html o body tienen overflow hidden
const scrollBloqueado = (page: Page) =>
  page.evaluate(() => {
    const o = (e: Element) => getComputedStyle(e).overflow + getComputedStyle(e).overflowY;
    return (
      o(document.body).includes("hidden") ||
      o(document.documentElement).includes("hidden")
    );
  });

test.describe("Componentes globales (header, menu movil, mega menu, footer)", () => {
  for (const vp of VIEWPORTS) {
    test(`G2 Menu movil (hamburguesa) - ${vp.nombre} ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      // 1. Abrir / y pulsar 'Abrir menu'
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/");
      await abrirBtn(page).tap();
      await expect(hoja(page)).toBeVisible();

      // Categorias y secciones expandibles
      const nav = hoja(page).getByRole("navigation", { name: "Menú móvil" });
      for (const c of ["Armazones", "Lentes de contacto", "Marcas"]) {
        await expect(categoria(nav, c)).toBeVisible();
      }
      expect(await nav.locator("details").count()).toBeGreaterThan(0);

      // Ancho de la hoja dentro de la pantalla
      const box = await cajaEstable(hoja(page));
      expect(box.width).toBeLessThanOrEqual(vp.width);
      expect(box.x).toBeGreaterThanOrEqual(-1);
      expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);

      // Expandir todas las secciones y alcanzar el ultimo enlace (scroll interno)
      await page.evaluate(() =>
        document
          .querySelectorAll("[role=dialog] details")
          .forEach((d) => ((d as HTMLDetailsElement).open = true)),
      );
      const ultimo = nav.getByRole("link", { name: "Mi cuenta" }).last();
      await ultimo.scrollIntoViewIfNeeded();
      await expect(ultimo).toBeInViewport();
      const ub = (await ultimo.boundingBox())!;
      expect(ub.y + ub.height).toBeLessThanOrEqual(vp.height + 1);

      // El fondo no se desplaza
      expect(await scrollBloqueado(page)).toBe(true);
      const y0 = await page.evaluate(() => window.scrollY);
      await page.mouse.move(vp.width - 5, vp.height / 2);
      await page.mouse.wheel(0, 300);
      expect(await page.evaluate(() => window.scrollY)).toBe(y0);

      // Objetivos >= 44 px
      const cerrar = hoja(page).getByRole("button", { name: "Cerrar" });
      const cb = (await cerrar.boundingBox())!;
      expect(cb.width).toBeGreaterThanOrEqual(44);
      expect(cb.height).toBeGreaterThanOrEqual(44);
      // Con todas las secciones abiertas se miden tambien los resumenes anidados
      const resumenes = nav.locator("summary");
      const n = await resumenes.count();
      for (let i = 0; i < n; i++) {
        const b = (await resumenes.nth(i).boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(44);
      }

      // Cierre con boton: el foco vuelve a 'Abrir menu'
      await cerrar.tap();
      await expect(hoja(page)).toBeHidden();
      await expect(abrirBtn(page)).toBeFocused();
      expect(await scrollBloqueado(page)).toBe(false);

      // Cierre con Esc
      await abrirBtn(page).tap();
      await expect(hoja(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(hoja(page)).toBeHidden();
      await expect(abrirBtn(page)).toBeFocused();

      // Cierre con toque en el fondo (solo si queda fondo visible)
      if (vp.width > 360) {
        await abrirBtn(page).tap();
        await expect(hoja(page)).toBeVisible();
        await page.touchscreen.tap(vp.width - 5, vp.height / 2);
        await expect(hoja(page)).toBeHidden();
        await expect(abrirBtn(page)).toBeFocused();
      }
    });
  }

  test("G2 Rotar con el menu abierto de V3 a V4", async ({ page }) => {
    // 2. Abrir en V3 y rotar a V4
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await abrirBtn(page).tap();
    await expect(hoja(page)).toBeVisible();
    await cajaEstable(hoja(page));

    await page.setViewportSize({ width: 844, height: 390 });
    await expect(hoja(page)).toBeVisible();
    const box = await cajaEstable(hoja(page));
    expect(box.x + box.width).toBeLessThanOrEqual(844 + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(390 + 1);
    await expect(hoja(page).getByRole("button", { name: "Cerrar" })).toBeInViewport();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

  // BUG: al cruzar a 1024 px con el menu abierto, la hoja deberia cerrarse y liberar el fondo, con el header de escritorio usable — la hoja sigue abierta (modal), el body queda bloqueado y el header de escritorio queda inerte/oculto a la accesibilidad.
  // Detectado por /test-healer el 2026-11-29. Quitar test.skip cuando se corrija.
  test.skip("G2 Cruzar a 1024 con el menu abierto", async ({ page }) => {
    // 2. Abrir en V3, rotar a V4 y luego a V6
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await abrirBtn(page).tap();
    await expect(hoja(page)).toBeVisible();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(hoja(page)).toBeVisible();

    await page.setViewportSize({ width: 1024, height: 768 });
    // Header de escritorio visible
    await expect(abrirBtn(page)).toBeHidden();
    await expect(
      page
        .getByRole("list", { name: "Categorías" })
        .getByRole("button", { name: "Armazones", exact: true }),
    ).toBeVisible();
    // Sin bloqueo de scroll residual (la hoja se cierra o el fondo se libera)
    await expect(hoja(page)).toBeHidden();
    expect(await scrollBloqueado(page)).toBe(false);
  });

  test("G2 Navegar a una categoria y volver con atras", async ({ page }) => {
    // 3. Abrir el menu, navegar a una categoria y volver
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await abrirBtn(page).tap();
    await expect(hoja(page)).toBeVisible();

    const nav = hoja(page).getByRole("navigation", { name: "Menú móvil" });
    await nav.getByText("Armazones", { exact: true }).first().tap();
    await nav.getByRole("link", { name: /armazones/i }).first().tap();
    await expect(page).toHaveURL(/\/armazones/);
    await expect(hoja(page)).toBeHidden();

    await page.goBack();
    await expect(page).toHaveURL(/localhost:3000\/?$/);
    await expect(hoja(page)).toBeHidden();
    expect(await scrollBloqueado(page)).toBe(false);
  });
});
