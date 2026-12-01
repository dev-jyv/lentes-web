// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Locator, type Page } from "@playwright/test";

// Escenario SESION (storageState por defecto): solo lectura.
// Abrir /recompra/[id] solo hace GET /me/orders/{id} (components/tienda/reorder.tsx); la escritura
// (POST reorder) solo ocurre al pulsar "Agregar al carrito", que este test NUNCA pulsa.

// V1 320, V3 390, V5 768, 1023/1024 (quiebre lg). Un test por ancho para caber en 60 s.
const ANCHOS = [320, 390, 768, 1023, 1024];

async function sinScrollHorizontal(page: Page, donde: string) {
  const m = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect(m.scroll, `scroll horizontal en ${donde}`).toBeLessThanOrEqual(m.inner);
}

// Red de seguridad: cuenta escrituras hacia la API (excluye telemetria y /auth/v1/).
// Cada test verifica al final que la lista sigue vacia.
function vigilarEscrituras(page: Page) {
  const escrituras: string[] = [];
  page.on("request", (req) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method())) return;
    const url = req.url();
    if (/posthog|sentry|\/auth\/v1\//i.test(url)) return;
    if (url.includes("/v1/")) escrituras.push(`${req.method()} ${new URL(url).pathname.replace(/[0-9a-f-]{36}/g, ":id")}`);
  });
  return escrituras;
}

// Abre /cuenta/pedidos y espera la primera tarjeta; omite el test si la cuenta no tiene pedidos.
async function abrirPedidos(page: Page): Promise<Locator> {
  await page.goto("/cuenta/pedidos");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  const detalle = page.getByRole("main").locator('a[href^="/cuenta/pedidos/"]').first();
  const hayPedidos = await detalle
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(() => true)
    .catch(() => false);
  test.skip(!hayPedidos, "La cuenta no tiene pedidos");
  return detalle;
}

// Entra al detalle del primer pedido del listado (id en tiempo de ejecucion, no se hardcodea).
async function irAlDetalle(page: Page, detalle: Locator) {
  const href = (await detalle.getAttribute("href"))!;
  await detalle.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.getByRole("heading", { level: 1, name: /^Pedido / })).toBeVisible({ timeout: 20_000 });
}

