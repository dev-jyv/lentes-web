// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] } });

const anchos = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V2", width: 360, height: 740 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V4", width: 844, height: 390 },
  { nombre: "639", width: 639, height: 900 },
  { nombre: "640", width: 640, height: 900 },
  { nombre: "767", width: 767, height: 900 },
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "1023", width: 1023, height: 800 },
  { nombre: "V6", width: 1024, height: 768 },
];

type Caja = { x: number; y: number; width: number; height: number };

function cruzan(a: Caja, b: Caja) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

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
    test(`H1 Hero, banda de confianza y mosaico en todos los anchos (${vp.nombre} ${vp.width}px)`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Precondicion: ANONIMO. Abrir / y hacer scroll completo.
      await page.goto("/");
      await scrollCompleto(page);

      // Sin scroll horizontal y un solo h1
      const sinScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      expect(sinScroll).toBe(true);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

      // Alto del hero: 30rem bajo 640, 34rem desde 640 y 37.5rem desde 1024
      const hero = page.locator("section[aria-roledescription]");
      const cajaHero = (await hero.boundingBox())!;
      const esperado = vp.width >= 1024 ? 600 : vp.width >= 640 ? 544 : 480;
      expect(Math.abs(cajaHero.height - esperado)).toBeLessThanOrEqual(2);

      // Flechas laterales: el codigo las muestra desde sm (640), no solo en lg; en tactil se navega por puntos
      const siguiente = page.getByRole("button", { name: "Diapositiva siguiente" });
      if ((await siguiente.count()) > 0) {
        if (vp.width >= 640) await expect(siguiente).toBeVisible();
        else await expect(siguiente).toBeHidden();
        await expect(page.getByRole("button", { name: /Ir a la diapositiva 1/ })).toBeVisible();
      }

      // El h1 y el CTA de la diapositiva activa no se cortan ni se encimen con los puntos ni con la banda
      const h1 = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      const banda = page.getByRole("region", { name: "Promesas" });
      const cajaBanda = await banda.boundingBox();
      const ctas = await page.locator("section[aria-roledescription] [role=group]:first-child a").all();
      const cajasCta: Caja[] = [];
      for (const c of ctas) {
        const b = await c.boundingBox();
        if (b) cajasCta.push(b);
      }
      if (cajaBanda) {
        expect(cruzan(h1, cajaBanda), "la banda tapa el h1").toBe(false);
        for (const c of cajasCta) expect(cruzan(c, cajaBanda), "la banda tapa el CTA").toBe(false);
      }

      // Separacion >= 16 px entre el boton del hero y los puntos de paginacion (HAL-08)
      const punto = page.getByRole("button", { name: "Ir a la diapositiva 1" });
      if ((await punto.count()) > 0) {
        const cajaPunto = (await punto.boundingBox())!;
        expect(cruzan(h1, cajaPunto), "los puntos se encima con el h1").toBe(false);
        for (const c of cajasCta) {
          expect(cruzan(c, cajaPunto), "los puntos se encima con el CTA").toBe(false);
          const separacion = cajaPunto.y >= c.y + c.height ? cajaPunto.y - (c.y + c.height) : c.y - (cajaPunto.y + cajaPunto.height);
          expect(separacion, "separacion CTA-puntos").toBeGreaterThanOrEqual(16);
        }
        // El texto grande no se corta por el borde del hero
        expect(h1.y).toBeGreaterThanOrEqual(cajaHero.y - 1);
        expect(h1.y + h1.height).toBeLessThanOrEqual(cajaHero.y + cajaHero.height + 1);
      }

      // 2. Revisar el mosaico/tarjetas
      const mosaico = page.getByRole("region", { name: "Categorías" });
      await mosaico.scrollIntoViewIfNeeded();
      const cajaMosaico = (await mosaico.boundingBox())!;
      expect(cajaMosaico.width).toBeLessThanOrEqual(vp.width + 1);

      const filas = mosaico.locator(":scope > div");
      const primera = filas.nth(0);
      const colsPrimera = await primera.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
      if (vp.width >= 1024) {
        // Desde 1024: [2fr_1fr] cuando hay celdas laterales
        if (colsPrimera === 2) {
          const [a, b] = await primera.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").map(parseFloat));
          expect(a / b).toBeGreaterThan(1.8);
          expect(a / b).toBeLessThan(2.2);
        }
      } else {
        expect(colsPrimera).toBe(1);
      }

      // Segunda fila: 2 columnas bajo 640; de 1 a 3 desde 640
      if ((await filas.count()) > 1) {
        const segunda = filas.nth(1);
        const info = await segunda.evaluate((el) => {
          const hijos = [...el.children] as HTMLElement[];
          const caja = el.getBoundingClientRect();
          return {
            cols: getComputedStyle(el).gridTemplateColumns.split(" ").length,
            hijos: hijos.length,
            conFoto: !!el.querySelector("img"),
            anchoUltimo: hijos[hijos.length - 1]?.getBoundingClientRect().width ?? 0,
            ancho: caja.width,
          };
        });
        if (vp.width < 640) {
          expect(info.cols).toBe(2);
          // Ultima tarjeta impar ocupa las 2 columnas (max-sm col-span-2)
          if (!info.conFoto && info.hijos % 2 === 1) expect(info.anchoUltimo).toBeGreaterThanOrEqual(info.ancho - 1);
        } else {
          expect(info.cols).toBeGreaterThanOrEqual(1);
          expect(info.cols).toBeLessThanOrEqual(3);
        }
      }

      // Ninguna tarjeta queda vacia, deformada ni con el texto cortado
      const enlaces = await mosaico.getByRole("link").all();
      expect(enlaces.length).toBeGreaterThan(0);
      for (const enlace of enlaces) {
        const caja = (await enlace.boundingBox())!;
        expect(caja.width).toBeGreaterThan(60);
        expect(caja.height).toBeGreaterThan(60);
        expect(caja.x).toBeGreaterThanOrEqual(-1);
        expect(caja.x + caja.width).toBeLessThanOrEqual(vp.width + 1);
        const texto = ((await enlace.innerText()) || "").trim();
        expect(texto.length, "tarjeta sin texto").toBeGreaterThan(0);
        const recortado = await enlace.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
        expect(recortado, `texto cortado: ${texto}`).toBe(false);
      }

      // Imagenes cargadas, con relacion de aspecto respetada (object-cover sin deformar)
      const imagenes = await mosaico.locator("img").all();
      for (const img of imagenes) {
        const datos = await img.evaluate((el: HTMLImageElement) => ({
          cargada: el.complete && el.naturalWidth > 0,
          ajuste: getComputedStyle(el).objectFit,
        }));
        expect(datos.cargada, "imagen del mosaico sin cargar").toBe(true);
        expect(datos.ajuste).toBe("cover");
      }
    });
  }
});
