// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Precondición: ANÓNIMO y móvil (390x844). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function verificarTactiles(page: Page, contexto: ReturnType<Page["locator"]>) {
  const botones = [
    contexto.getByRole("button", { name: "Menos" }).first(),
    contexto.getByRole("button", { name: "Más" }).first(),
    contexto.getByRole("button", { name: /^Quitar .* del carrito$/ }).first(),
  ];
  for (const boton of botones) {
    await expect(boton).toBeVisible();
    const caja = await boton.boundingBox();
    expect(caja, "botón con caja visible").not.toBeNull();
    expect(Math.min(caja!.width, caja!.height), "área táctil >= 40px").toBeGreaterThanOrEqual(40);
  }
}

test.describe("Carrito: drawer y pagina /carrito", () => {
  test("Movil: drawer a pantalla completa y CTA", async ({ page, baseURL }) => {
    // 1. Proyecto mobile (390x844). Agregar producto, abrir drawer y /carrito.
    await page.goto("/armazones");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const hrefs = await page.locator('main a[href^="/armazones/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    const slugs = [...new Set(hrefs.map((h) => h.match(/^\/armazones\/([^/?#]+)$/)?.[1]).filter((s): s is string => !!s))];
    let cargado = false;
    for (const slug of slugs.slice(0, 8)) {
      try {
        const token = await addFrameAnonymous(slug);
        await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL! }]);
        cargado = true;
        break;
      } catch {
        // armazón sin existencias o sin "Solo armazón": se prueba el siguiente
      }
    }
    test.skip(!cargado, "Ningún armazón de producción se pudo agregar al carrito anónimo");

    // Drawer: se abre desde el botón del carrito del header.
    await page.goto("/");
    await page.getByRole("banner").getByRole("button", { name: /^Carrito, \d+ artículos?$/ }).click();
    const drawer = page.getByRole("dialog", { name: "Tu carrito" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("button", { name: "Más" }).first()).toBeVisible({ timeout: 15_000 });

    // Pantalla completa: el panel ocupa todo el ancho del viewport.
    const panel = await drawer.boundingBox();
    expect(panel).not.toBeNull();
    expect(panel!.width).toBeGreaterThanOrEqual(388);

    // Sin scroll horizontal y con áreas táctiles usables.
    expect(await sinDesborde(page), "drawer sin scroll horizontal").toBe(true);
    await verificarTactiles(page, drawer);

    // Continuar al pago visible y lleva a /checkout.
    // El CTA es un Button renderizado como enlace: según el atributo role puede exponerse como link o button.
    const cta = drawer.getByRole("link", { name: "Continuar al pago" }).or(drawer.getByRole("button", { name: "Continuar al pago" }));
    await expect(cta).toBeVisible();
    // El drawer entra deslizándose: se mide cuando el CTA deja de moverse (si sigue fuera, el poll falla igual).
    await expect.poll(async () => {
      const c = (await cta.boundingBox())!;
      return c.x >= 0 && c.x + c.width <= 390;
    }).toBe(true);
    await cta.click();
    await expect(page).toHaveURL(/\/checkout$/);

    // Página /carrito.
    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    const lineas = page.locator("main ul.ph-no-capture > li");
    await expect(lineas.first()).toBeVisible();
    expect(await sinDesborde(page), "/carrito sin scroll horizontal").toBe(true);
    await verificarTactiles(page, lineas.first());

    const resumen = page.locator("main aside");
    const cta2 = resumen.getByRole("link", { name: "Continuar al pago" }).or(resumen.getByRole("button", { name: "Continuar al pago" }));
    await expect(cta2).toBeVisible();
    await cta2.click();
    await expect(page).toHaveURL(/\/checkout$/);
  });
});
