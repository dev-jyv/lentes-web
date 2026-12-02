// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión). Nunca se agrega nada al carrito: solo se recorre el panel.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Compra de armazon: solo armazon y con micas", () => {
  test("Navegacion atras y cierre del panel conserva o limpia estado", async ({ page }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    // Vigila que no se escriba nada en el carrito.
    const escrituras: string[] = [];
    page.on("request", (req) => {
      if (/\/cart/.test(req.url()) && req.method() !== "GET" && req.method() !== "OPTIONS") {
        escrituras.push(`${req.method()} ${req.url()}`);
      }
    });

    // 1. Anonimo. Abrir el panel de micas.
    await page.goto(`/armazones/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const abrir = page.getByRole("button", { name: "Elegir micas" });
    await expect(abrir).toBeVisible();
    test.skip(await abrir.isDisabled(), "El color por defecto está agotado");
    await abrir.click();

    const panel = page.getByRole("dialog");
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();

    const tarjetas = panel.locator("fieldset label");
    const conDesde = tarjetas.filter({ hasText: /Desde \$/ });
    test.skip(
      (await conDesde.count()) < 1,
      "Producción no tiene necesidades con tratamientos: no se puede probar la limpieza de tratamiento",
    );

    // Avanzar al paso 2 con una necesidad que tiene tratamientos (clic en el label: el radio es sr-only).
    const necesidadA = conDesde.first();
    const nombreA = (await necesidadA.locator("strong").first().innerText()).trim();
    await necesidadA.click();
    await panel.getByRole("button", { name: "Continuar" }).click();
    await expect(panel.getByRole("heading", { name: "Elige tu tratamiento" })).toBeVisible();

    // Elegir un tratamiento en el paso 2.
    const tratamientos = panel.locator("fieldset label");
    const nombreTrat = (await tratamientos.first().locator("strong").first().innerText()).trim();
    await tratamientos.first().click();
    const resumen = panel.locator("dl").first();
    await expect(resumen.locator("dt")).toHaveCount(3);

    // Volver al paso 1: la necesidad sigue elegida.
    await panel.getByRole("button", { name: "Paso anterior" }).click();
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();
    await expect(resumen.getByText(nombreA, { exact: true })).toBeVisible();

    // Cambiar la necesidad. Si hay otra con tratamientos distintos, el tratamiento no aplicable se limpia.
    const otras = tarjetas.filter({ hasNotText: nombreA });
    if ((await otras.count()) > 0) {
      const necesidadB = otras.first();
      const nombreB = (await necesidadB.locator("strong").first().innerText()).trim();
      await necesidadB.click();
      await expect(resumen.getByText(nombreB, { exact: true })).toBeVisible();
      await expect(resumen.getByText(nombreA, { exact: true })).toHaveCount(0);

      if (/Desde \$/.test(await necesidadB.innerText())) {
        await panel.getByRole("button", { name: "Continuar" }).click();
        await expect(panel.getByRole("heading", { name: "Elige tu tratamiento" })).toBeVisible();
        const nombresB = await tratamientos.locator("strong:first-child").allInnerTexts();
        if (!nombresB.map((n) => n.trim()).includes(nombreTrat)) {
          // El tratamiento previo no aplica: no queda ninguno elegido.
          await expect(panel.locator("fieldset input:checked")).toHaveCount(0);
        }
        await panel.getByRole("button", { name: "Paso anterior" }).click();
      } else {
        // Necesidad sin tratamientos: el resumen no conserva el tratamiento anterior.
        await expect(resumen.getByText(nombreTrat, { exact: true })).toHaveCount(0);
      }
    }

    // Cerrar con el botón X.
    await panel.getByRole("button", { name: "Cerrar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Reabrir: el panel vuelve al primer paso.
    await abrir.click();
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Paso anterior" })).toHaveCount(0);

    // Cerrar con Escape: el foco vuelve al botón "Elegir micas".
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(abrir).toBeFocused();

    // No se agregó nada al carrito.
    expect(escrituras, "No debe haber escrituras al carrito").toEqual([]);
  });
});
