// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

// Precondición: ANÓNIMO.
test.use({ storageState: { cookies: [], origins: [] } });

// Comprueba que no hay scroll horizontal.
async function sinScrollHorizontal(page: Page) {
  const { sw, iw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  expect(sw).toBe(iw);
}

for (const [nombre, viewport, esEscritorio] of [
  ["escritorio 1440", { width: 1440, height: 900 }, true],
  ["móvil 390", { width: 390, height: 844 }, false],
] as const) {
  test.describe(`H1 Home: hero, carrusel y banda de confianza (${nombre})`, () => {
    test.use({ viewport });

        test("H1 Home: hero, carrusel y banda de confianza", async ({ page }) => {
      // 1. Abrir /.
      await page.goto("/");
      const hero = page.getByRole("region", { name: "Promociones destacadas" });
      await expect(hero).toBeVisible();
      await expect(page.getByRole("banner")).toBeVisible();
      await expect(page.getByRole("navigation").first()).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.getByRole("link", { name: "Ver lentes de contacto" })).toBeVisible();

      // Hero a ancho completo.
      const box = await hero.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(viewport.width - 20);

      // Botón blanco tipo píldora.
      const cta = page.getByRole("link", { name: "Ver lentes de contacto" });
      const estilo = await cta.evaluate((el) => {
        const s = getComputedStyle(el);
        return { bg: s.backgroundColor, radius: parseFloat(s.borderTopLeftRadius), h: el.getBoundingClientRect().height };
      });
      expect(estilo.bg).toBe("rgb(255, 255, 255)");
      expect(estilo.radius).toBeGreaterThanOrEqual(estilo.h / 2 - 1);

      // Flechas laterales circulares solo en escritorio; puntos de paginación.
      const flecha = page.getByRole("button", { name: "Diapositiva siguiente" });
      if (esEscritorio) {
        await expect(flecha).toBeVisible();
        const f = await flecha.boundingBox();
        expect(Math.abs(f!.width - f!.height)).toBeLessThanOrEqual(1);
        const radio = await flecha.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius));
        expect(radio).toBeGreaterThanOrEqual(f!.width / 2 - 1);
      } else {
        await expect(flecha).toBeHidden();
      }
      await expect(page.getByRole("button", { name: "Ir a la diapositiva 1" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Ir a la diapositiva 2" })).toBeVisible();
      await sinScrollHorizontal(page);

      // 2. Contenido decorativo del hero: píldoras con texto legible.
      // En móvil las píldoras no se renderizan por diseño: solo se comprueban en escritorio.
      const datos = page.getByRole("list", { name: "Ejemplo de datos de un lente" });
      const items = datos.getByRole("listitem");
      if (!esEscritorio) await expect(items).toHaveCount(0);
      if (esEscritorio) {
        await expect(items).toHaveCount(3);
        await expect(items.nth(0)).toContainText("PWR");
        await expect(items.nth(1)).toContainText("BC");
        await expect(items.nth(2)).toContainText("DIA");
      }
      for (let i = 0; esEscritorio && i < 3; i++) {
        // HAL-01: el texto de las píldoras es invisible (contraste insuficiente). No se debilita.
        const c = await items.nth(i).evaluate((el) => {
          const parse = (v: string) => (v.match(/[\d.]+/g) ?? []).map(Number);
          const lum = ([r, g, b]: number[]) => {
            const f = (x: number) => {
              const s = x / 255;
              return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
            };
            return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
          };
          const fg = parse(getComputedStyle(el).color);
          let n: Element | null = el;
          let bg = [255, 255, 255];
          while (n) {
            const b = parse(getComputedStyle(n).backgroundColor);
            if (b.length >= 3 && (b[3] === undefined || b[3] > 0.5)) {
              bg = b;
              break;
            }
            n = n.parentElement;
          }
          const l1 = lum(fg);
          const l2 = lum(bg);
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        });
        expect(c).toBeGreaterThanOrEqual(4.5);
      }

      // 3. Avanzar con flechas, puntos y teclado; pausar.
      const alturaAntes = (await hero.boundingBox())!.height;
      const pausar = page.getByRole("button", { name: "Pausar carrusel" });
      await pausar.click();
      await expect(page.getByRole("button", { name: /Reanudar|Reproducir/ })).toBeVisible();

      if (esEscritorio) {
        await flecha.click();
        await expect(page.getByRole("heading", { name: "Repón tus lentes en un clic." })).toBeVisible();
        await page.getByRole("button", { name: "Diapositiva anterior" }).click();
      }
      await page.getByRole("button", { name: "Ir a la diapositiva 2" }).click();
      await expect(page.getByRole("heading", { name: "Repón tus lentes en un clic." })).toBeVisible();
      await expect(page.getByRole("link", { name: "Ver mis pedidos" })).toBeVisible();

      // Teclado: Tab hasta un punto y Enter; el foco debe ser visible.
      const punto1 = page.getByRole("button", { name: "Ir a la diapositiva 1" });
      await punto1.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const outline = await punto1.evaluate((el) => {
        const s = getComputedStyle(el);
        return { w: parseFloat(s.outlineWidth), st: s.outlineStyle, sh: s.boxShadow };
      });
      expect(outline.st !== "none" && outline.w > 0 || outline.sh !== "none").toBe(true);

      // Sin saltos de layout: la altura del hero no cambia entre diapositivas.
      const alturaDespues = (await hero.boundingBox())!.height;
      expect(Math.abs(alturaDespues - alturaAntes)).toBeLessThanOrEqual(1);

      // Autoplay detenido: tras esperar, la diapositiva sigue siendo la 1.
      await page.waitForTimeout(7000);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // 4. Banda de confianza y secciones siguientes.
      const promesas = page.getByRole("region", { name: "Promesas" });
      await promesas.scrollIntoViewIfNeeded();
      const lis = promesas.getByRole("listitem");
      await expect(lis).toHaveCount(3);
      const cajas = [];
      for (let i = 0; i < 3; i++) {
        await expect(lis.nth(i)).toBeVisible();
        cajas.push((await lis.nth(i).boundingBox())!);
        // Texto sin cortar.
        const cortado = await lis.nth(i).evaluate((el) => el.scrollWidth > el.clientWidth + 1);
        expect(cortado).toBe(false);
      }
      if (esEscritorio) {
        // En fila: misma coordenada Y aproximada.
        expect(Math.abs(cajas[0].y - cajas[1].y)).toBeLessThanOrEqual(4);
        expect(Math.abs(cajas[1].y - cajas[2].y)).toBeLessThanOrEqual(4);
      } else {
        // Apiladas: cada una debajo de la anterior.
        expect(cajas[1].y).toBeGreaterThan(cajas[0].y + cajas[0].height - 2);
        expect(cajas[2].y).toBeGreaterThan(cajas[1].y + cajas[1].height - 2);
      }
      // La banda solapa el borde inferior del hero.
      const heroBox = (await hero.boundingBox())!;
      const promBox = (await promesas.boundingBox())!;
      expect(promBox.y).toBeLessThan(heroBox.y + heroBox.height);

      // Imágenes de tarjetas, cargadas y sin deformarse.
      const imgs = page.getByRole("region", { name: "Categorías" }).getByRole("img");
      const n = await imgs.count();
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const img = imgs.nth(i);
        await img.scrollIntoViewIfNeeded();
        await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
        const fit = await img.evaluate((el) => getComputedStyle(el).objectFit);
        expect(["cover", "contain"]).toContain(fit);
      }

      // Marcas y repón en un clic.
      await expect(page.getByRole("link", { name: "Repón en un clic" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Marcas" })).toBeVisible();
      await sinScrollHorizontal(page);
    });
  });
}
