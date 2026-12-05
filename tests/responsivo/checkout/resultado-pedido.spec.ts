// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

const viewports = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V5", width: 768, height: 1024 },
];

async function sinScrollHorizontal(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

test.describe("Checkout y resultado", () => {
  test.describe("SESION (solo lectura)", () => {
    test.use({ hasTouch: true });

    for (const vp of viewports) {
      test(`X3 Resultado de pago y pedido (${vp.nombre} ${vp.width}px)`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const main = page.getByRole("main");

        // 1. Precondicion: SESION. Abrir /checkout/resultado.
        await page.goto("/checkout/resultado");
        await expect(main.getByText("No encontramos información del pago.")).toBeVisible();
        await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
        expect(await sinScrollHorizontal(page), "/checkout/resultado: scroll horizontal").toBe(true);

        // Abrir /pedido/123.
        await page.goto("/pedido/123");
        await expect(
          page.getByRole("heading", { level: 1, name: "No encontramos este pedido" }),
        ).toBeVisible();
        await expect(main.getByText("Revisa el enlace de tu correo")).toBeVisible();
        expect(await sinScrollHorizontal(page), "/pedido/123: scroll horizontal").toBe(true);

        // Enlace de salida visible, dentro del viewport y lleva al inicio
        const salida = main.getByRole("link", { name: "Seguir comprando" });
        await expect(salida).toBeVisible();
        await expect(salida).toHaveAttribute("href", "/");
        const caja = await salida.boundingBox();
        expect(caja, "caja del enlace de salida").not.toBeNull();
        expect(caja!.x, "enlace de salida: borde izquierdo").toBeGreaterThanOrEqual(0);
        expect(caja!.x + caja!.width, "enlace de salida: borde derecho").toBeLessThanOrEqual(vp.width);
      });

      test(`X3 Enlace de salida de /pedido/123 con objetivo tactil >= 44 px (${vp.nombre} ${vp.width}px)`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const main = page.getByRole("main");

        await page.goto("/pedido/123");
        await expect(
          page.getByRole("heading", { level: 1, name: "No encontramos este pedido" }),
        ).toBeVisible();

        // Enlace de salida con objetivo tactil >= 44 px
        const salida = main.getByRole("link", { name: "Seguir comprando" });
        await expect(salida).toBeVisible();
        const caja = await salida.boundingBox();
        expect(caja?.height ?? 0, "alto del enlace de salida").toBeGreaterThanOrEqual(44);
        expect(caja?.width ?? 0, "ancho del enlace de salida").toBeGreaterThanOrEqual(44);
      });
    }
  });

  test.describe("ANONIMO", () => {
    test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

    test("X3 Resultado de pago sin sesion redirige a login (V1 320px)", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });

      // 1. ANONIMO: /checkout/resultado redirige a /login?next=
      await page.goto("/checkout/resultado");
      await expect(page).toHaveURL(/\/login\?next=(%2F|\/)checkout(%2F|\/)resultado/);

      // La pagina de login cabe en V1
      expect(await sinScrollHorizontal(page), "login: scroll horizontal").toBe(true);
    });
  });
});
