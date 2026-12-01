// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] } });

const anchos = [
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "V4", width: 844, height: 390 },
  { nombre: "640", width: 640, height: 900 },
  { nombre: "767", width: 767, height: 900 },
];

// Recorre toda la pagina para que carguen las imagenes diferidas
async function scrollCompleto(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 30));
    }
    window.scrollTo(0, 0);
  });
}

test.describe("Home", () => {
  for (const vp of anchos) {
    test(`H3 Imagenes del home sin rotas en tableta (${vp.nombre} ${vp.width}px)`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Precondicion: ANONIMO, V5 y V4. Abrir / y contar img visibles con naturalWidth=0.
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      // Las filas de productos dependen de la API: si no se renderizan, la revision de imagenes pasaria en vacio
      await expect(page.getByRole("heading", { level: 2, name: "Lentes de contacto destacados" })).toBeVisible();
      await scrollCompleto(page);
      await page.waitForLoadState("networkidle").catch(() => {});

      // 0 imagenes rotas (HAL-02): visibles, con src y sin carga correcta
      const rotas = await page.evaluate(() =>
        [...document.querySelectorAll("img")]
          .filter((img) => {
            const r = img.getBoundingClientRect();
            const estilo = getComputedStyle(img);
            return r.width > 0 && r.height > 0 && estilo.visibility !== "hidden" && estilo.display !== "none";
          })
          .filter((img) => !img.complete || img.naturalWidth === 0)
          .map((img) => img.currentSrc || img.src),
      );
      expect(rotas, `imagenes rotas: ${rotas.join(", ")}`).toEqual([]);
    });

    test(`H3 Ilustracion del hero y hallazgos de home en tableta (${vp.nombre} ${vp.width}px)`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Precondicion: ANONIMO, V5 y V4. Abrir / y revisar las pildoras del hero (PWR/BC/DIA).
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      // Cargar todo el contenido diferido antes de medir el scroll horizontal
      await scrollCompleto(page);
      await page.waitForLoadState("networkidle").catch(() => {});

      // Pildoras del hero (PWR/BC/DIA): el codigo las muestra solo desde lg (art = "hidden lg:flex"),
      // por eso en tableta y celular no deben verse ni encimarse con el texto
      const pildoras = page.locator("section[aria-roledescription] ul[aria-label='Ejemplo de datos de un lente'] li");
      const visibles: number[] = [];
      const total = await pildoras.count();
      for (let i = 0; i < total; i++) {
        if (await pildoras.nth(i).isVisible()) visibles.push(i);
      }

      if (vp.width < 1024) {
        expect(visibles.length, "la ilustracion del hero debe ocultarse bajo lg").toBe(0);
        test.info().annotations.push({
          type: "hallazgo",
          description: `En ${vp.width}px la ilustracion del ojo y las pildoras PWR/BC/DIA estan ocultas (hidden lg:flex); no hay solape con el texto`,
        });
      }

      // Si se muestran, el texto debe tener contraste >= 4.5:1 (HAL-01)
      for (const i of visibles) {
        const contraste = await pildoras.nth(i).evaluate((el) => {
          const aRgb = (css: string) => {
            const c = document.createElement("canvas");
            c.width = c.height = 1;
            const ctx = c.getContext("2d")!;
            ctx.clearRect(0, 0, 1, 1);
            ctx.fillStyle = css;
            ctx.fillRect(0, 0, 1, 1);
            const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
            return [r, g, b];
          };
          const lum = ([r, g, b]: number[]) => {
            const f = (v: number) => {
              const s = v / 255;
              return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
            };
            return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
          };
          const estilo = getComputedStyle(el);
          const l1 = lum(aRgb(estilo.color));
          const l2 = lum(aRgb(estilo.backgroundColor));
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        });
        expect(contraste, "contraste de la pildora del hero").toBeGreaterThanOrEqual(4.5);
      }

      // Sin scroll horizontal
      const sinScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      expect(sinScroll).toBe(true);
    });
  }
});
