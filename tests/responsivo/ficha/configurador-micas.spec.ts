// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO (el carrito anonimo es aceptable; nunca se llega a "Agregar al carrito")
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const slug = process.env.E2E_FRAME_SLUG || "karl-lagerfeld-kl6241";

const anchos = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V4", width: 844, height: 390 },
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "V6", width: 1024, height: 768 },
];

// Abre la ficha y el configurador; devuelve el dialogo
async function abrirConfigurador(page: Page) {
  await page.goto(`/armazones/${slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const boton = page.getByRole("button", { name: "Elegir micas" });
  await boton.scrollIntoViewIfNeeded();
  await boton.click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo).toBeVisible();
  return dialogo;
}

// El contenedor cabe en el viewport (se espera a que termine la animacion de entrada)
async function esperarQueCabe(page: Page) {
  await expect
    .poll(async () => {
      const caja = await page.getByRole("dialog").boundingBox();
      if (!caja) return false;
      const { w, h } = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
      return caja.x >= -1 && caja.x + caja.width <= w + 1 && caja.y >= -1 && caja.y + caja.height <= h + 1;
    })
    .toBe(true);
}

// Siguiente/Atras (boton primario del pie) visible dentro del viewport
async function pieVisible(page: Page, nombre: string | RegExp) {
  const boton = page.getByRole("dialog").getByRole("button", { name: nombre });
  await expect(boton).toBeVisible();
  await expect(boton).toBeInViewport({ ratio: 1 });
}

const sinScrollHorizontal = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe("Ficha de producto y configurador de micas", () => {
  for (const vp of anchos) {
    test(`P3 Configurador de micas por pasos (hoja/dialogo) en celular y tableta (${vp.nombre} ${vp.width}x${vp.height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Precondicion: ANONIMO. Abrir Elegir micas
      const dialogo = await abrirConfigurador(page);
      await esperarQueCabe(page);
      await expect(dialogo.getByText("Paso 1 de 2")).toBeVisible();
      await expect(dialogo.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();
      await pieVisible(page, "Continuar");

      // El contenido del paso tiene scroll interno (contenedor con overflow-y auto) y el cuerpo no scrollea detras
      const interno = await dialogo.evaluate((el) => {
        const zona = Array.from(el.querySelectorAll<HTMLElement>("div")).find(
          (d) => getComputedStyle(d).overflowY === "auto",
        );
        return !!zona;
      });
      expect(interno).toBe(true);
      const bloqueo = await page.evaluate(() =>
        [document.documentElement, document.body].some((e) => getComputedStyle(e).overflow === "hidden"),
      );
      expect(bloqueo).toBe(true);
      expect(await sinScrollHorizontal(page)).toBe(true);

      // El indicador de pasos no se rompe: el texto cabe dentro del dialogo y el progressbar esta presente
      await expect(dialogo.getByRole("progressbar", { name: "Avance" })).toBeVisible();
      const cajaPaso = (await dialogo.getByText("Paso 1 de 2").boundingBox())!;
      const cajaDialogo = (await dialogo.boundingBox())!;
      expect(cajaPaso.x).toBeGreaterThanOrEqual(cajaDialogo.x - 1);
      expect(cajaPaso.x + cajaPaso.width).toBeLessThanOrEqual(cajaDialogo.x + cajaDialogo.width + 1);

      // Los precios por opcion en MXN no se truncan (el texto no desborda su caja)
      const precios = dialogo.locator("label > strong:last-child");
      expect(await precios.count()).toBeGreaterThan(1);
      for (let i = 0; i < (await precios.count()); i++) {
        const p = precios.nth(i);
        await expect(p).toContainText(/\$[\d,]+\.\d{2}/);
        expect(await p.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        const c = (await p.boundingBox())!;
        expect(c.x + c.width).toBeLessThanOrEqual(vp.width + 1);
      }

      // Elegir "Sin graduación": el total se actualiza al cambiar de paso y el resumen lista la necesidad
      await dialogo.getByText("Sin graduación", { exact: true }).click();
      await dialogo.getByRole("button", { name: "Continuar" }).click();
      await expect(dialogo.getByText("Paso 2 de 2")).toBeVisible();
      await expect(dialogo.getByRole("heading", { name: "Elige tu tratamiento" })).toBeVisible();
      await expect(dialogo.getByText("Incluido")).toBeVisible();
      await esperarQueCabe(page);
      // Ultimo paso: el boton primario es Agregar al carrito (no se pulsa) y sigue visible
      await pieVisible(page, "Agregar al carrito");

      // Elegir un tratamiento con costo actualiza el subtotal
      const subtotalAntes = await dialogo.locator("p:has-text('Subtotal') strong").innerText();
      await dialogo.getByText("Luz azul", { exact: true }).click();
      await expect(dialogo.locator("p:has-text('Subtotal') strong")).not.toHaveText(subtotalAntes);
      await pieVisible(page, "Agregar al carrito");

      // Atras (icono "Paso anterior" en la cabecera, solo desde el paso 2) funciona y conserva la seleccion
      await dialogo.getByRole("button", { name: "Paso anterior" }).click();
      await expect(dialogo.getByText("Paso 1 de 2")).toBeVisible();
      await expect(dialogo.getByRole("radio", { name: /^Sin graduación/ })).toBeChecked();
      await pieVisible(page, "Continuar");

      // El foco queda atrapado dentro del dialogo al tabular
      // Al dar la vuelta, Base UI pasa un instante por un "focus guard" fuera del dialogo y luego regresa
      // el foco adentro; por eso se espera a que el foco se asiente tras cada Tab en vez de leerlo al instante.
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Tab");
        await expect
          .poll(() => page.evaluate(() => !!document.activeElement?.closest("[role=dialog]")))
          .toBe(true);
      }

      // Esc cierra y el foco vuelve al boton Elegir micas
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(page.getByRole("button", { name: "Elegir micas" })).toBeFocused();

      // El boton Cerrar tambien cierra
      await page.getByRole("button", { name: "Elegir micas" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.getByRole("dialog").getByRole("button", { name: "Cerrar" }).click();
      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(page.getByRole("button", { name: "Elegir micas" })).toBeFocused();
      expect(await sinScrollHorizontal(page)).toBe(true);
    });
  }

  test("P3 Configurador de micas con teclado virtual simulado (390x450)", async ({ page }) => {
    // Viewport reducido en alto para simular el teclado virtual abierto
    await page.setViewportSize({ width: 390, height: 450 });
    const dialogo = await abrirConfigurador(page);
    await esperarQueCabe(page);
    await pieVisible(page, "Continuar");

    await dialogo.getByText("Sin graduación", { exact: true }).click();
    await dialogo.getByRole("button", { name: "Continuar" }).click();
    await expect(dialogo.getByText("Paso 2 de 2")).toBeVisible();
    await esperarQueCabe(page);
    await pieVisible(page, "Agregar al carrito");
    // Atras es el icono "Paso anterior" de la cabecera
    await expect(dialogo.getByRole("button", { name: "Paso anterior" })).toBeInViewport();
  });

  test("P3 Rotar V3 -> V4 -> V5 con el configurador abierto conserva paso y selecciones", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const dialogo = await abrirConfigurador(page);
    await dialogo.getByText("Sin graduación", { exact: true }).click();
    await dialogo.getByRole("button", { name: "Continuar" }).click();

    // 2. Paso intermedio (tratamiento) con una seleccion hecha
    await dialogo.getByText("Luz azul", { exact: true }).click();
    const subtotal = await dialogo.locator("p:has-text('Subtotal') strong").innerText();

    for (const vp of [anchos[2], anchos[3]]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(page.getByRole("dialog")).toBeVisible();
      await esperarQueCabe(page);
      // Se conserva el paso y la seleccion
      await expect(dialogo.getByText("Paso 2 de 2")).toBeVisible();
      await expect(dialogo.getByRole("radio", { name: /^Luz azul/ })).toBeChecked();
      await expect(dialogo.locator("p:has-text('Subtotal') strong")).toHaveText(subtotal);
      // No se pierde el boton primario
      await pieVisible(page, "Agregar al carrito");
      expect(await sinScrollHorizontal(page)).toBe(true);
    }
  });
});
