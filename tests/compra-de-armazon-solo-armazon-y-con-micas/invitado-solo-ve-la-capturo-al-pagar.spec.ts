// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión). No se captura ninguna receta ni se escribe en el carrito.
// SPEC 29: capturar la graduación en el configurador es solo con sesión (se guarda en la cuenta). El invitado solo ve
// "La capturo al pagar" y la captura en el paso de receta del checkout; ya no se le manda al login desde la ficha.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Compra de armazon: solo armazon y con micas", () => {
  test("Sin sesion, el paso de receta solo ofrece La capturo al pagar", async ({ page }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    // 1. Anonimo. Con necesidad que requiere receta (si activa), llegar al paso de receta.
    await page.goto(`/armazones/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const abrir = page.getByRole("button", { name: "Elegir micas" });
    test.skip(await abrir.isDisabled(), "El color por defecto está agotado");
    await abrir.click();

    const panel = page.getByRole("dialog");
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();

    const conReceta = panel.locator("fieldset label").filter({ hasText: "Requiere receta de armazones." });
    test.skip(
      (await conReceta.count()) === 0,
      "Producción no tiene necesidades que requieran receta (paso de receta inexistente)",
    );
    await conReceta.first().click();
    await panel.getByRole("button", { name: "Continuar" }).click();

    // Paso de tratamiento (si lo hay): elegir el primero.
    if (await panel.getByRole("heading", { name: "Elige tu tratamiento" }).isVisible()) {
      await panel.locator("fieldset label").first().click();
      await panel.getByRole("button", { name: "Continuar" }).click();
    }
    await expect(panel.getByRole("heading", { name: "Ingresa tu receta" })).toBeVisible();

    // Solo una opción: "La capturo al pagar"; "Capturar mi graduación ahora" no se ofrece sin sesión.
    await expect(panel.locator("label").filter({ hasText: "Capturar mi graduación ahora" })).toHaveCount(0);
    const despues = panel.locator("label").filter({ hasText: "La capturo al pagar" });
    await expect(despues).toHaveCount(1);

    // Sin elegir, el aviso pide hacerlo y no se puede agregar al carrito.
    const agregar = panel.getByRole("button", { name: "Agregar al carrito" });
    await agregar.click();
    await expect(panel.getByRole("alert")).toHaveText("Elige cómo nos darás tu receta para continuar.");

    // Al elegirla (los radios son sr-only: clic en su label) no aparece formulario ni aviso de login.
    await despues.click();
    await expect(panel.getByText("Al pagar eliges una receta guardada o capturas tu graduación y distancia pupilar.")).toBeVisible();
    await expect(panel.getByRole("textbox", { name: "Poder (esfera)" })).toHaveCount(0);
    await expect(panel.getByRole("link", { name: "Inicia sesión" })).toHaveCount(0);
    await expect(panel.getByRole("alert")).toHaveCount(0);
    // Último paso: el botón queda habilitado (no se pulsa: no se escribe en el carrito).
    await expect(agregar).toBeEnabled();
  });
});
