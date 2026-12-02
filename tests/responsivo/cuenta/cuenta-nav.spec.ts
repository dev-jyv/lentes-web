// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario SESION (storageState por defecto del proyecto): estrictamente de solo lectura.
// Solo se navega con goto; no se pulsa guardar, eliminar ni cerrar sesion.

// Subpaginas del panel (app/(cuenta)/cuenta/(panel)). /cuenta/contrasena queda fuera del panel y no lleva menu.
const RUTAS = [
  { ruta: "/cuenta", etiqueta: "Resumen" },
  { ruta: "/cuenta/perfil", etiqueta: "Datos personales" },
  { ruta: "/cuenta/direcciones", etiqueta: "Direcciones" },
  { ruta: "/cuenta/pedidos", etiqueta: "Pedidos" },
  { ruta: "/cuenta/recetas", etiqueta: "Recetas" },
  { ruta: "/cuenta/favoritos", etiqueta: "Favoritos" },
];

// V1 320, V3 390, 599/600 (quiebre sm real del proyecto), 639/640 (quiebre sm del plan), V5 768, 1023/1024 (quiebre lg)
const ANCHOS = [320, 390, 599, 600, 639, 640, 768, 1023, 1024];

const menu = (page: Page) => page.getByRole("navigation", { name: "Mi cuenta", exact: true });

test.describe("Cuenta (SESION, solo lectura)", () => {
  for (const ancho of ANCHOS) {
    test(`U1 Navegacion de cuenta: pestanas horizontales (<1024) y menu lateral (>=1024) a ${ancho}px`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: ancho, height: 844 });

      // Red de seguridad: se cuentan escrituras hacia la API (excluye telemetria y refresco de sesion)
      const escrituras: string[] = [];
      page.on("request", (req) => {
        if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method())) return;
        const url = req.url();
        if (/posthog|sentry|supabase/i.test(url)) return;
        if (url.includes("/v1/")) escrituras.push(`${req.method()} ${new URL(url).pathname}`);
      });

      const esLateral = ancho >= 1024;

      // 1. Precondicion: SESION. Abrir /cuenta y subpaginas
      for (const { ruta, etiqueta } of RUTAS) {
        await page.goto(ruta);
        const nav = menu(page);
        await expect(nav).toBeVisible();
        const activo = nav.locator("[aria-current=page]");
        await expect(activo).toHaveCount(1);
        await expect(activo).toHaveText(etiqueta);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

        // Sin scroll horizontal de pagina
        const medidas = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          inner: window.innerWidth,
        }));
        expect(medidas.scroll, `scroll horizontal en ${ruta}`).toBeLessThanOrEqual(medidas.inner);

        // Alto minimo 44 px en todos los enlaces del menu
        for (const enlace of await nav.getByRole("link").all()) {
          const b = (await enlace.boundingBox())!;
          expect(b.height).toBeGreaterThanOrEqual(44);
        }

        const estilo = await nav.evaluate((el) => {
          const cs = getComputedStyle(el);
          const aside = el.parentElement!;
          const acs = getComputedStyle(aside);
          return {
            maskImage: cs.maskImage,
            overflowX: cs.overflowX,
            asidePosition: acs.position,
            asideTop: acs.top,
            filas: new Set(Array.from(el.querySelectorAll("li")).map((li) => Math.round(li.getBoundingClientRect().top))).size,
          };
        });

        if (esLateral) {
          // Menu lateral: vertical, sticky top-36 (144 px), sin mascara y sin scroll propio
          expect(estilo.asidePosition).toBe("sticky");
          expect(estilo.asideTop).toBe("144px");
          expect(estilo.maskImage).toBe("none");
          expect(estilo.overflowX).toBe("visible");
          expect(estilo.filas).toBe(6);
        } else {
          // Pestanas: una sola fila con scroll horizontal propio; no sticky
          expect(estilo.overflowX).toBe("auto");
          expect(estilo.asidePosition).not.toBe("sticky");
          expect(estilo.filas).toBe(1);

          // La barra no ocupa un tercio de pantalla ni se duplica con el menu lateral
          expect(await menu(page).count()).toBe(1);
          const nb = (await nav.boundingBox())!;
          expect(nb.height).toBeLessThan(844 / 3);

          // La pestana activa queda dentro del contenedor tras cargar (HAL-11)
          const ab = (await activo.boundingBox())!;
          expect(ab.x).toBeGreaterThanOrEqual(nb.x - 1);
          expect(ab.x + ab.width).toBeLessThanOrEqual(nb.x + nb.width + 1);

          // Si hay contenido oculto, la barra desliza y existe la mascara de degradado
          const desliza = await nav.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
          if (desliza) {
            await expect.poll(() => nav.evaluate((el) => getComputedStyle(el).maskImage)).not.toBe("none");
          }
        }
      }

      // Menu lateral sticky: tras bajar la pagina no queda detras del header
      if (esLateral) {
        await page.goto("/cuenta/perfil");
        await expect(menu(page)).toBeVisible();
        // El sticky solo actua dentro de su bloque contenedor (la rejilla del panel), asi que se alarga
        // la columna de contenido (hermana del aside) en el DOM; alargar <body> no basta. Sin tocar datos.
        await menu(page).evaluate((el) => {
          (el.parentElement!.nextElementSibling as HTMLElement).style.minHeight = "3000px";
          window.scrollTo(0, 600);
        });
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
        const aside = (await menu(page).evaluateHandle((el) => el.parentElement!)).asElement()!;
        await expect
          .poll(async () => {
            const ab = (await aside.boundingBox())!;
            const header = (await page.getByRole("banner").boundingBox())!;
            return ab.y - (header.y + header.height);
          })
          .toBeGreaterThanOrEqual(-1);
      }

      // Resumen: sm:grid-cols-3 pasa de 1 a 3 columnas en el quiebre sm sin tarjetas cortadas
      await page.goto("/cuenta");
      // El menu de cuenta tambien vive dentro de <main> y enlaza a /cuenta/perfil: la cuadricula de
      // tarjetas es la que tiene esos enlaces como hijos directos (AccountOverview, tras cargar datos).
      const cuadricula = page.getByRole("main").locator('div.grid:has(> a[href="/cuenta/perfil"])');
      await expect(cuadricula).toBeVisible({ timeout: 15_000 });
      await expect
        .poll(() => cuadricula.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length))
        // El quiebre sm del proyecto es 600 px (--breakpoint-sm en app/globals.css), no 640 como dice el plan
        .toBe(ancho >= 600 ? 3 : 1);
      for (const href of ["/cuenta/perfil", "/cuenta/direcciones", "/cuenta/recetas"]) {
        const tarjeta = cuadricula.locator(`> a[href="${href}"]`);
        await expect(tarjeta).toBeVisible();
        const b = (await tarjeta.boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(-1);
        expect(b.x + b.width).toBeLessThanOrEqual(ancho + 1);
      }

      // Ninguna escritura hacia la API en todo el recorrido
      expect(escrituras).toEqual([]);
    });
  }
});
