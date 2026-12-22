// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Anónimo: sin sesión guardada
test.use({ storageState: { cookies: [], origins: [] } });

const RUTAS = [
  { ruta: "/cambios-y-devoluciones", borrador: false },
  // LEGAL_REVIEWED = false: son borradores con aviso y noindex
  { ruta: "/terminos", borrador: true },
  { ruta: "/privacidad", borrador: true },
];

const PROMESAS = /env[ií]o gratis|tienda f[ií]sica|prueba en casa|entrega en 2 d[ií]as|seguro m[eé]dico|suscripci[oó]n|entrega express|\boxxo\b|\bspei\b/i;

const viewports = [
  { nombre: "escritorio", size: { width: 1440, height: 900 }, desktop: true },
  { nombre: "móvil", size: { width: 390, height: 844 }, desktop: false },
];

for (const vp of viewports) {
  test.describe(`Paginas legales y errores globales (${vp.nombre})`, () => {
    test.use({ viewport: vp.size });

    for (const { ruta, borrador } of RUTAS) {
      test(`L1 Cambios y devoluciones, Terminos y Privacidad: ${ruta}`, async ({ page }) => {
        // 1. Abrir la ruta legal como anónimo
        await page.goto(ruta);
        const main = page.getByRole("main");

        // Un solo h1
        await expect.soft(page.getByRole("heading", { level: 1 })).toHaveCount(1);

        // Aviso de borrador (solo términos y privacidad mientras LEGAL_REVIEWED sea false)
        if (borrador) {
          await expect.soft(main.getByText("Borrador pendiente de revisión legal")).toBeVisible();
        }

        // Subtítulos jerárquicos: sin h3 antes del primer h2 ni h4 sin h3
        const h2 = await main.getByRole("heading", { level: 2 }).count();
        const h3 = await main.getByRole("heading", { level: 3 }).count();
        const h4 = await main.getByRole("heading", { level: 4 }).count();
        expect.soft(h2).toBeGreaterThan(0);
        if (h3 > 0) {
          const primerNivel = await main
            .locator("h1, h2, h3, h4")
            .evaluateAll((els) => els.map((e) => Number(e.tagName[1])));
          for (let i = 1; i < primerNivel.length; i++) {
            expect.soft(primerNivel[i] - primerNivel[i - 1]).toBeLessThanOrEqual(1);
          }
        }
        if (h4 > 0) expect.soft(h3).toBeGreaterThan(0);

        // Ancho de lectura limitado (<= 760px de contenido) en escritorio
        const parrafos = main.locator("p");
        const primero = parrafos.first();
        const caja = await primero.boundingBox();
        if (vp.desktop) {
          expect.soft(caja!.width).toBeLessThanOrEqual(760);
        }

        // Interlineado cómodo: line-height / font-size >= 1.4 en párrafos
        const ratios = await parrafos.evaluateAll((els) =>
          els.map((e) => {
            const s = getComputedStyle(e);
            return parseFloat(s.lineHeight) / parseFloat(s.fontSize);
          }),
        );
        for (const r of ratios) expect.soft(r).toBeGreaterThanOrEqual(1.4);

        // Enlaces dentro del contenido: color distinto al texto o subrayado
        const enlaces = await main.getByRole("link").evaluateAll((els) =>
          els.map((a) => {
            const s = getComputedStyle(a);
            const p = getComputedStyle(a.parentElement!);
            return s.color !== p.color || s.textDecorationLine.includes("underline");
          }),
        );
        for (const visible of enlaces) expect.soft(visible).toBe(true);

        // Sin scroll horizontal
        const { sw, iw } = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth,
        }));
        expect.soft(sw).toBe(iw);

        // Copy sin promesas no ofrecidas
        const texto = await main.innerText();
        expect.soft(texto).not.toMatch(PROMESAS);
      });
    }
  });
}
