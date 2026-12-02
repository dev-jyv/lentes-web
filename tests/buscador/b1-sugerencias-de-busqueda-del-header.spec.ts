// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

// 'bio' devuelve hoy marcas (CooperVision, Acuvue...) y productos Biofinity; si el catálogo cambia, ajustar el término.
const TERMINO = "bio";
const SIN_COINCIDENCIAS = "zzzqq";

async function abrirHome(page: Page) {
  await page.goto("/");
  await expect(page.locator("header")).toBeVisible();
}

test.describe("Buscador", () => {
  test.describe("escritorio 1440x900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("B1 Sugerencias de busqueda del header", async ({ page }) => {
      await abrirHome(page);
      const input = page.locator("#buscar-escritorio");
      const panel = page.locator("#buscar-escritorio-panel");

      // 1. Escribir 'bio' en el buscador.
      await input.click();
      await input.pressSequentially(TERMINO, { delay: 50 });
      await expect(input).toHaveAttribute("aria-expanded", "true");
      await expect(panel).toBeVisible();
      const productos = panel.locator('a[role="option"][href*="/lentes/"], a[role="option"][href*="/armazones/"]');
      await expect(panel.getByText("Resultados", { exact: true })).toBeVisible();
      await expect(panel.getByRole("option", { name: /Biofinity/ }).first()).toBeVisible();

      // Cada producto con imagen (o aviso de sin imagen), nombre y precio; las marcas aparecen como chips.
      const tarjeta = panel.getByRole("option", { name: /Biofinity/ }).first();
      await expect(tarjeta.locator("img")).toBeVisible();
      await expect(tarjeta).toContainText(/\$\s?[\d,]+\.\d{2}/);
      await expect(panel.getByRole("group", { name: "Búsquedas sugeridas" }).getByRole("option").first()).toBeVisible();

      // SPEC 07 (Behavior 1): el panel se abre bajo el buscador, del ancho del contenedor de la página (no alineado al campo).
      // Debe quedar justo bajo el header (<= 24px bajo el input) y cubrir horizontalmente el campo.
      const caja = (await input.boundingBox())!;
      const cajaPanel = (await panel.locator("xpath=../..").boundingBox())!;
      const separacion = cajaPanel.y - (caja.y + caja.height);
      expect(separacion, "panel bajo el input").toBeGreaterThanOrEqual(-8);
      expect(separacion, "panel pegado al header").toBeLessThanOrEqual(24);
      expect(cajaPanel.x, "panel cubre el campo (izquierda)").toBeLessThanOrEqual(caja.x + 8);
      expect(cajaPanel.x + cajaPanel.width, "panel cubre el campo (derecha)").toBeGreaterThanOrEqual(caja.x + caja.width - 8);

      // Navegacion con flechas
      await input.press("ArrowDown");
      const opciones = panel.getByRole("option");
      await expect(opciones.first()).toHaveAttribute("aria-selected", "true");
      await expect(input).toHaveAttribute("aria-activedescendant", (await opciones.first().getAttribute("id"))!);
      await input.press("ArrowDown");
      await expect(opciones.nth(1)).toHaveAttribute("aria-selected", "true");
      await expect(opciones.first()).toHaveAttribute("aria-selected", "false");
      await input.press("ArrowUp");
      await expect(opciones.first()).toHaveAttribute("aria-selected", "true");
      await input.press("ArrowUp");
      await expect(input).not.toHaveAttribute("aria-activedescendant", /.+/);

      // Esc cierra el panel
      await input.press("Escape");
      await expect(input).toHaveAttribute("aria-expanded", "false");
      await expect(panel).toBeHidden();

      // Enter sobre la opcion activa navega a ella
      await input.pressSequentially("x");
      await input.press("Backspace");
      await expect(panel).toBeVisible();
      const primerProducto = productos.first();
      await expect(primerProducto).toBeVisible();
      const href = (await primerProducto.getAttribute("href"))!;
      const total = await opciones.count();
      const indice = (await opciones.evaluateAll((els, h) => els.findIndex((e) => e.getAttribute("href") === h), href));
      for (let i = 0; i <= indice; i++) await input.press("ArrowDown");
      await expect(opciones.nth(indice)).toHaveAttribute("aria-selected", "true");
      expect(total).toBeGreaterThan(indice);
      await input.press("Enter");
      await expect(page).toHaveURL(new RegExp(href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

      // 2. Escribir una cadena sin coincidencias ('zzzqq') y luego borrar el texto.
      await abrirHome(page);
      await input.click();
      await input.pressSequentially(SIN_COINCIDENCIAS, { delay: 50 });
      await expect(panel).toBeVisible();
      await expect(panel.getByText(`Sin resultados para «${SIN_COINCIDENCIAS}»`)).toBeVisible();

      // Borrar el texto con el boton de limpiar y con el teclado: el panel pasa a las sugerencias iniciales.
      await page.getByRole("button", { name: "Borrar búsqueda" }).first().click();
      await expect(input).toHaveValue("");
      await expect(panel.getByText("Sin resultados", { exact: false })).toBeHidden();

      // Clic fuera cierra el panel
      await input.fill(SIN_COINCIDENCIAS);
      await expect(panel).toBeVisible();
      await page.mouse.click(720, 880);
      await expect(input).toHaveAttribute("aria-expanded", "false");
      await expect(panel).toBeHidden();

      // Borrar el texto por completo con el panel abierto lo mantiene sin mensaje de error
      await input.click();
      await input.fill("");
      await expect(panel.getByText("Sin resultados", { exact: false })).toBeHidden();
    });
  });

  test.describe("movil 390x844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("B1 Sugerencias de busqueda del header", async ({ page }) => {
      await abrirHome(page);
      // En movil el buscador esta en una segunda fila del header (modo compacto: solo chips, sin busqueda en vivo).
      const input = page.locator("#buscar-movil");
      const panel = page.locator("#buscar-movil-panel");
      await expect(input).toBeVisible();

      // 1. Escribir 'bio' en el buscador.
      await input.click();
      await input.pressSequentially(TERMINO, { delay: 50 });
      await expect(input).toHaveAttribute("aria-expanded", "true");
      await expect(panel).toBeVisible();
      const opciones = panel.getByRole("option");
      await expect(opciones.first()).toBeVisible();

      // Alineado al campo: el panel movil va en flujo bajo el campo, con el mismo left.
      const caja = (await input.boundingBox())!;
      const cajaPanel = (await panel.boundingBox())!;
      expect.soft(Math.abs(cajaPanel.x - caja.x), "left del panel vs input").toBeLessThanOrEqual(8);
      expect.soft(cajaPanel.y - (caja.y + caja.height), "panel bajo el input").toBeGreaterThanOrEqual(-8);
      expect.soft(cajaPanel.y - (caja.y + caja.height), "panel pegado al input").toBeLessThanOrEqual(24);
      // SPEC 07 (Non-goals, "Panel en móvil"): en móvil se muestran solo los chips, sin imagen ni precio de producto.
      await expect(panel.locator("img"), "sin imagenes en sugerencias moviles").toHaveCount(0);
      await expect(panel.getByText(/\$\s?[\d,]+\.\d{2}/), "sin precios en sugerencias moviles").toHaveCount(0);

      // Flechas
      await input.press("ArrowDown");
      await expect(opciones.first()).toHaveAttribute("aria-selected", "true");
      await input.press("ArrowUp");
      await expect(input).not.toHaveAttribute("aria-activedescendant", /.+/);

      // Esc
      await input.press("Escape");
      await expect(input).toHaveAttribute("aria-expanded", "false");
      await expect(panel).toBeHidden();

      // 2. Escribir una cadena sin coincidencias ('zzzqq') y luego borrar el texto.
      await input.fill(SIN_COINCIDENCIAS);
      await expect(panel).toBeVisible();
      // SPEC 07: en móvil no hay búsqueda en vivo, así que nunca aparece el mensaje de sin resultados.
      await expect(panel.getByText(`Sin resultados para «${SIN_COINCIDENCIAS}»`)).toHaveCount(0);

      await page.getByRole("button", { name: "Borrar búsqueda" }).click();
      await expect(input).toHaveValue("");

      // Clic fuera cierra el panel
      await input.fill(SIN_COINCIDENCIAS);
      await expect(panel).toBeVisible();
      await page.getByRole("link", { name: "Pupila, inicio" }).evaluate((el) => (el as HTMLElement).focus());
      await expect(input).toHaveAttribute("aria-expanded", "false");
      await expect(panel).toBeHidden();
    });
  });
});
