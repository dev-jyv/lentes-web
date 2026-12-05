// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión). El carrito anónimo es propio del navegador de la prueba.
test.use({ storageState: { cookies: [], origins: [] } });

const centavos = (s: string) => Math.round(parseFloat(s.replace(/[^\d.]/g, "")) * 100);

test.describe("Compra de armazon: solo armazon y con micas", () => {
  test("Sin graduacion (none) agrega sin receta", async ({ page }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    // 1. Anonimo. Elegir necesidad Sin graduacion y agregar.
    await page.goto(`/armazones/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const abrir = page.getByRole("button", { name: "Elegir micas" });
    await expect(abrir).toBeVisible();
    test.skip(await abrir.isDisabled(), "El color por defecto está agotado");
    await abrir.click();

    const panel = page.getByRole("dialog");
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();

    // Los radios son sr-only: clic en la tarjeta (label), no en el radio.
    const sinGrad = panel.locator("label").filter({ hasText: "Sin graduación" }).filter({ hasNotText: "Solo armazón" });
    test.skip((await sinGrad.count()) === 0, 'El armazón no tiene la necesidad "Sin graduación" activa');
    await sinGrad.first().click();

    const resumen = panel.locator("dl").first();
    const subtotal = panel.locator("p", { hasText: "Subtotal" }).locator("strong");
    await expect(resumen.getByText(/^Armazón /)).toBeVisible();

    // Si hay tratamientos aplicables, el paso 2 aparece y es obligatorio.
    await panel.getByRole("button", { name: "Continuar" }).click();
    const hayTratamiento = (await panel.getByRole("heading", { name: "Elige tu tratamiento" }).count()) > 0;
    let tratamiento = "";
    if (hayTratamiento) {
      await expect(panel.getByText("Paso 2 de 2")).toBeVisible();
      // Receta no aplica a Sin graduación.
      await expect(panel.getByRole("heading", { name: "Ingresa tu receta" })).toHaveCount(0);

      // Obligatorio: no se puede agregar sin elegir.
      await panel.getByRole("button", { name: "Agregar al carrito" }).click();
      await expect(panel.getByRole("alert")).toHaveText("Elige un tratamiento para continuar.");

      // Elegir un tratamiento (preferir uno de pago para comprobar la suma).
      const opciones = panel.locator("fieldset label");
      const pago = opciones.filter({ hasText: /\+\$[\d,]+\.\d{2}/ });
      const elegido = (await pago.count()) > 0 ? pago.first() : opciones.first();
      tratamiento = (await elegido.locator("strong").first().innerText()).trim();
      await elegido.click();
      await expect(resumen.getByText(tratamiento, { exact: true })).toBeVisible();
    }

    // Total = armazón + paquete + tratamiento (suma de las filas del resumen).
    const valores = await resumen.locator("dd").allInnerTexts();
    const suma = valores.reduce((acc, v) => acc + (/\$[\d,]+\.\d{2}/.test(v) ? centavos(v) : 0), 0);
    const total = await subtotal.innerText();
    expect(centavos(total)).toBe(suma);

    // Agregar: se cierra el panel y abre el drawer del carrito.
    await panel.getByRole("button", { name: "Agregar al carrito" }).click();
    const drawer = page.getByRole("dialog", { name: "Tu carrito" });
    await expect(drawer).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("dialog", { name: "Elige tu necesidad visual" })).toHaveCount(0);

    // La línea muestra necesidad y tratamiento, sin receta.
    await expect(drawer.getByText(/Sin graduación/).first()).toBeVisible();
    if (tratamiento) await expect(drawer.getByText(tratamiento).first()).toBeVisible();
    await expect(drawer.getByText(/receta/i)).toHaveCount(0);
    await expect(drawer.getByText(total).first()).toBeVisible();
  });
});
