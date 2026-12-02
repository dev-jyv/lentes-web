// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const viewports = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V4", width: 844, height: 390 },
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "V6", width: 1024, height: 768 },
];

// Columnas esperadas segun el codigo: grid-cols-2 y lg (1024) con 3 o 4 columnas
const rutas = [
  { ruta: "/lentes", lg: 3 },
  { ruta: "/armazones", lg: 3 },
  { ruta: "/marcas/acuvue", lg: 3 }, // marca de lentes: rejilla junto a la barra de filtros
  { ruta: "/marcas/karl-lagerfeld", lg: 4 }, // marca de armazones: rejilla a todo el ancho
  { ruta: "/buscar?q=bio", lg: 4 },
];

test.describe("Catalogo y marcas", () => {
  for (const vp of viewports) {
    test(`C2 Rejilla de tarjetas por ancho (${vp.nombre} ${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Precondicion: ANONIMO. Abrir /lentes, /armazones, /marcas/[slug] y /buscar?q=bio y contar columnas.
      for (const { ruta, lg } of rutas) {
        await page.goto(ruta);
        const tarjetas = page.locator(
          "main a[href^='/lentes/'], main a[href^='/armazones/']",
        );
        const hay = await tarjetas.first().isVisible().catch(() => false);
        if (!hay) {
          test.info().annotations.push({
            type: "sin-productos",
            description: `${ruta} sin tarjetas con los datos actuales`,
          });
          continue;
        }

        const datos = await page.evaluate(() => {
          const grids = [...document.querySelectorAll("main div")].filter(
            (d) =>
              getComputedStyle(d).display === "grid" &&
              d.querySelector(
                ":scope > div > a[href^='/lentes/'], :scope > div > a[href^='/armazones/']",
              ),
          );
          return grids.map((g) => {
            const cols = getComputedStyle(g).gridTemplateColumns
              .split(" ")
              .filter(Boolean).length;
            const items = [...g.children] as HTMLElement[];
            const filas = new Map<number, number[]>();
            for (const it of items) {
              const r = it.getBoundingClientRect();
              const k = Math.round(r.top + window.scrollY);
              filas.set(k, [...(filas.get(k) ?? []), Math.round(r.height)]);
            }
            const alturasIguales = [...filas.values()].every(
              (h) => Math.max(...h) - Math.min(...h) <= 1,
            );
            // Precio y corazon
            const detalles = items.slice(0, 8).map((it) => {
              const card = it.getBoundingClientRect();
              const precio = it.querySelector("strong");
              const span = precio?.parentElement as HTMLElement | null;
              const corazon = it.querySelector("button")!.getBoundingClientRect();
              const pr = span?.getBoundingClientRect();
              const lh = span ? parseFloat(getComputedStyle(span).lineHeight) || 20 : 20;
              const solape =
                !!pr &&
                corazon.left < pr.right &&
                corazon.right > pr.left &&
                corazon.top < pr.bottom &&
                corazon.bottom > pr.top;
              return {
                corazonW: corazon.width,
                corazonH: corazon.height,
                corazonDentro:
                  corazon.left >= card.left - 1 && corazon.right <= card.right + 1,
                solape,
                lineasPrecio: pr ? Math.round(pr.height / lh) : 1,
                tarjetaAncho: card.width,
              };
            });
            return { cols, alturasIguales, detalles };
          });
        });

        expect(datos.length, `${ruta}: debe haber una rejilla`).toBeGreaterThan(0);
        const esperado = vp.width >= 1024 ? lg : 2;
        for (const g of datos) {
          // Numero de columnas coherente con el ancho, nunca 0 ni 1
          expect(g.cols, `${ruta} columnas en ${vp.width}px`).toBe(esperado);
          // Tarjetas del mismo alto por fila
          expect(g.alturasIguales, `${ruta} alto desigual por fila`).toBe(true);
          for (const d of g.detalles) {
            // Corazon con area tactil >= 44 px y sin tapar el precio
            expect(d.corazonW).toBeGreaterThanOrEqual(44);
            expect(d.corazonH).toBeGreaterThanOrEqual(44);
            expect(d.corazonDentro).toBe(true);
            expect(d.solape, `${ruta}: corazon sobre el precio`).toBe(false);
            // Precio en una linea o con salto limpio (maximo 2 lineas)
            expect(d.lineasPrecio).toBeLessThanOrEqual(2);
          }
        }

        // Sin scroll horizontal
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
          `${ruta}: scroll horizontal`,
        ).toBe(true);
      }
    });
  }

  test("C2 Columnas crecientes con el ancho en /lentes", async ({ page }) => {
    // El numero de columnas nunca disminuye al ensanchar la ventana
    let previo = 0;
    for (const width of [320, 390, 768, 1023, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/lentes");
      const cols = await page.evaluate(() => {
        const g = [...document.querySelectorAll("main div")].find(
          (d) =>
            getComputedStyle(d).display === "grid" &&
            d.querySelector(":scope > div > a[href^='/lentes/']"),
        )!;
        return getComputedStyle(g).gridTemplateColumns.split(" ").length;
      });
      expect(cols).toBeGreaterThanOrEqual(2);
      expect(cols).toBeGreaterThanOrEqual(previo);
      previo = cols;
    }
  });
});
