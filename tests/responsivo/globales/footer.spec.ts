// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

// El quiebre sm del proyecto es 600 px (--breakpoint-sm en app/globals.css), no los 640 de
// Tailwind por defecto que supone el plan. 599/600 son los anchos de borde reales; 639/640 se
// conservan y ya usan el layout en fila.
const QUIEBRE_SM = 600;

const anchos = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "599", width: 599, height: 900 },
  { nombre: "600", width: 600, height: 900 },
  { nombre: "639", width: 639, height: 900 },
  { nombre: "640", width: 640, height: 900 },
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "V6", width: 1024, height: 768 },
];

const enlaces = [
  "Armazones",
  "Lentes de contacto",
  "Marcas",
  "Mi receta",
  "Mi cuenta",
  "Cambios y devoluciones",
];

test.describe("Componentes globales (header, menu movil, mega menu, footer)", () => {
  for (const vp of anchos) {
    test(`G5 Footer y enlaces en distintos anchos (${vp.nombre} ${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Precondicion: ANONIMO. Ir al final de /.
      await page.goto("/");
      const footer = page.getByRole("contentinfo");
      await footer.scrollIntoViewIfNeeded();
      await expect(footer).toBeVisible();

      const copyright = footer.getByText(/©/);
      const nav = footer.getByRole("navigation", { name: "Pie" });
      await expect(copyright).toBeVisible();
      const c = (await copyright.boundingBox())!;
      const n = (await nav.boundingBox())!;

      if (vp.width < QUIEBRE_SM) {
        // Bajo sm (600) el texto y la navegacion se apilan
        expect(n.y).toBeGreaterThanOrEqual(c.y + c.height - 1);
      } else {
        // Desde sm (600) pasan a fila: la navegacion queda a la derecha sin encimarse con el copyright
        expect(n.x).toBeGreaterThanOrEqual(c.x + c.width - 1);
        expect(n.y).toBeLessThan(c.y + c.height);
      }

      // Todos los enlaces con alto >= 40 px
      for (const nombre of enlaces) {
        const enlace = nav.getByRole("link", { name: nombre, exact: true });
        await expect(enlace).toBeVisible();
        const caja = (await enlace.boundingBox())!;
        expect(caja.height, `alto de "${nombre}"`).toBeGreaterThanOrEqual(40);
      }

      // Sin scroll horizontal
      const sinScroll = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(sinScroll).toBe(true);
    });
  }
});
