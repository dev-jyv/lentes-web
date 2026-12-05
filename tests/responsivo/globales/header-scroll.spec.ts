// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const viewports = [
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "V4", width: 844, height: 390 },
];

// Acumula los desplazamientos de diseño (CLS) desde que se llama
const iniciarCls = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((lista) => {
      for (const e of lista.getEntries()) {
        const ls = e as PerformanceEntry & {
          hadRecentInput: boolean;
          value: number;
        };
        if (!ls.hadRecentInput) w.__cls += ls.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });

test.describe("Componentes globales (header, menu movil, mega menu, footer)", () => {
  for (const { nombre, width, height } of viewports) {
    test(`G3 Header de dos filas: ocultar al bajar y reaparecer en tableta y celular - ${nombre}`, async ({
      page,
    }) => {
      // 1. Abrir /lentes, medir el header y la barra de categorias
      await page.setViewportSize({ width, height });
      await page.goto("/lentes");

      const header = page.getByRole("banner");
      const barra = page.getByRole("list", { name: "Categorías" });
      const buscador = header.getByRole("search");
      await expect(header).toBeVisible();

      const h0 = (await header.boundingBox())!;
      const main = page.getByRole("main");
      const y0 = (await main.boundingBox())!.y + (await page.evaluate(() => window.scrollY));
      // En menos de 1024 px la segunda fila no se muestra
      await expect(barra).toBeHidden();
      await expect(buscador).toBeVisible();

      await iniciarCls(page);

      // Scroll de 600 px hacia abajo con la rueda
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, 600);
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThan(300);
      await expect(barra).toBeHidden();
      // El header sticky sigue pegado arriba y el buscador accesible
      const h1 = (await header.boundingBox())!;
      expect(h1.y).toBeGreaterThanOrEqual(-1);
      expect(h1.y).toBeLessThanOrEqual(1);
      await expect(buscador).toBeVisible();

      // Scroll de 200 px hacia arriba
      await page.mouse.wheel(0, -200);
      await page.waitForTimeout(400);
      const h2 = (await header.boundingBox())!;
      expect(h2.y).toBeGreaterThanOrEqual(-1);
      await expect(buscador).toBeVisible();
      await expect(barra).toBeHidden();

      // El contenido no salta: la altura del header no cambia
      expect(Math.abs(h1.height - h0.height)).toBeLessThanOrEqual(1);
      expect(Math.abs(h2.height - h0.height)).toBeLessThanOrEqual(1);
      expect(y0).toBeGreaterThanOrEqual(h0.height - 1);

      // CLS < 0.1
      const cls = await page.evaluate(
        () => (window as unknown as { __cls: number }).__cls,
      );
      expect(cls).toBeLessThan(0.1);

      // Sin scroll horizontal
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);

      if (nombre === "V4") {
        // En altura 390 el header sticky no ocupa mas de ~35% de la pantalla
        expect(h0.height / height).toBeLessThanOrEqual(0.35);
        // El contenido principal es visible
        await page.evaluate(() => window.scrollTo(0, 0));
        await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
      }
    });
  }
});
