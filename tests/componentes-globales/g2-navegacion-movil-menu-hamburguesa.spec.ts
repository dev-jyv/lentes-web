// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

test.use({
  storageState: { cookies: [], origins: [] },
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});

async function abrirMenu(page: Page) {
  await page.getByRole("button", { name: "Abrir menú" }).click();
  const hoja = page.locator('[data-slot="sheet-content"]');
  await expect(hoja).toBeVisible();
  return hoja;
}

test.describe("Componentes globales", () => {
  test("G2 Navegacion movil (menu hamburguesa)", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("header")).toBeVisible();

    // 1. Precondicion: ANONIMO, 390px. Abrir el menu hamburguesa.
    const boton = page.getByRole("button", { name: "Abrir menú" });
    await expect(boton).toBeVisible();
    const cajaBoton = await boton.boundingBox();
    expect.soft(cajaBoton!.height, "el botón hamburguesa mide >= 44px").toBeGreaterThanOrEqual(44);
    let hoja = await abrirMenu(page);
    await expect(hoja.getByText("Menú", { exact: true })).toBeVisible();

    // Expandir categorias: mismas etiquetas que la barra de escritorio (SPEC 06).
    const nav = hoja.getByRole("navigation", { name: "Menú móvil" });
    const etiquetasMovil = (await nav.locator(":scope > details > summary").allInnerTexts()).map((s) => s.trim());
    const etiquetasEscritorio = (
      await page.locator('ul[aria-label="Categorías"] > li').evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()))
    ).filter(Boolean);
    expect(etiquetasMovil.length).toBeGreaterThan(0);
    expect.soft(etiquetasMovil).toEqual(etiquetasEscritorio);

    // Expandir todas las categorias y sus columnas para forzar contenido largo.
    const resumenes = nav.locator("summary");
    const total = await resumenes.count();
    for (let i = 0; i < total; i++) {
      const resumen = resumenes.nth(i);
      if (await resumen.isVisible()) {
        const details = resumen.locator("xpath=..");
        if ((await details.getAttribute("open")) === null) await resumen.click();
      }
    }
    await expect(nav.locator("details[open]").first()).toBeVisible();

    // Scroll interno: el contenedor de la hoja tiene overflow-y auto/scroll y realmente desborda.
    const overflowY = await hoja.evaluate((el) => getComputedStyle(el).overflowY);
    expect.soft(["auto", "scroll"]).toContain(overflowY);
    const desborda = await hoja.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect.soft(desborda, "con todo expandido la hoja desborda y se desplaza internamente").toBe(true);
    await hoja.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    expect.soft(await hoja.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await hoja.evaluate((el) => el.scrollTo(0, 0));

    // El fondo no se desplaza: overflow hidden o scrollY sin cambios tras rueda.
    const bloqueo = await page.evaluate(() => ({
      html: getComputedStyle(document.documentElement).overflow,
      body: getComputedStyle(document.body).overflow,
    }));
    const scrollAntes = await page.evaluate(() => window.scrollY);
    await page.mouse.move(375, 600);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    const scrollDespues = await page.evaluate(() => window.scrollY);
    expect.soft(
      bloqueo.html === "hidden" || bloqueo.body === "hidden" || scrollDespues === scrollAntes,
      `fondo bloqueado (html=${bloqueo.html}, body=${bloqueo.body}, scrollY ${scrollAntes}->${scrollDespues})`,
    ).toBe(true);

    // Objetivos tactiles: enlaces y resumenes visibles >= 44px de alto.
    const objetivos = hoja.locator("summary:visible, a:visible");
    const n = await objetivos.count();
    const pequenos: string[] = [];
    for (let i = 0; i < n; i++) {
      const caja = await objetivos.nth(i).boundingBox();
      if (caja && caja.height < 43.5) pequenos.push(`${(await objetivos.nth(i).innerText()).trim()} (${Math.round(caja.height)}px)`);
    }
    expect.soft(pequenos, "enlaces/resumenes de la hoja con alto >= 44px").toEqual([]);

    // HAL-01: el boton X de la hoja usa size="icon-sm" (28px), por debajo de los 44px (40 con area ampliada).
    const cerrar = hoja.getByRole("button", { name: "Cerrar" });
    const cajaX = await cerrar.boundingBox();
    expect.soft(cajaX!.height, "HAL-01: el botón X mide 28px, debería ser >= 44px").toBeGreaterThanOrEqual(44);

    // Cierre con X.
    await cerrar.click();
    await expect(page.locator('[data-slot="sheet-content"]')).toHaveCount(0);

    // Cierre con Esc (reabriendo).
    hoja = await abrirMenu(page);
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-slot="sheet-content"]')).toHaveCount(0);
    await expect(boton).toBeFocused();

    // Cierre con clic en el fondo (zona fuera de la hoja de 22rem).
    hoja = await abrirMenu(page);
    await page.mouse.click(380, 500);
    await expect(page.locator('[data-slot="sheet-content"]')).toHaveCount(0);

    // Buscador de segunda fila: visible y usable (el detalle de sugerencias lo cubre B1).
    const buscador = page.locator("#buscar-movil");
    await expect(buscador).toBeVisible();
    await buscador.click();
    await buscador.fill("bio");
    await expect(buscador).toHaveValue("bio");
    const cajaBuscador = await buscador.boundingBox();
    expect.soft(cajaBuscador!.height).toBeGreaterThanOrEqual(40);
  });
});
