// spec: specs/SPEC-30-precarga-y-ayudas-de-graduacion.md
// seed: tests/seed.spec.ts

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Ayudas de cada campo de la graduación (SPEC 30). Solo lectura: no se agrega nada al carrito.
test.use({ storageState: { cookies: [], origins: [] } });

const LENS = process.env.E2E_LENS_SLUG;

const AYUDAS = {
  "Poder (esfera)": "Poder: Qué tan borroso ves de lejos o de cerca.",
  Cilindro: "Cilindro: Cuánta deformación tiene tu ojo.",
  "Eje (Axis)": "Eje (Axis): La dirección de esa deformación.",
  Adición: "Adición: El aumento extra para ver de cerca (lentes multifocales).",
  Dominancia: "Dominancia (D o N): Qué ojo usa la graduación de lejos (D) y cuál la de cerca (N).",
  "Curva base": "Curva base (BC): Qué tan curvo es el lente para que se ajuste a tu ojo.",
  Diámetro: "Diámetro (DIA): El tamaño del lente.",
} as const;

test.describe("Ayudas de la graduación en la ficha de lentes de contacto", () => {
  test("Campos con nombre, Elige y botón i con su texto ligado al selector", async ({ page }) => {
    test.skip(!LENS, "Falta E2E_LENS_SLUG");
    await page.goto(`/lentes/${LENS}`);
    const od = page.getByRole("main").getByRole("group", { name: "Ojo derecho (OD)" });
    await expect(od).toBeVisible();

    // Poder (esfera) siempre está; el texto de ejemplo es "Elige".
    const esfera = od.getByRole("combobox").first();
    await expect(esfera).toContainText("Elige");

    // Cada botón "i" tiene nombre accesible y su texto queda ligado al selector con aria-describedby.
    // El producto solo muestra los campos que maneja; Poder (esfera) siempre está.
    const main = page.getByRole("main");
    await expect(main.getByRole("button", { name: "Qué es Poder (esfera)", exact: true }).first()).toBeVisible();
    for (const [campo, texto] of Object.entries(AYUDAS)) {
      const n = await main.getByRole("button", { name: `Qué es ${campo}`, exact: true }).count();
      if (!n) continue;
      const ayudas = main.locator("span.sr-only").filter({ hasText: texto });
      await expect(ayudas).toHaveCount(n);
      for (const id of await ayudas.evaluateAll((els) => els.map((e) => e.id))) {
        await expect(main.locator(`[aria-describedby~="${id}"]`), campo).toHaveCount(1);
      }
    }
    await expect(esfera).toHaveAccessibleDescription(AYUDAS["Poder (esfera)"]);
  });

  test("El tooltip se abre con cursor y teclado y se cierra con Escape", async ({ page }) => {
    test.skip(!LENS, "Falta E2E_LENS_SLUG");
    test.skip(test.info().project.name === "mobile", "Cursor y teclado se prueban en escritorio");
    await page.goto(`/lentes/${LENS}`);
    const boton = page.getByRole("main").getByRole("group", { name: "Ojo derecho (OD)" })
      .getByRole("button", { name: "Qué es Poder (esfera)", exact: true });
    const globo = page.getByText(AYUDAS["Poder (esfera)"], { exact: true }).and(page.locator(":not(.sr-only)"));

    // Cursor: abre al pasar y cierra al quitarlo. Se reintenta porque un hover anterior a la hidratación se pierde.
    await expect(async () => {
      await page.mouse.move(0, 0);
      await boton.hover();
      await expect(globo).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await page.mouse.move(0, 0);
    await expect(globo).toBeHidden();

    // Teclado: abre al enfocar el botón con Tab (requisito 4) y cierra con Escape.
    // Se parte del botón, se sale hacia atrás y se regresa con Tab, como lo haría quien navega con teclado.
    await boton.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(boton).not.toBeFocused();
    await page.keyboard.press("Tab");
    await expect(boton).toBeFocused();
    await expect(globo).toBeVisible();
    // Sin trampa de teclado: con el globo abierto, Tab sigue al selector y el globo se cierra.
    await page.keyboard.press("Tab");
    await expect(boton).not.toBeFocused();
    await expect(globo).toBeHidden();
    await page.keyboard.press("Shift+Tab");
    await expect(boton).toBeFocused();
    await expect(globo).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(globo).toBeHidden();
  });

  test("El tooltip se abre al tocarlo y se cierra al tocar fuera", async ({ page }) => {
    test.skip(!LENS, "Falta E2E_LENS_SLUG");
    test.skip(test.info().project.name !== "mobile", "El toque se prueba en celular");
    await page.goto(`/lentes/${LENS}`);
    const boton = page.getByRole("main").getByRole("group", { name: "Ojo derecho (OD)" })
      .getByRole("button", { name: "Qué es Poder (esfera)", exact: true });
    const globo = page.getByText(AYUDAS["Poder (esfera)"], { exact: true }).and(page.locator(":not(.sr-only)"));

    await boton.tap();
    await expect(globo).toBeVisible();
    await page.getByRole("heading", { level: 1 }).tap();
    await expect(globo).toBeHidden();
  });

  test("El selector con sus botones i y el globo abierto pasan axe sin fallas", async ({ page }) => {
    test.skip(!LENS, "Falta E2E_LENS_SLUG");
    test.skip(test.info().project.name === "mobile", "El escaneo se corre una vez, en escritorio");
    await page.goto(`/lentes/${LENS}`);
    const boton = page.getByRole("main").getByRole("group", { name: "Ojo derecho (OD)" })
      .getByRole("button", { name: "Qué es Poder (esfera)", exact: true });
    const globo = page.getByText(AYUDAS["Poder (esfera)"], { exact: true }).and(page.locator(":not(.sr-only)"));

    // Solo el formulario de graduación y el globo (que vive en un portal): el resto de la página no es de este spec.
    const scan = (p: Page) => new AxeBuilder({ page: p })
      .include("main form")
      .include("[data-side]")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const resumen = (r: Awaited<ReturnType<typeof scan>>) =>
      r.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`);

    // Cerrado.
    await expect(boton).toBeVisible();
    expect(resumen(await scan(page))).toEqual([]);

    // Abierto con el teclado.
    await expect(async () => {
      await page.mouse.move(0, 0);
      await boton.hover();
      await expect(globo).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await page.mouse.move(0, 0);
    await boton.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(globo).toBeVisible();
    expect(resumen(await scan(page))).toEqual([]);
  });
});
