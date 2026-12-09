// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión). Nunca se agrega nada al carrito: solo se recorre el panel.
test.use({ storageState: { cookies: [], origins: [] } });

const MXN = /\$[\d,]+\.\d{2}/;
const centavos = (s: string) => Math.round(parseFloat(s.replace(/[$,]/g, "")) * 100);

test.describe("Compra de armazon: solo armazon y con micas", () => {
  test("Configurador paso a paso: necesidad, tratamiento, receta", async ({ page }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    // 1. Anonimo. Abrir el panel de micas.
    await page.goto(`/armazones/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const abrir = page.getByRole("button", { name: "Elegir micas" });
    await expect(abrir).toBeVisible();
    test.skip(await abrir.isDisabled(), "El color por defecto está agotado");
    await abrir.click();

    const panel = page.getByRole("dialog");
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();

    // Primer paso: sin atrás, con barra de avance y botón cerrar.
    await expect(panel.getByRole("progressbar", { name: "Avance" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Paso anterior" })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Cerrar" })).toBeVisible();

    // Continuar sin elegir muestra el aviso.
    await panel.getByRole("button", { name: "Continuar" }).click();
    await expect(panel.getByRole("alert")).toHaveText("Elige una necesidad visual para continuar.");

    // Necesidades con tratamientos muestran "Desde $X"; las demás, el total exacto.
    const tarjetas = panel.locator("fieldset label");
    const conDesde = tarjetas.filter({ hasText: /Desde \$/ });
    test.skip(
      (await conDesde.count()) === 0,
      "Producción solo tiene necesidades sin tratamientos (Solo armazón y Sin graduación)",
    );
    await expect(conDesde.first().locator("strong").last()).toHaveText(/^Desde \$[\d,]+\.\d{2}$/);
    const sinDesde = tarjetas.filter({ hasNotText: /Desde \$/ });
    for (let i = 0; i < (await sinDesde.count()); i++) {
      await expect(sinDesde.nth(i).locator("strong").last()).toHaveText(/^\$[\d,]+\.\d{2}$/);
    }

    // Elegir una necesidad con tratamientos (los radios son sr-only: clic en su label).
    const necesidad = conDesde.first();
    const necesidadNombre = (await necesidad.locator("strong").first().innerText()).trim();
    await necesidad.click();

    // El resumen suma armazón + necesidad.
    const resumen = panel.locator("dl").first();
    await expect(resumen.getByText(/^Armazón /)).toBeVisible();
    await expect(resumen.getByText(necesidadNombre, { exact: true })).toBeVisible();
    const subtotal = panel.locator("p", { hasText: "Subtotal" }).locator("strong");
    await expect(subtotal).toHaveText(/^\$[\d,]+\.\d{2}$/);
    const sumaFilas = async () => {
      const valores = await resumen.locator("dd").allInnerTexts();
      return valores.reduce((acc, v) => acc + (MXN.test(v) ? centavos(v.replace("+", "")) : 0), 0);
    };
    expect(centavos(await subtotal.innerText())).toBe(await sumaFilas());

    // Paso 2: tratamiento. Ahora hay botón atrás y la barra avanza.
    await panel.getByRole("button", { name: "Continuar" }).click();
    await expect(panel.getByRole("heading", { name: "Elige tu tratamiento" })).toBeVisible();
    const progreso = panel.getByRole("progressbar", { name: "Avance" });
    await expect(progreso).toHaveAttribute("aria-valuenow", "2");
    await expect(panel.getByText(/^Paso 2 de \d$/)).toBeVisible();

    // Sin elegir tratamiento el aviso aparece. Si este es el último paso (sin receta), el botón es
    // "Agregar al carrito" en vez de "Continuar"; sin tratamiento no agrega nada.
    await panel.getByRole("button", { name: /^(Continuar|Agregar al carrito)$/ }).click();
    await expect(panel.getByRole("alert")).toHaveText("Elige un tratamiento para continuar.");

    // Cada tratamiento muestra "Gratis" o "+$X".
    const tratamientos = panel.locator("fieldset label");
    const nTrat = await tratamientos.count();
    expect(nTrat).toBeGreaterThan(0);
    for (let i = 0; i < nTrat; i++) {
      await expect(tratamientos.nth(i).locator("strong").last()).toHaveText(/^(Gratis|\+\$[\d,]+\.\d{2})$/);
    }

    // Elegir un tratamiento: el resumen suma armazón + necesidad + tratamiento.
    await tratamientos.first().click();
    await expect(resumen.locator("dt")).toHaveCount(3);
    expect(centavos(await subtotal.innerText())).toBe(await sumaFilas());

    // Atrás regresa al paso de necesidad conservando la selección.
    await panel.getByRole("button", { name: "Paso anterior" }).click();
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();
    await expect(panel.getByRole("progressbar", { name: "Avance" })).toHaveAttribute("aria-valuenow", "1");
    await expect(resumen.locator("dt")).toHaveCount(3);

    // Volver a avanzar. Si la necesidad pide receta, hay un tercer paso con "La capturo al pagar".
    await panel.getByRole("button", { name: "Continuar" }).click();
    await expect(panel.getByRole("heading", { name: "Elige tu tratamiento" })).toBeVisible();
    const pideReceta = (await panel.getByText(/^Paso 2 de 3$/).count()) > 0;
    if (pideReceta) {
      await panel.getByRole("button", { name: "Continuar" }).click();
      await expect(panel.getByRole("heading", { name: "Ingresa tu receta" })).toBeVisible();
      await expect(panel.getByText("Paso 3 de 3")).toBeVisible();

      // En el último paso el botón ya es "Agregar al carrito"; sin elegir cómo dar la receta solo muestra el aviso
      // (no llega a escribir en el carrito).
      await panel.getByRole("button", { name: "Agregar al carrito" }).click();
      await expect(panel.getByRole("alert")).toHaveText("Elige cómo nos darás tu receta para continuar.");

      // SPEC 29: sin sesión solo se ofrece "La capturo al pagar"; capturar la graduación aquí es solo con sesión.
      await expect(panel.locator("label").filter({ hasText: "Capturar mi graduación ahora" })).toHaveCount(0);
      await panel.locator("label").filter({ hasText: "La capturo al pagar" }).click();
      await expect(panel.getByText("Al pagar eliges una receta guardada o capturas tu graduación y distancia pupilar.")).toBeVisible();
      // Último paso: el botón ya es "Agregar al carrito" (no se pulsa: no se escribe en el carrito).
      await expect(panel.getByRole("button", { name: "Agregar al carrito" })).toBeEnabled();
      await expect(panel.getByRole("button", { name: "Continuar" })).toHaveCount(0);
    }

    // Cerrar el panel con el botón cerrar.
    await panel.getByRole("button", { name: "Cerrar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
