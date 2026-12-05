// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const viewports = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "V6", width: 1024, height: 768 },
];

const marcasValidas = ["acuvue", "alcon", "coopervision", "karl-lagerfeld"];

async function sinScrollHorizontal(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
}

test.describe("Catalogo y marcas", () => {
  for (const vp of viewports) {
    test(`C3 Marcas (${vp.nombre} ${vp.width}px)`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Precondicion: ANONIMO. Abrir /marcas y una marca valida en V1, V5, V6.
      await page.goto("/marcas");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

      // Las marcas son botones de texto (sin logos): rejilla 2 columnas, 4 desde md (768)
      const lista = page.locator("main ul.grid");
      await expect(lista).toBeVisible();
      const enlaces = lista.locator("a[href^='/marcas/']");
      expect(await enlaces.count()).toBeGreaterThan(0);

      const datos = await lista.evaluate((ul) => {
        const cols = getComputedStyle(ul)
          .gridTemplateColumns.split(" ")
          .filter(Boolean).length;
        const items = [...ul.querySelectorAll("li > a")] as HTMLElement[];
        const filas = new Map<number, number[]>();
        for (const a of items) {
          const r = a.getBoundingClientRect();
          const k = Math.round(r.top + window.scrollY);
          filas.set(k, [...(filas.get(k) ?? []), Math.round(r.height)]);
        }
        const alturasIguales = [...filas.values()].every(
          (h) => Math.max(...h) - Math.min(...h) <= 1,
        );
        const dentro = items.every((a) => {
          const r = a.getBoundingClientRect();
          return r.left >= 0 && r.right <= window.innerWidth;
        });
        const altoMin = Math.min(...items.map((a) => a.getBoundingClientRect().height));
        return { cols, alturasIguales, dentro, altoMin };
      });
      expect(datos.cols, "columnas de /marcas").toBe(vp.width >= 768 ? 4 : 2);
      expect(datos.alturasIguales, "alto desigual por fila").toBe(true);
      expect(datos.dentro, "enlace fuera de la ventana").toBe(true);
      expect(datos.altoMin, "objetivo tactil").toBeGreaterThanOrEqual(44);
      expect(await sinScrollHorizontal(page), "/marcas: scroll horizontal").toBe(true);

      // Una marca valida: sin scroll horizontal y un solo h1
      for (const slug of marcasValidas) {
        await page.goto(`/marcas/${slug}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        expect(
          await sinScrollHorizontal(page),
          `/marcas/${slug}: scroll horizontal`,
        ).toBe(true);
      }

      // 404 en espanol sin desbordes (HAL-03 corregido)
      const resp = await page.goto("/marcas/no-existe-xyz");
      expect(resp?.status()).toBe(404);
      await expect(
        page.getByRole("heading", { level: 1, name: "No encontramos esta página" }),
      ).toBeVisible();
      await expect(page.getByText("Error 404")).toBeVisible();
      await expect(page.getByRole("link", { name: "Ir al inicio" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Ver armazones" })).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Ver lentes de contacto" }),
      ).toBeVisible();
      expect(await sinScrollHorizontal(page), "404: scroll horizontal").toBe(true);
    });
  }
});
