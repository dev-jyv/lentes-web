// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO en V3 (390x844)
test.use({
  storageState: { cookies: [], origins: [] },
  viewport: { width: 390, height: 844 },
  hasTouch: true,
});

const RUTAS = ["/", "/lentes", "/login", "/carrito"];

// Fuerza el 200% de fuente tras cargar (Tailwind v4 usa rem)
async function zoom200(page: Page) {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await page.waitForTimeout(300);
}

test.describe("Legales y errores", () => {
  for (const ruta of RUTAS) {
    test(`L2 Orientacion y zoom de texto - ${ruta}`, async ({ page }) => {
      // 1. Precondicion: ANONIMO. Forzar fuente 200% y recorrer la ruta
      await page.goto(ruta);
      await zoom200(page);

      // Sin scroll horizontal (WCAG 1.4.10)
      const sinScrollX = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(sinScrollX).toBe(true);

      // h1 visible
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

      // Header sticky: no cubre mas del 50% del alto
      const header = page.getByRole("banner").first();
      const hb = (await header.boundingBox())!;
      expect(hb.height).toBeLessThanOrEqual(844 * 0.5);

      // Accion clave: abrir y cerrar el menu hamburguesa
      const abrir = page.getByRole("button", { name: "Abrir menú" });
      await abrir.tap();
      const hoja = page.getByRole("dialog");
      await expect(hoja).toBeVisible();
      const cerrar = hoja.getByRole("button", { name: "Cerrar" });
      await expect(cerrar).toBeVisible();
      await cerrar.tap();
      await expect(hoja).toBeHidden();

      // En /login el boton de envio es visible tras hacer scroll
      if (ruta === "/login") {
        const enviar = page
          .locator("form")
          .first()
          .getByRole("button", { name: "Iniciar sesión" });
        await enviar.scrollIntoViewIfNeeded();
        await expect(enviar).toBeInViewport();
      }
    });
  }
});
