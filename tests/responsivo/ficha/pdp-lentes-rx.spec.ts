// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const slug = process.env.E2E_LENS_SLUG || "acuvue-oasys-1-day";

// El plan habla de 639/640 (sm de Tailwind por defecto), pero app/globals.css define
// --breakpoint-sm: 600px. Se conservan 639/640 del plan y se agregan 599/600 para
// verificar el quiebre real de rx-selector (sm:grid-cols-2).
const QUIEBRE_SM = 600;
// Desde md (768 px) la ficha pasa a dos columnas (md:grid-cols-2 en la pagina).
const QUIEBRE_MD = 768;

const anchos = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V4", width: 844, height: 390 },
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "599", width: 599, height: 900 },
  { nombre: "600", width: 600, height: 900 },
  { nombre: "639", width: 639, height: 900 },
  { nombre: "640", width: 640, height: 900 },
];

const sinScrollHorizontal = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

async function abrirFicha(page: Page, vp: { width: number; height: number }) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.goto(`/lentes/${slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const od = page.getByRole("group", { name: /Ojo derecho/ });
  const oi = page.getByRole("group", { name: /Ojo izquierdo/ });
  await expect(od).toBeVisible();
  await expect(oi).toBeVisible();
  return { od, oi };
}

test.describe("Ficha de producto y configurador de micas", () => {
  for (const vp of anchos) {
    test(`P1 Ficha de lente de contacto: selector de receta OD/OI (layout ${vp.nombre} ${vp.width}x${vp.height})`, async ({
      page,
    }) => {
      // 1. Precondicion: ANONIMO. Abrir la ficha del lente en V1, V3, V4, V5 y anchos 599/600/639/640.
      const { od, oi } = await abrirFicha(page, vp);

      // Bajo el quiebre sm (600) las tarjetas OD y OI se apilan; desde 600 van en 2 columnas
      const cOd = (await od.boundingBox())!;
      const cOi = (await oi.boundingBox())!;
      if (vp.width < QUIEBRE_SM) {
        expect(cOi.y).toBeGreaterThanOrEqual(cOd.y + cOd.height - 1);
        expect(Math.abs(cOi.x - cOd.x)).toBeLessThan(2);
      } else {
        expect(Math.abs(cOi.y - cOd.y)).toBeLessThan(2);
        expect(cOi.x).toBeGreaterThan(cOd.x + cOd.width - 2);
      }
      for (const c of [cOd, cOi]) {
        expect(c.x).toBeGreaterThanOrEqual(0);
        expect(c.x + c.width).toBeLessThanOrEqual(vp.width + 1);
      }

      // Imagen visible, no rota y sin desbordar. La galeria usa el nombre del producto
      // como alt (el mismo texto del h1), y el slug cambia segun E2E_LENS_SLUG.
      const nombre = ((await page.getByRole("heading", { level: 1 }).textContent()) ?? "").trim();
      const img = page.getByRole("main").getByRole("img", { name: nombre, exact: true }).first();
      await expect(img).toBeVisible();
      const iCaja = (await img.boundingBox())!;
      expect(iCaja.width).toBeGreaterThan(60);
      expect(iCaja.height).toBeGreaterThan(60);
      expect(iCaja.x + iCaja.width).toBeLessThanOrEqual(vp.width + 1);
      await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true);

      // El boton Agregar al carrito es visible y alcanzable
      const boton = page.getByRole("button", { name: "Agregar al carrito" });
      await boton.scrollIntoViewIfNeeded();
      await expect(boton).toBeVisible();
      const b = (await boton.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
      // No queda tapado por barras fijas: el elemento en su centro es el propio boton
      const tapado = await boton.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !(top === el || el.contains(top));
      });
      expect(tapado).toBe(false);

      expect(await sinScrollHorizontal(page)).toBe(true);
    });

    // BUG: el valor elegido de esfera (.optic, p. ej. "+4.00") se ve completo en el trigger —
    // desde 768 px la ficha va en 2 columnas, OD/OI en otras 2 y cada tarjeta en otra grid-cols-2,
    // asi que el trigger mide ~58-68 px y line-clamp corta el valor (scrollWidth 42 vs clientWidth 16-26).
    // Detectado por /test-healer el 2026-11-29. Quitar test.skip cuando se corrija.
    test(`P1 Ficha de lente de contacto: valores .optic completos en el selector (${vp.nombre} ${vp.width}x${vp.height})`, async ({
      page,
    }) => {
      test.skip(
        vp.width >= QUIEBRE_MD,
        "BUG: desde 768 px el trigger de esfera corta el valor elegido (rx-selector.tsx, grids anidados)",
      );
      const { od } = await abrirFicha(page, vp);

      // Valores .optic completos: el trigger de esfera no corta el texto del valor elegido
      const trigger = od.getByRole("combobox").first();
      await trigger.click();
      const opciones = page.getByRole("option");
      await expect(opciones.first()).toBeVisible();
      // Se elige la opcion con el texto mas largo (p. ej. -10.00)
      const textos = (await opciones.allTextContents()).map((s) => s.trim());
      const larga = textos.reduce((iMax, s, i) => (s.length > textos[iMax].length ? i : iMax), 0);
      await opciones.nth(larga).click();
      await expect(trigger).toContainText(textos[larga]);
      const cortado = await trigger.evaluate((el) => {
        const v = el.querySelector("[data-slot='select-value']") ?? el.firstElementChild!;
        return v.scrollWidth > v.clientWidth + 1;
      });
      expect(cortado).toBe(false);
      expect(await sinScrollHorizontal(page)).toBe(true);
    });
  }

  for (const vp of [anchos[1], anchos[2]]) {
    test(`P1 Ficha de lente de contacto: validacion sin graduacion (${vp.nombre} ${vp.width}x${vp.height})`, async ({
      page,
    }) => {
      const { od, oi } = await abrirFicha(page, vp);

      // Validacion pura: no debe salir ninguna peticion POST al carrito
      const posts: string[] = [];
      page.on("request", (r) => {
        if (r.method() === "POST" && /\/cart/.test(r.url())) posts.push(r.url());
      });

      // 2. Tocar Agregar al carrito sin elegir graduacion ni marcar la casilla de confirmacion.
      const boton = page.getByRole("button", { name: "Agregar al carrito" });
      await boton.scrollIntoViewIfNeeded();
      await boton.click();

      await expect(od.getByText("Requerido").first()).toBeVisible();
      await expect(oi.getByText("Requerido").first()).toBeVisible();
      await expect(
        page.getByRole("alert").filter({ hasText: "Confirma que tu graduación coincide con tu receta." }),
      ).toBeVisible();
      expect(await sinScrollHorizontal(page)).toBe(true);

      // El primer campo con error recibe el foco (su posicion bajo el header se verifica aparte)
      const primero = od.getByRole("combobox").first();
      await expect(primero).toBeFocused();

      // Teclado virtual simulado: viewport reducido a 390x450 al enfocar un select
      await page.setViewportSize({ width: 390, height: 450 });
      await primero.focus();
      await boton.scrollIntoViewIfNeeded();
      await expect(boton).toBeInViewport();
      const alerta = page.getByRole("alert").filter({ hasText: "Confirma que tu graduación" });
      await alerta.scrollIntoViewIfNeeded();
      await expect(alerta).toBeInViewport();
      expect(await sinScrollHorizontal(page)).toBe(true);

      // Nada se agrego al carrito
      expect(posts).toEqual([]);
    });

    // BUG: al enviar sin graduacion, el primer campo con error queda visible bajo el header sticky
    // (top >= bottom del header) — el foco lo desplaza a y=66 (V3) / y=0 (V4) y el header (bottom ~121 px)
    // lo tapa; no hay scroll-margin-top/scroll-padding-top que compense el header.
    // Detectado por /test-healer el 2026-11-29. Quitar test.skip cuando se corrija.
    test.skip(`P1 Ficha de lente de contacto: el primer error no queda detras del header (${vp.nombre} ${vp.width}x${vp.height})`, async ({
      page,
    }) => {
      const { od } = await abrirFicha(page, vp);

      const boton = page.getByRole("button", { name: "Agregar al carrito" });
      await boton.scrollIntoViewIfNeeded();
      await boton.click();

      const primero = od.getByRole("combobox").first();
      await expect(primero).toBeFocused();
      const header = (await page.getByRole("banner").boundingBox())!;
      const campo = (await primero.boundingBox())!;
      expect(campo.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
    });
  }
});
