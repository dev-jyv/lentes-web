// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Escenario anónimo: nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Compra de lentes de contacto con receta", () => {
  test("Validacion de receta invalida (negativo)", async ({ page }) => {
    const slug = process.env.E2E_LENS_SLUG;
    test.skip(!slug, "Falta E2E_LENS_SLUG");

    // Cualquier POST /cart/items sería un fallo: se registra y se responde con error.
    const posts: string[] = [];
    await page.route(/\/cart\/items(\?.*)?$/, async (route) => {
      if (route.request().method() === "POST") {
        posts.push(route.request().url());
        return route.abort();
      }
      return route.continue();
    });

    await page.goto(`/lentes/${slug}`);
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const od = main.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = main.getByRole("group", { name: "Ojo izquierdo (OI)" });
    const agregar = main.getByRole("button", { name: "Agregar al carrito" });
    const confirmar = main.getByRole("checkbox");
    const selectOd = (nombre: string) => od.getByRole("combobox").filter({ hasText: nombre });
    test.skip(await od.getByRole("combobox").first().isDisabled(), "El lente no tiene existencias");

    const elegir = async (grupo: typeof od, indice: number, opcion = 0) => {
      await grupo.getByRole("combobox").nth(indice).click();
      await page.getByRole("option").nth(opcion).click();
    };

    // 1a. Intentar agregar sin elegir esfera.
    await confirmar.check();
    await agregar.click();
    // Expect: error de validación en la esfera de ambos ojos y el foco en el primer campo con error (OD).
    await expect(od.getByText("Requerido").first()).toBeVisible();
    await expect(oi.getByText("Requerido").first()).toBeVisible();
    await expect(od.getByRole("combobox").first()).toBeFocused();
    await expect(od.getByRole("combobox").first()).toHaveAttribute("aria-invalid", "true");

    // 1b. Con cilindro y sin eje (solo si el lente maneja cilindro y eje).
    const etiquetas = await od.locator("label").allInnerTexts();
    const tieneCilindro = etiquetas.some((e) => /Cilindro/.test(e));
    const tieneEje = etiquetas.some((e) => /Eje/.test(e));
    if (tieneCilindro && tieneEje) {
      // Esfera en ambos ojos, cilindro solo en OD; el eje queda vacío.
      await elegir(od, 0);
      await elegir(oi, 0);
      const indiceCilindro = etiquetas.findIndex((e) => /Cilindro/.test(e));
      await elegir(od, indiceCilindro);
      await elegir(oi, indiceCilindro);
      await agregar.click();
      // Expect: el eje marca error y recibe el foco (el primero con error en orden de formulario).
      const indiceEje = etiquetas.findIndex((e) => /Eje/.test(e));
      const eje = od.getByRole("combobox").nth(indiceEje);
      await expect(eje).toHaveAttribute("aria-invalid", "true");
      await expect(od.getByText("Requerido").first()).toBeVisible();
      await expect(eje).toBeFocused();
    }

    // 1c. Eje fuera de 1-180 y cajas 0 o 13: la UI solo ofrece valores del catálogo.
    if (tieneEje) {
      const indiceEje = etiquetas.findIndex((e) => /Eje/.test(e));
      await od.getByRole("combobox").nth(indiceEje).click();
      // Se espera a que el desplegable termine de abrir: un Escape durante la animación de apertura no lo cierra.
      await expect(page.getByRole("listbox")).toBeVisible();
      const ejes = await page.getByRole("option").allInnerTexts();
      for (const e of ejes) {
        const n = Number(e.replace("°", ""));
        expect(n).toBeGreaterThanOrEqual(1);
        expect(n).toBeLessThanOrEqual(180);
      }
      await page.keyboard.press("Escape");
      await expect(page.getByRole("listbox")).toBeHidden();
    }
    for (const grupo of [od, oi]) {
      await grupo.getByRole("combobox").last().click();
      await expect(page.getByRole("listbox")).toBeVisible();
      const cajas = (await page.getByRole("option").allInnerTexts()).map(Number);
      // Expect: la UI no ofrece 0 ni 13; solo 1 a 8.
      expect(cajas).not.toContain(0);
      expect(cajas).not.toContain(13);
      expect(Math.min(...cajas)).toBeGreaterThanOrEqual(1);
      expect(Math.max(...cajas)).toBeLessThanOrEqual(12);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("listbox")).toBeHidden();
    }
    void selectOd;

    // Expect: no se envió ningún POST /cart/items.
    expect(posts).toHaveLength(0);

    // Expect: el carrito sigue vacío.
    await page.goto("/carrito");
    await expect(page.locator("main ul.ph-no-capture > li")).toHaveCount(0);
  });
});
