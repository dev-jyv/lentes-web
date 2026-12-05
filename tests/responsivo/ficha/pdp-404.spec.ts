// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const viewports = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V5", width: 768, height: 1024 },
];

const rutas = ["/lentes/no-existe-xyz", "/armazones/no-existe-xyz"];

const botonesDeSalida = ["Ir al inicio", "Ver armazones", "Ver lentes de contacto"];

async function sinScrollHorizontal(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
}

test.describe("Ficha de producto y configurador de micas", () => {
  for (const vp of viewports) {
    test(`P4 Slug inexistente en tableta y celular (${vp.nombre} ${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Precondicion: ANONIMO. Abrir /lentes/no-existe-xyz y /armazones/no-existe-xyz en V1 y V5.
      for (const ruta of rutas) {
        const resp = await page.goto(ruta);
        expect(resp?.status(), `${ruta}: status`).toBe(404);

        // 404 en espanol con un solo h1
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await expect(
          page.getByRole("heading", { level: 1, name: "No encontramos esta página" }),
        ).toBeVisible();
        await expect(page.getByText("Error 404")).toBeVisible();

        // Botones de salida visibles (el tamano tactil se verifica en su propio test)
        for (const nombre of botonesDeSalida) {
          await expect(
            page.getByRole("main").getByRole("link", { name: nombre }),
            `${ruta}: "${nombre}" visible`,
          ).toBeVisible();
        }

        // Sin scroll horizontal
        expect(await sinScrollHorizontal(page), `${ruta}: scroll horizontal`).toBe(true);
      }
    });

    test(`P4 Botones de salida del 404 con area tactil >= 44 px (${vp.nombre} ${vp.width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const ruta of rutas) {
        const resp = await page.goto(ruta);
        expect(resp?.status(), `${ruta}: status`).toBe(404);

        // Botones de salida visibles y tactiles (>= 44 px)
        for (const nombre of botonesDeSalida) {
          const enlace = page.getByRole("main").getByRole("link", { name: nombre });
          await expect(enlace).toBeVisible();
          const caja = await enlace.boundingBox();
          expect(caja?.height ?? 0, `${ruta}: alto de "${nombre}"`).toBeGreaterThanOrEqual(44);
          expect(caja?.width ?? 0, `${ruta}: ancho de "${nombre}"`).toBeGreaterThanOrEqual(44);
        }
      }
    });
  }
});
