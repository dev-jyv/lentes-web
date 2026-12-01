// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const viewports = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V5", width: 768, height: 1024 },
];

// Cadena de 80 caracteres sin espacios (limite maximo valido de la pagina)
const larga = "x".repeat(80);

const sinScrollX = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe("Buscador (pagina /buscar)", () => {
  for (const vp of viewports) {
    test(`B1 Pagina /buscar con consulta larga: h1 y mensaje sin resultados (${vp.nombre} ${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Precondicion: ANONIMO. Abrir /buscar?q=<80 caracteres sin espacios>
      await page.goto(`/buscar?q=${encodeURIComponent(larga)}`);
      const h1Largo = page.getByRole("heading", { level: 1 });
      await expect(h1Largo).toHaveCount(1);
      await expect(h1Largo).toContainText(`Resultados para “${larga}”`);
      // La caja del h1 queda dentro del viewport
      const caja = await h1Largo.evaluate((el) => ({
        right: el.getBoundingClientRect().right,
        ancho: window.innerWidth,
      }));
      expect(caja.right, "h1 dentro del viewport").toBeLessThanOrEqual(caja.ancho);

      // Mensaje de sin resultados y enlaces de salida visibles
      await expect(page.getByText("No encontramos productos.")).toBeVisible();
      for (const nombre of ["Armazones", "Lentes de contacto"]) {
        await expect(page.getByRole("main").getByRole("link", { name: nombre })).toBeVisible();
      }
    });

    test(`B1 Pagina /buscar: la consulta larga hace salto de linea sin scroll horizontal (${vp.nombre} ${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      await page.goto(`/buscar?q=${encodeURIComponent(larga)}`);
      const h1Largo = page.getByRole("heading", { level: 1 });
      await expect(h1Largo).toContainText(`Resultados para “${larga}”`);
      // El h1 hace salto de linea: no desborda su contenedor ni genera scroll horizontal
      const caja = await h1Largo.evaluate((el) => ({
        scrollW: el.scrollWidth,
        clientW: el.clientWidth,
      }));
      expect(caja.scrollW, "h1 sin desborde interno").toBeLessThanOrEqual(caja.clientW);
      expect(await sinScrollX(page), "scroll horizontal con 80 caracteres").toBe(true);
    });

    test(`B1 Pagina /buscar: enlaces de salida con area tactil >= 44 px (${vp.nombre} ${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const q of [larga, "<script>"]) {
        await page.goto(`/buscar?q=${encodeURIComponent(q)}`);
        await expect(page.getByText("No encontramos productos.")).toBeVisible();
        for (const nombre of ["Armazones", "Lentes de contacto"]) {
          const enlace = page.getByRole("main").getByRole("link", { name: nombre });
          await expect(enlace).toBeVisible();
          const b = (await enlace.boundingBox())!;
          expect(b.height, `area tactil de "${nombre}"`).toBeGreaterThanOrEqual(44);
        }
      }
    });

    test(`B1 Pagina /buscar con caracteres especiales: se muestra literal y no se ejecuta (${vp.nombre} ${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // Bandera para detectar ejecucion de scripts inyectados y dialogos
      let dialogo = false;
      page.on("dialog", async (d) => {
        dialogo = true;
        await d.dismiss();
      });

      // Consulta con HTML: se muestra literal y no se ejecuta
      await page.goto(`/buscar?q=${encodeURIComponent("<script>")}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Resultados para “<script>”",
      );
      await expect(page.getByText("No encontramos productos.")).toBeVisible();
      for (const nombre of ["Armazones", "Lentes de contacto"]) {
        await expect(page.getByRole("main").getByRole("link", { name: nombre })).toBeVisible();
      }
      expect(await page.locator("main script").count(), "sin <script> inyectado").toBe(0);
      expect(dialogo, "no se abrio ningun dialogo").toBe(false);
      expect(await sinScrollX(page), "scroll horizontal con <script>").toBe(true);
    });
  }

  for (const vp of [
    { nombre: "V1", width: 320, height: 640 },
    { nombre: "V5", width: 768, height: 1024 },
    { nombre: "V6", width: 1024, height: 768 },
  ]) {
    test(`B1 Rejilla de /buscar?q=biofinity (${vp.nombre} ${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 2. Abrir /buscar?q=biofinity
      await page.goto(`/buscar?q=${encodeURIComponent("biofinity")}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Resultados para “biofinity”",
      );
      const tarjetas = page.locator("main a[href^='/lentes/'], main a[href^='/armazones/']");
      await expect(tarjetas.first()).toBeVisible();

      const datos = await page.evaluate(() => {
        const grid = [...document.querySelectorAll("main div")].find(
          (d) =>
            getComputedStyle(d).display === "grid" &&
            d.querySelector(
              ":scope > div > a[href^='/lentes/'], :scope > div > a[href^='/armazones/']",
            ),
        )!;
        const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length;
        const g = grid.getBoundingClientRect();
        const items = [...grid.children].map((c) => c.getBoundingClientRect());
        const minL = Math.min(...items.map((r) => r.left));
        const maxR = Math.max(...items.map((r) => r.right));
        return { cols, gLeft: g.left, gRight: g.right, minL, maxR, ancho: window.innerWidth };
      });

      // Mismas columnas que el catalogo: 2 hasta 1023 px y 4 desde lg
      expect(datos.cols).toBe(vp.width >= 1024 ? 4 : 2);
      // Sin hueco lateral: las tarjetas ocupan todo el ancho de la rejilla
      expect(Math.abs(datos.minL - datos.gLeft)).toBeLessThanOrEqual(1);
      expect(Math.abs(datos.gRight - datos.maxR), "hueco a la derecha").toBeLessThanOrEqual(1);
      // Sin desborde
      expect(datos.maxR).toBeLessThanOrEqual(datos.ancho);
      expect(await sinScrollX(page), "scroll horizontal").toBe(true);
    });
  }
});
