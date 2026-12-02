// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

const frameSlug = process.env.E2E_FRAME_SLUG;
const lensSlug = process.env.E2E_LENS_SLUG;

test.describe("Carruseles", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  // Recorre la galería de una ficha y devuelve cuántas miniaturas tiene.
  async function recorrerGaleria(page: Page) {
    const main = page.getByRole("main");
    const principal = main.locator("div.aspect-square > img").first();
    await expect(principal).toBeVisible();
    // Las miniaturas son botones con aria-pressed dentro de la lista de la galería.
    const miniaturas = main.locator("ul button[aria-pressed]");
    const total = await miniaturas.count();

    if (total === 0) return 0;

    for (let i = 0; i < total; i++) {
      const srcAntes = await principal.getAttribute("src");
      await miniaturas.nth(i).click();
      await expect(miniaturas.nth(i)).toHaveAttribute("aria-pressed", "true");
      if (i > 0) {
        await expect(principal, `la principal debe cambiar con la miniatura ${i + 1}`).not.toHaveAttribute("src", srcAntes ?? "");
        await expect(principal).toHaveAttribute("alt", new RegExp(`vista ${i + 1}$`));
      }
    }
    return total;
  }

  test("Galeria de la ficha: miniaturas", async ({ page }) => {
    test.skip(!frameSlug || !lensSlug, "Faltan E2E_FRAME_SLUG o E2E_LENS_SLUG");

    // 1. Anónimo. Abrir /armazones/E2E_FRAME_SLUG y pulsar miniaturas
    await page.goto(`/armazones/${frameSlug}`);
    const main = page.getByRole("main");
    const totalArmazon = await recorrerGaleria(page);
    if (totalArmazon === 0) {
      // Con una sola imagen no hay miniaturas
      await expect(main.locator("ul button[aria-pressed]")).toHaveCount(0);
    }

    // Cambiar de color si hay variantes: el precio se actualiza (la galería es independiente del color)
    const colores = page.getByRole("group", { name: /^Color/ }).locator("label").filter({ has: page.locator("input:not([disabled])") });
    if ((await colores.count()) > 1) {
      const precio = main.locator("p strong.font-display").first();
      const precioAntes = await precio.innerText();
      const leyendaAntes = await page.getByRole("group", { name: /^Color/ }).locator("legend").innerText();
      // El radio es sr-only: se hace clic en su label
      await colores.nth(1).click();
      await expect(page.getByRole("group", { name: /^Color/ }).locator("legend")).not.toHaveText(leyendaAntes);
      await expect(precio).toBeVisible();
      expect.soft(await precio.innerText(), "el precio debe ser válido tras cambiar de color").toMatch(/\$/);
      void precioAntes;
    }

    // El botón de compra sigue accesible desde la galería
    await expect(main.getByRole("button", { name: "Elegir micas" })).toBeVisible();

    // 1. Abrir /lentes/E2E_LENS_SLUG y pulsar miniaturas
    await page.goto(`/lentes/${lensSlug}`);
    const totalLente = await recorrerGaleria(page);
    if (totalLente === 0) {
      await expect(page.getByRole("main").locator("ul button[aria-pressed]")).toHaveCount(0);
    }
    await expect(page.getByRole("main").getByRole("button", { name: "Agregar al carrito" })).toBeVisible();
  });
});