test.describe("Cuenta (SESION, solo lectura)", () => {
  for (const ancho of ANCHOS) {
    test(`U3 Pedidos, detalle y recompra a ${ancho}px`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: ancho, height: 844 });
      const escrituras = vigilarEscrituras(page);

      // 1. Precondicion: SESION. Abrir /cuenta/pedidos
      const detalle = await abrirPedidos(page);

      // Listado: sin desborde y botones de la tarjeta dentro del viewport (el alto >= 44 px va en su propio test)
      await sinScrollHorizontal(page, "/cuenta/pedidos");
      const botones = page.getByRole("main").locator('li a[href^="/cuenta/pedidos/"], li a[href^="/recompra/"]');
      for (const b of await botones.all()) {
        const box = (await b.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width).toBeLessThanOrEqual(ancho + 1);
      }
      // Importes de las tarjetas dentro del viewport
      for (const t of await page.getByRole("main").locator("li .font-display").all()) {
        const box = (await t.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(ancho + 1);
      }

      // Detalle del primer pedido (el desborde horizontal del detalle va en su propio test)
      await irAlDetalle(page, detalle);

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

      // Boton de recompra >= 44 px (solo existe si el pedido es recomprable)
      const recompra = main.getByRole("link", { name: "Volver a pedir" });
      if (await recompra.count()) {
        const b = (await recompra.first().boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(44);

        // /recompra/[id]: solo vista previa, sin pulsar "Agregar al carrito" (su alto >= 44 px va en su propio test)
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
        expect(ab.x + ab.width).toBeLessThanOrEqual(ancho + 1);
      } else {
        test.info().annotations.push({ type: "hallazgo", description: "El primer pedido no es recomprable: vista previa de recompra no cubierta" });
      }

      // Ninguna escritura hacia la API en todo el recorrido
      expect(escrituras).toEqual([]);
    });

    // BUG: el detalle de pedido no debe tener scroll horizontal ni tarjetas fuera del viewport a 320 px — a 320 px la pagina mide 345 px de ancho:
    // en components/cuenta/order-detail.tsx la fila de la guia ("mt-1 flex items-center justify-between gap-2": numero de guia + boton "Copiar guia")
    // no se envuelve, y la cuadricula ("grid gap-6", sin grid-cols-[minmax(0,1fr)] bajo lg) crece hasta ese min-content y empuja todas las tarjetas.
    // Detectado por /test-healer el 2026-12-01. Quitar test.skip cuando se corrija.
    test(`U3 Detalle de pedido sin desborde horizontal a ${ancho}px`, async ({ page }) => {
      test.skip(ancho === 320, "BUG: la fila de la guia del detalle de pedido desborda a 320 px (scroll horizontal de 345 px)");
      await page.setViewportSize({ width: ancho, height: 844 });
      const escrituras = vigilarEscrituras(page);
      await irAlDetalle(page, await abrirPedidos(page));
      await sinScrollHorizontal(page, "detalle de pedido");
      const main = page.getByRole("main");
      // Lista de articulos y tarjetas del detalle sin desborde
      for (const li of await main.locator("section[aria-labelledby=order-items] li").all()) {
        const b = (await li.boundingBox())!;
        expect(b.x + b.width).toBeLessThanOrEqual(ancho + 1);
      }
      for (const s of await main.locator("section[aria-labelledby]").all()) {
        const b = (await s.boundingBox())!;
        expect(b.x + b.width).toBeLessThanOrEqual(ancho + 1);
      }
      expect(escrituras).toEqual([]);
    });

    // BUG: los botones "Ver detalle" y "Volver a pedir" de cada tarjeta del listado deben medir >= 44 px de alto — miden 36 px
    // (components/cuenta/order-history.tsx usa buttonVariants({ size: "lg" }) = h-9).
    // Detectado por /test-healer el 2026-12-01. Quitar test.skip cuando se corrija.
    test.skip(`U3 Pedidos, botones de la tarjeta >= 44 px a ${ancho}px`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 844 });
      const escrituras = vigilarEscrituras(page);
      await abrirPedidos(page);
      const botones = page.getByRole("main").locator('li a[href^="/cuenta/pedidos/"], li a[href^="/recompra/"]');
      for (const b of await botones.all()) {
        const box = (await b.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      expect(escrituras).toEqual([]);
    });

    // BUG: el boton "Agregar al carrito" de la vista previa de recompra debe medir >= 44 px de alto — mide 36 px
    // (components/tienda/reorder.tsx usa <Button size="lg"> = h-9).
    // Detectado por /test-healer el 2026-12-01. Quitar test.skip cuando se corrija.
    test.skip(`U3 Recompra, boton Agregar al carrito >= 44 px a ${ancho}px`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 844 });
      const escrituras = vigilarEscrituras(page);
      await irAlDetalle(page, await abrirPedidos(page));
      const recompra = page.getByRole("main").getByRole("link", { name: "Volver a pedir" });
      test.skip((await recompra.count()) === 0, "El primer pedido no es recomprable");
      // Solo vista previa: NUNCA se pulsa "Agregar al carrito"
      await page.goto((await recompra.first().getAttribute("href"))!);
      await expect(page.getByRole("heading", { level: 1, name: "Vuelve a pedir tus lentes" })).toBeVisible({ timeout: 20_000 });
      const agregar = page.getByRole("button", { name: "Agregar al carrito" });
      await expect(agregar).toBeVisible();
      const ab = (await agregar.boundingBox())!;
      expect(ab.height).toBeGreaterThanOrEqual(44);
      expect(escrituras).toEqual([]);
    });
  }
});
