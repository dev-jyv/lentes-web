// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO, viewport móvil. Nunca se agrega nada al carrito: solo se recorre el panel.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });

test.describe("Compra de armazon: solo armazon y con micas", () => {
  test("Movil: panel a pantalla completa", async ({ page }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    const sinScrollHorizontal = async () => {
      const ancho = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      }));
      expect(ancho.scroll).toBeLessThanOrEqual(ancho.inner);
    };

    // 1. Proyecto mobile. Abrir panel y recorrer los pasos.
    await page.goto(`/armazones/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const abrir = page.getByRole("button", { name: "Elegir micas" });
    await expect(abrir).toBeVisible();
    test.skip(await abrir.isDisabled(), "El color por defecto está agotado");
    await abrir.click();

    const panel = page.getByRole("dialog");
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();

    // El panel ocupa la pantalla completa.
    const verificarPanel = async () => {
      // El panel entra con una transición de desplazamiento: se espera a que termine antes de medir.
      await expect
        .poll(async () => {
          const caja = await panel.boundingBox();
          return !!caja && caja.x <= 1 && caja.width >= 388 && caja.height >= 840;
        })
        .toBe(true);
    };

    // Agregar al carrito / Continuar visible dentro del viewport y sin tapar el resumen.
    const verificarBoton = async () => {
      const boton = panel.locator("button.w-full").last();
      await expect(boton).toBeVisible();
      const b = await boton.boundingBox();
      const r = await panel.locator("dl").first().boundingBox();
      expect(b).not.toBeNull();
      expect(r).not.toBeNull();
      expect(b!.y + b!.height).toBeLessThanOrEqual(844 + 1);
      expect(b!.y).toBeGreaterThanOrEqual(r!.y + r!.height - 1);
    };

    await verificarPanel();
    await verificarBoton();
    await sinScrollHorizontal();

    // Recorrer los pasos hasta el último, sin pulsar "Agregar al carrito".
    const tarjetas = panel.locator("fieldset label");
    await tarjetas.first().click();
    for (let paso = 0; paso < 4; paso++) {
      if ((await panel.getByRole("button", { name: "Agregar al carrito" }).count()) > 0) break;
      await panel.getByRole("button", { name: "Continuar" }).click();
      await expect(panel.getByRole("progressbar", { name: "Avance" })).toHaveAttribute(
        "aria-valuenow",
        String(paso + 2),
      );
      await verificarPanel();
      await verificarBoton();
      await sinScrollHorizontal();

      if (await panel.getByRole("heading", { name: "Ingresa tu receta" }).isVisible()) {
        await panel.locator("label").filter({ hasText: "La capturo al pagar" }).click();
      } else {
        await tarjetas.first().click();
      }
    }

    // Último paso: el botón es "Agregar al carrito", habilitado y visible (no se pulsa).
    const agregar = panel.getByRole("button", { name: "Agregar al carrito" });
    await expect(agregar).toBeEnabled();
    await expect(agregar).toBeInViewport();
    await verificarPanel();
    await verificarBoton();
    await sinScrollHorizontal();

    // Cerrar el panel.
    await panel.getByRole("button", { name: "Cerrar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
