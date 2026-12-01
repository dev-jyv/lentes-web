// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario SESION (storageState por defecto): solo lectura.
// Abrir /recompra/[id] solo hace GET /me/orders/{id} (components/tienda/reorder.tsx); la escritura
// (POST reorder) solo ocurre al pulsar "Agregar al carrito", que este test NUNCA pulsa.

// V1 320, V3 390, V5 768, 1023/1024 (quiebre lg). Un test por ancho para caber en 60 s.
const ANCHOS = [320, 390, 768, 1023, 1024];

async function sinScrollHorizontal(page: Page, donde: string) {
  const m = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect(m.scroll, `scroll horizontal en ${donde}`).toBeLessThanOrEqual(m.inner);
}

test.describe("Cuenta (SESION, solo lectura)", () => {
  for (const ancho of ANCHOS) {
    test(`U3 Pedidos, detalle y recompra a ${ancho}px`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: ancho, height: 844 });

      // Red de seguridad: se cuentan escrituras hacia la API (excluye telemetria y /auth/v1/)
      const escrituras: string[] = [];
      page.on("request", (req) => {
        if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method())) return;
        const url = req.url();
        if (/posthog|sentry|\/auth\/v1\//i.test(url)) return;
        if (url.includes("/v1/")) escrituras.push(`${req.method()} ${new URL(url).pathname.replace(/[0-9a-f-]{36}/g, ":id")}`);
      });

      // 1. Precondicion: SESION. Abrir /cuenta/pedidos
      await page.goto("/cuenta/pedidos");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      const detalle = page.getByRole("main").locator('a[href^="/cuenta/pedidos/"]').first();
      const hayPedidos = await detalle
        .waitFor({ state: "visible", timeout: 20_000 })
        .then(() => true)
        .catch(() => false);
      test.skip(!hayPedidos, "La cuenta no tiene pedidos");

      // Listado: sin desborde y botones de la tarjeta >= 44 px
      await sinScrollHorizontal(page, "/cuenta/pedidos");
      const botones = page.getByRole("main").locator('li a[href^="/cuenta/pedidos/"], li a[href^="/recompra/"]');
      for (const b of await botones.all()) {
        const box = (await b.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width).toBeLessThanOrEqual(ancho + 1);
      }
      // Importes de las tarjetas dentro del viewport
      for (const t of await page.getByRole("main").locator("li .font-display").all()) {
        const box = (await t.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(ancho + 1);
      }

      // Id del pedido en tiempo de ejecucion (no se hardcodea)
      const href = (await detalle.getAttribute("href"))!;
      await detalle.click();
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      await expect(page.getByRole("heading", { level: 1, name: /^Pedido / })).toBeVisible({ timeout: 20_000 });
      await sinScrollHorizontal(page, "detalle de pedido");

      // Cuadricula: apila bajo 1024 y [minmax(0,1fr)_320px] desde 1024
      const main = page.getByRole("main");
      const cuadricula = main.locator("div.grid", { has: page.locator("#order-items") }).last();
      const cols = await cuadricula.evaluate((el) =>
        getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).map((c) => parseFloat(c)),
      );
      if (ancho >= 1024) {
        expect(cols).toHaveLength(2);
        expect(Math.round(cols[1])).toBe(320);
      } else {
        expect(cols).toHaveLength(1);
      }

      // Linea de pasos: vertical bajo 640 y en fila desde 640 (si el estado la muestra)
      const pasos = main.getByRole("list", { name: "Avance del pedido" });
      if (await pasos.count()) {
        const dir = await pasos.evaluate((el) => getComputedStyle(el).flexDirection);
        expect(dir).toBe(ancho >= 640 ? "row" : "column");
        const caja = (await pasos.boundingBox())!;
        const items = await pasos.locator("> li").all();
        expect(items).toHaveLength(4);
        for (const li of items) {
          const b = (await li.boundingBox())!;
          expect(b.x + b.width).toBeLessThanOrEqual(caja.x + caja.width + 1);
          // Etiqueta sin truncar ni desbordar su caja
          const etiqueta = li.locator("span").nth(1);
          const sinTruncar = await etiqueta.evaluate((e) => e.scrollWidth <= e.clientWidth + 1);
          expect(sinTruncar).toBe(true);
          const eb = (await etiqueta.boundingBox())!;
          expect(eb.x + eb.width).toBeLessThanOrEqual(ancho + 1);
        }
        // En fila, los 4 pasos comparten la misma altura de linea; en columna, se apilan
        const tops = new Set(await Promise.all(items.map(async (li) => Math.round((await li.boundingBox())!.y))));
        expect(tops.size).toBe(ancho >= 640 ? 1 : 4);
      }

      // Importes en MXN alineados a la derecha (todos los dd del desglose comparten borde derecho)
      const dds = await main.locator("section[aria-labelledby=order-breakdown] dd").all();
      expect(dds.length).toBeGreaterThan(0);
      const derechos = await Promise.all(
        dds.map(async (d) => {
          const b = (await d.boundingBox())!;
          return Math.round(b.x + b.width);
        }),
      );
      expect(new Set(derechos).size).toBe(1);
      for (const d of dds) expect(await d.textContent()).toMatch(/\$|gratis/i);

      // Lista de articulos sin desborde
      for (const li of await main.locator("section[aria-labelledby=order-items] li").all()) {
        const b = (await li.boundingBox())!;
        expect(b.x + b.width).toBeLessThanOrEqual(ancho + 1);
      }

      // Boton de recompra >= 44 px (solo existe si el pedido es recomprable)
      const recompra = main.getByRole("link", { name: "Volver a pedir" });
      if (await recompra.count()) {
        const b = (await recompra.first().boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(44);

        // /recompra/[id]: solo vista previa, sin pulsar "Agregar al carrito"
        const destino = (await recompra.first().getAttribute("href"))!;
        await page.goto(destino);
        await expect(page.getByRole("heading", { level: 1, name: "Vuelve a pedir tus lentes" })).toBeVisible({ timeout: 20_000 });
        await sinScrollHorizontal(page, "vista previa de recompra");
        for (const li of await page.getByRole("main").locator("ul > li").all()) {
          const lb = (await li.boundingBox())!;
          expect(lb.x).toBeGreaterThanOrEqual(-1);
          expect(lb.x + lb.width).toBeLessThanOrEqual(ancho + 1);
        }
        const agregar = page.getByRole("button", { name: "Agregar al carrito" });
        await expect(agregar).toBeVisible();
        const ab = (await agregar.boundingBox())!;
        expect(ab.height).toBeGreaterThanOrEqual(44);
        expect(ab.x + ab.width).toBeLessThanOrEqual(ancho + 1);
      } else {
        test.info().annotations.push({ type: "hallazgo", description: "El primer pedido no es recomprable: vista previa de recompra no cubierta" });
      }

      // Ninguna escritura hacia la API en todo el recorrido
      expect(escrituras).toEqual([]);
    });
  }
});
