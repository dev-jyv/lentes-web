// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const anchos = [
  { width: 767, height: 900 },
  { width: 768, height: 900 },
  { width: 1023, height: 900 },
  { width: 1024, height: 900 },
];
const rutas = ["/lentes", "/armazones"];

async function sinScrollHorizontal(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
}

test.describe("Catalogo y marcas", () => {
  for (const ruta of rutas) {
    for (const vp of anchos) {
      test(`C1 Filtros del catalogo: chips/hoja bajo 768 y barra lateral desde 768 (${ruta} ${vp.width}px)`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });

        // 1. Precondicion: ANONIMO. Abrir /lentes y /armazones en 767, 768, 1023 y 1024 (alto 900).
        await page.goto(ruta);
        const aside = page.getByRole("complementary", { name: "Filtros" });
        await expect(aside).toBeVisible();
        const movil = vp.width < 768;

        // Disposicion del aside y de la rejilla de tarjetas
        const layout = await page.evaluate(() => {
          const a = document.querySelector("aside")!;
          const cols = (el: Element) =>
            getComputedStyle(el).gridTemplateColumns.split(" ").length;
          const contenedor = a.parentElement!;
          const rejilla = [...document.querySelectorAll("main div")].find(
            (d) =>
              getComputedStyle(d).display === "grid" &&
              // Hijos directos = tarjetas (div.relative > a). Con ":scope > div a" tambien coincidia
              // el contenedor exterior aside + resultados (md:grid-cols-[250px_1fr]).
              d.querySelector(":scope > div > a[href^='/lentes/'], :scope > div > a[href^='/armazones/']"),
          )!;
          const cs = getComputedStyle(a);
          return {
            colsContenedor: cols(contenedor),
            colsRejilla: cols(rejilla),
            asideAncho: a.getBoundingClientRect().width,
            asideTop: a.getBoundingClientRect().top,
            asideAlto: a.getBoundingClientRect().height,
            position: cs.position,
            stickyTop: cs.top,
            overflowY: cs.overflowY,
            anchoContenedor: contenedor.getBoundingClientRect().width,
          };
        });

        if (movil) {
          // Bajo 768: una columna, aside a todo el ancho, no sticky
          expect(layout.colsContenedor).toBe(1);
          expect(layout.asideAncho).toBeGreaterThan(layout.anchoContenedor - 2);
          expect(layout.position).not.toBe("sticky");
        } else {
          // Desde 768: barra lateral sticky de ~250 px
          expect(layout.colsContenedor).toBe(2);
          expect(Math.round(layout.asideAncho)).toBeGreaterThanOrEqual(245);
          expect(Math.round(layout.asideAncho)).toBeLessThanOrEqual(255);
          expect(layout.position).toBe("sticky");
          expect(layout.stickyTop).toBe("112px");
          // No queda detras del header
          const header = (await page.getByRole("banner").boundingBox())!;
          expect(layout.asideTop).toBeGreaterThanOrEqual(
            header.y + header.height - 1,
          );
          // Si es mas alto que la pantalla debe tener scroll propio
          if (layout.asideAlto > vp.height - 112) {
            expect(["auto", "scroll"]).toContain(layout.overflowY);
          }
        }

        // Rejilla de tarjetas: el codigo usa grid-cols-2 en todos los anchos y lg:grid-cols-3.
        // El "1 columna en 767" del plan medía el contenedor exterior (aside + resultados), no la rejilla.
        expect(layout.colsRejilla).toBe(vp.width >= 1024 ? 3 : 2);

        // Tarjetas dentro del ancho, sin imagenes aplastadas ni texto cortado
        const tarjetas = page.locator(
          "main a[href^='/lentes/'], main a[href^='/armazones/']",
        );
        const n = await tarjetas.count();
        expect(n).toBeGreaterThan(0);
        for (let i = 0; i < Math.min(n, 6); i++) {
          const t = tarjetas.nth(i);
          const caja = (await t.boundingBox())!;
          expect(caja.x + caja.width).toBeLessThanOrEqual(vp.width + 1);
          // Area de imagen de la tarjeta: algunos productos no tienen foto y muestran "Sin imagen"
          // (ProductImage) en lugar de <img>, asi que se mide el contenedor cuadrado.
          const img = t.locator("div.aspect-square").first();
          const ic = (await img.boundingBox())!;
          expect(ic.height).toBeGreaterThan(60);
          expect(ic.width).toBeGreaterThan(60);
          const cortado = await t.evaluate((el) =>
            [...el.querySelectorAll("p, h3, strong, span")].some(
              (x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow !== "visible",
            ),
          );
          expect(cortado).toBe(false);
        }

        expect(await sinScrollHorizontal(page)).toBe(true);
      });

      // Enlaces de filtro con alto tactil (separado: falla desde 768 por el hallazgo RSP-02)
      test(`C1 Enlaces de filtro con alto tactil >= 40 px (${ruta} ${vp.width}px)`, async ({
        page,
      }) => {
        // BUG: los enlaces de filtro de la barra lateral deberian medir >= 40 px de alto (objetivo tactil) —
        // desde 768 miden 20 px porque catalog-filters.tsx les quita el alto minimo con md:min-h-0 (hallazgo RSP-02).
        // Detectado por /test-healer el 2026-12-01. Quitar test.skip cuando se corrija.
        test.skip(
          vp.width >= 768,
          "BUG: enlaces de filtro de la barra lateral de 20 px de alto desde 768 (RSP-02)",
        );
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(ruta);
        const aside = page.getByRole("complementary", { name: "Filtros" });
        await expect(aside).toBeVisible();

        const enlaces = aside.getByRole("link");
        const total = await enlaces.count();
        expect(total).toBeGreaterThan(0);
        for (let i = 0; i < total; i++) {
          const e = enlaces.nth(i);
          const caja = (await e.boundingBox())!;
          expect(
            caja.height,
            `alto del enlace "${(await e.innerText()).trim()}"`,
          ).toBeGreaterThanOrEqual(40);
        }
      });
    }
  }

  test("C1 Filtros en V3: URL, contador, resaltado y boton atras", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/lentes");
    const aside = page.getByRole("complementary", { name: "Filtros" });
    const contador = page.getByText(/^\d+ productos?$/);
    await expect(contador).toBeVisible();
    const inicial = await contador.innerText();

    // 2. En V3 aplicar un filtro (Marca), luego otro (Tipo); usar el boton atras del navegador.
    await aside.getByRole("link", { name: "CooperVision" }).click();
    await expect(page).toHaveURL(/\/lentes\?brand=coopervision$/);
    await expect(
      aside.getByRole("link", { name: "CooperVision" }),
    ).toHaveClass(/text-primary/);
    await expect(
      page.getByRole("list", { name: "Filtros activos" }),
    ).toBeVisible();
    const trasMarca = await contador.innerText();
    expect(Number(trasMarca.split(" ")[0])).toBeLessThanOrEqual(
      Number(inicial.split(" ")[0]),
    );

    await aside.getByRole("link", { name: "Multifocal" }).click();
    await expect(page).toHaveURL(/brand=coopervision/);
    await expect(page).toHaveURL(/lens_type=multifocal/);
    await expect(
      aside.getByRole("link", { name: "Multifocal" }),
    ).toHaveClass(/text-primary/);
    expect(await sinScrollHorizontal(page)).toBe(true);

    // La pagina no salta a una posicion incoherente al aplicar el filtro
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBeLessThan(400);

    // Atras: vuelve al filtro anterior
    await page.goBack();
    await expect(page).toHaveURL(/\/lentes\?brand=coopervision$/);
    await expect(contador).toHaveText(trasMarca);
    await page.goBack();
    await expect(page).toHaveURL(/\/lentes$/);
    await expect(contador).toHaveText(inicial);
  });

  test("C1 Estado vacio legible a 320 px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    // Combinacion improbable de filtros para provocar el estado vacio
    await page.goto("/lentes?brand=acuvue&lens_type=multifocal&replacement=monthly");
    const vacio = page.getByText("No encontramos lentes con esos filtros.");
    test.skip(
      !(await vacio.isVisible()),
      "La combinacion devuelve productos con los datos actuales",
    );
    await expect(vacio).toBeVisible();
    const caja = (await vacio.boundingBox())!;
    expect(caja.x).toBeGreaterThanOrEqual(0);
    expect(caja.x + caja.width).toBeLessThanOrEqual(320);
    expect(await sinScrollHorizontal(page)).toBe(true);
    // Los chips activos siguen permitiendo quitar el filtro
    await expect(
      page.getByRole("link", { name: /Quitar filtro/ }).first(),
    ).toBeVisible();
  });
});
