// spec: specs/pruebas-visuales-ui-ux.md (G1) y specs/SPEC-06-header-dos-niveles.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

const CATEGORIAS = ["Armazones", "Lentes de contacto", "Marcas"];

// El panel del megamenú es el contenedor con el ancho del ancla (barra de categorías).
const panel = (page: Page) => page.locator('div[class*="anchor-width"]');
const trigger = (page: Page, name: string) => page.locator("#barra-categorias").getByRole("button", { name });

test.describe("Componentes globales", () => {
  test("G1 Header, barra de categorias y mega menu", async ({ page }) => {
    await page.goto("/lentes");
    const barra = page.locator("#barra-categorias");
    await expect(barra).toBeVisible();

    // 1. Pasar el raton y usar teclado sobre Armazones, Lentes de contacto y Marcas
    for (const nombre of CATEGORIAS) {
      await trigger(page, nombre).hover();
      await expect(panel(page)).toBeVisible();

      const medidas = await page.evaluate(() => {
        const bar = document.getElementById("barra-categorias")!.getBoundingClientRect();
        const p = [...document.querySelectorAll("div")].find((d) => d.className.includes("anchor-width"))!;
        const r = p.getBoundingClientRect();
        return {
          ancho: r.width,
          top: r.top,
          barBottom: bar.bottom,
          iw: window.innerWidth,
          enlaces: p.querySelectorAll("ul a").length,
          imagenes: p.querySelectorAll("img").length,
        };
      });
      // Ancho completo bajo la barra gris
      expect.soft(medidas.ancho, `${nombre}: ancho`).toBeGreaterThanOrEqual(0.95 * medidas.iw);
      expect.soft(medidas.top, `${nombre}: top`).toBeGreaterThanOrEqual(medidas.barBottom - 2);
      // Columnas de enlaces
      expect.soft(medidas.enlaces, `${nombre}: enlaces`).toBeGreaterThan(0);
      // Tarjetas visuales: el SPEC 15 las hace opcionales según los datos; se exige solo en Armazones
      if (nombre === "Armazones") expect.soft(medidas.imagenes, `${nombre}: tarjetas`).toBeGreaterThan(0);

      // Sin parpadeo: durante 500 ms el panel no alterna visible/oculto
      const muestras: boolean[] = [];
      for (let i = 0; i < 10; i++) {
        muestras.push(await panel(page).isVisible());
        await page.waitForTimeout(50);
      }
      expect.soft(muestras.every(Boolean), `${nombre}: parpadeo`).toBe(true);

      // Cierra al sacar el raton
      await page.mouse.move(700, 800);
      await expect(panel(page)).toBeHidden();
    }

    // Teclado: Enter abre, Esc cierra
    await trigger(page, "Armazones").focus();
    await page.keyboard.press("Enter");
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();

    // Flechas: moverse a la siguiente categoria con el teclado
    await trigger(page, "Armazones").focus();
    await page.keyboard.press("ArrowRight");
    await expect.soft(trigger(page, "Lentes de contacto")).toBeFocused();

    // Cierra al navegar con un enlace del panel
    await trigger(page, "Lentes de contacto").hover();
    await expect(panel(page)).toBeVisible();
    const enlace = panel(page).getByRole("link").first();
    const destino = await enlace.getAttribute("href");
    await enlace.click();
    await expect(panel(page)).toBeHidden();
    if (destino) await expect(page).toHaveURL(new RegExp(destino.split("?")[0].replace(/[/.]/g, "\\$&")));

    // 2. Scroll hacia abajo y hacia arriba en una pagina larga
    await page.goto("/lentes");
    await expect(barra).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((lista) => {
        for (const e of lista.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
          if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
        }
      }).observe({ type: "layout-shift", buffered: false });
    });
    const posMain = () => page.evaluate(() => document.querySelector("main")!.getBoundingClientRect().top + window.scrollY);
    const antes = await posMain();

    // Se baja en pasos para que el listener de scroll detecte la direccion
    for (const y of [200, 400, 600]) {
      await page.evaluate((v) => window.scrollTo(0, v), y);
      await page.waitForTimeout(80);
    }
    await expect
      .poll(() =>
        barra.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.bottom <= document.querySelector("header")!.getBoundingClientRect().bottom + 1;
        }),
      )
      .toBe(true);
    // Sin saltos: el main no se mueve respecto al documento
    expect.soft(await posMain()).toBe(antes);

    // Al subir reaparece
    for (const y of [400, 200, 0]) {
      await page.evaluate((v) => window.scrollTo(0, v), y);
      await page.waitForTimeout(80);
    }
    await expect
      .poll(() =>
        barra.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return r.top >= document.querySelector("header")!.getBoundingClientRect().bottom - 1;
        }),
      )
      .toBe(true);
    expect.soft(await posMain()).toBe(antes);
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    expect.soft(cls).toBeLessThan(0.1);
  });
});
