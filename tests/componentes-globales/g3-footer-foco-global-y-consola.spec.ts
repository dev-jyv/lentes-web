// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";
import { LEGAL_REVIEWED } from "../../lib/legal";

test.use({ storageState: { cookies: [], origins: [] } });

// Rutas públicas fijas; las fichas se resuelven en el test desde el primer enlace del listado.
const RUTAS_FIJAS = [
  "/",
  "/lentes",
  "/armazones",
  "/marcas",
  "/buscar?q=bio",
  "/carrito",
  "/login",
  "/registro",
  "/recuperar",
  "/cambios-y-devoluciones",
  "/terminos",
  "/privacidad",
];

// Ruido conocido que no se considera fallo (Turnstile, dev tools, HMR).
const RUIDO = [
  /turnstile/i,
  /challenges\.cloudflare/i,
  /cloudflare/i,
  /React DevTools/i,
  /Download the React DevTools/i,
  /HMR/i,
  /Fast Refresh/i,
  /\[Next\.js\]/i,
];
const esRuido = (texto: string) => RUIDO.some((r) => r.test(texto));

async function primerEnlace(page: Page, prefijo: string, listado: string) {
  await page.goto(listado);
  const hrefs = await page
    .locator(`main a[href^="${prefijo}/"]`)
    .evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
  const href = hrefs.find((h) => h.split("?")[0].split("/").filter(Boolean).length === 2);
  expect(href, `hay al menos un producto en ${listado}`).toBeTruthy();
  return href as string;
}

async function revisarRuta(page: Page, ruta: string) {
  const errores: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !esRuido(m.text())) errores.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => {
    if (!esRuido(e.message)) errores.push(`pageerror: ${e.message}`);
  });

  await page.goto(ruta);
  await expect(page.locator("main")).toBeVisible();
  // Espera determinista: el footer indica que la página terminó de renderizar.
  await expect(page.getByRole("contentinfo")).toBeVisible();

  // Foco: ~15 Tab, el elemento enfocado debe tener indicador visible.
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el.tagName === "IFRAME") return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        visible: r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none",
        outline: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0,
        sombra: cs.boxShadow !== "none",
        desc: `${el.tagName.toLowerCase()} ${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 30)}`,
      };
    });
    if (!info || !info.visible) continue;
    expect.soft(info.outline || info.sombra, `foco visible en "${info.desc}" (Tab ${i + 1}) de ${ruta}`).toBe(true);
  }

  // Footer con enlaces legales.
  const footer = page.getByRole("contentinfo");
  await expect.soft(footer).toBeVisible();
  await expect
    .soft(footer.locator('a[href="/cambios-y-devoluciones"]'))
    .toBeVisible();
  // Decisión: con LEGAL_REVIEWED = false los textos legales no se enlazan a propósito (lib/legal.ts);
  // solo se exigen cuando el negocio los publica.
  if (LEGAL_REVIEWED) {
    await expect.soft(footer.locator('a[href="/terminos"]')).toBeVisible();
    await expect.soft(footer.locator('a[href="/privacidad"]')).toBeVisible();
  }

  // Consola limpia.
  expect.soft(errores, "sin errores de consola ni excepciones de página").toEqual([]);
}

const VIEWPORTS = [
  { nombre: "escritorio 1440x900", viewport: { width: 1440, height: 900 }, movil: false },
  { nombre: "móvil 390x844", viewport: { width: 390, height: 844 }, movil: true },
];

test.describe("Componentes globales", () => {
  for (const vp of VIEWPORTS) {
    test.describe(`G3 Footer, foco global y consola (${vp.nombre})`, () => {
      test.use({ viewport: vp.viewport, isMobile: vp.movil, hasTouch: vp.movil });

      for (const ruta of RUTAS_FIJAS) {
        const conBug = ruta === "/login" || ruta === "/registro";
        test(`G3 Footer, foco global y consola: ${ruta} (${vp.nombre})`, async ({ page }) => {
          // 1. Recorrer la ruta con Tab y revisar footer y consola.
          await revisarRuta(page, ruta);
        });
      }

      test(`G3 Footer, foco global y consola: skip link (${vp.nombre})`, async ({ page }) => {
        await page.goto("/");
        await expect(page.locator("main")).toBeVisible();
        const skip = page.getByRole("link", { name: /saltar al contenido|ir al contenido|skip to/i });
        await page.keyboard.press("Tab");
        expect(await skip.count(), "existe un enlace 'Saltar al contenido'").toBeGreaterThan(0);
        await expect(skip.first(), "el skip link es el primer foco").toBeFocused();
        expect(await skip.first().getAttribute("href")).toMatch(/^#main|^#contenido/);
      });

      test(`G3 Footer, foco global y consola: ficha de lente (${vp.nombre})`, async ({ page }) => {
        const href = await primerEnlace(page, "/lentes", "/lentes");
        await revisarRuta(page, href);
      });

      test(`G3 Footer, foco global y consola: ficha de armazón (${vp.nombre})`, async ({ page }) => {
        const href = await primerEnlace(page, "/armazones", "/armazones");
        await revisarRuta(page, href);
      });
    });
  }
});
