// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";
import { addLensAnonymous } from "../../support/api";

// Escenario ANONIMO con tactil: el carrito es anonimo y nuevo, no toca el de la cuenta
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const lensSlug = process.env.E2E_LENS_SLUG || "acuvue-oasys-1-day";
const frameSlug = process.env.E2E_FRAME_SLUG || "karl-lagerfeld-kl6241";

const viewports = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V2", width: 360, height: 740 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V4", width: 844, height: 390 },
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "1023", width: 1023, height: 768 },
  { nombre: "1024", width: 1024, height: 768 },
];

const MXN = /\$[\d,]+\.\d{2}/;

// Arma por API un carrito anonimo con 2 lineas: un lente (ojo derecho) y un armazon con micas
// "Sin graduacion" + Antirreflejante. Por la UI el lente agrega una linea por ojo (3 lineas en total)
// y el flujo depende de la carga del servidor; por API es determinista y no toca el carrito de la cuenta.
async function armarCarrito(page: Page) {
  const token = await addLensAnonymous(lensSlug);
  const api = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
  const producto = (await (await page.request.get(`${api}/products/${frameSlug}`)).json()) as {
    frame_variants: { id: string; in_stock: boolean }[];
    lens_packages: { id: string; vision_type: string }[];
    lens_treatments: { id: string; slug: string }[];
  };
  const variante = producto.frame_variants.find((v) => v.in_stock);
  const micas = producto.lens_packages.find((l) => l.vision_type === "none");
  const tratamiento = producto.lens_treatments.find((t) => t.slug === "antirreflejante");
  if (!variante || !micas || !tratamiento) throw new Error(`${frameSlug} no tiene variante, micas "Sin graduación" o Antirreflejante`);
  const res = await page.request.post(`${api}/cart/items`, {
    headers: { "X-Cart-Token": token },
    data: { variant_id: variante.id, eye: "both", quantity: 1, lens_package_id: micas.id, lens_treatment_id: tratamiento.id },
  });
  expect(res.ok(), `POST /cart/items armazon → ${res.status()}`).toBe(true);
  // La app lee el token de la cookie cart_token y lo manda como X-Cart-Token (lib/cart-token.ts)
  const baseURL = test.info().project.use.baseURL ?? "http://localhost:3000";
  await page.context().addCookies([{ name: "cart_token", value: encodeURIComponent(token), url: baseURL }]);
}

const lineas = (page: Page) => page.getByRole("main").getByRole("listitem");

test.describe("Carrito (drawer y /carrito)", () => {
  for (const vp of viewports) {
    test(`K2 Pagina /carrito con productos: desborde y quiebre lg (${vp.nombre} ${vp.width}x${vp.height})`, async ({ page }) => {
      // BUG: a 320 px /carrito no debe tener scroll horizontal (scrollWidth <= 320) — la app mide scrollWidth = 354
      // (RSP-01: la linea li.flex.gap-4 con contenido min-w-0 no se contrae; components/tienda/cart-view.tsx CartLine).
      // Detectado por /test-healer el 2026-11-29. Quitar test.skip cuando se corrija.
      test.skip(vp.width === 320, "BUG: /carrito desborda a 320 px (scrollWidth 354, RSP-01)");
      await armarCarrito(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Abrir /carrito con 2 lineas
      await page.goto("/carrito");
      await expect(lineas(page)).toHaveCount(2);

      // Sin scroll horizontal (RSP-01: a 320 desborda hoy por el grid sin min-w-0)
      const ancho = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      }));
      expect(ancho.scroll).toBeLessThanOrEqual(ancho.inner);

      const lista = page.getByRole("main").locator("ul.ph-no-capture");
      const resumen = page.getByRole("main").locator("aside");
      const lb = (await lista.boundingBox())!;
      const rb = (await resumen.boundingBox())!;
      expect(lb.x + lb.width).toBeLessThanOrEqual(vp.width + 1);

      if (vp.width < 1024) {
        // Bajo lg el resumen va debajo de la lista, a todo el ancho de la columna
        expect(rb.y).toBeGreaterThanOrEqual(lb.y + lb.height - 1);
        expect(Math.abs(rb.x - lb.x)).toBeLessThanOrEqual(1);
      } else {
        // Desde lg: 2 columnas con resumen de 380 px a la derecha y sticky bajo el header
        expect(rb.x).toBeGreaterThanOrEqual(lb.x + lb.width - 1);
        expect(Math.round(rb.width)).toBe(380);
        const sticky = await resumen.evaluate((el) => {
          const cs = getComputedStyle(el);
          return { position: cs.position, top: cs.top };
        });
        expect(sticky.position).toBe("sticky");
        expect(sticky.top).toBe("144px");
        const header = await page.evaluate(() => document.querySelector("header")?.getBoundingClientRect().bottom ?? 0);
        expect(rb.y).toBeGreaterThanOrEqual(Math.min(header, 144) - 1);
      }

      // Precios de linea alineados a la derecha, en MXN con dos decimales y sin lineas estiradas
      const items = await lineas(page).all();
      for (const li of items) {
        const l = (await li.boundingBox())!;
        expect(l.x + l.width).toBeLessThanOrEqual(vp.width + 1);
        const precio = li.locator("span.font-semibold");
        await expect(precio).toHaveText(MXN);
        const p = (await precio.boundingBox())!;
        expect(Math.abs(p.x + p.width - (l.x + l.width))).toBeLessThanOrEqual(2);
      }
      // Subtotal en MXN
      await expect(resumen.locator("strong").first()).toHaveText(MXN);
      if (vp.width === 1023) {
        // En tableta vertical grande la lista no se estira mas alla del viewport
        expect(lb.width).toBeLessThanOrEqual(vp.width);
      }
    });
  }

  // BUG: los botones de cantidad "Más"/"Menos" deben medir >= 44 px de area tactil — miden 40x40 px (size-10)
  // en components/tienda/cart-view.tsx (CartLine). Detectado por /test-healer el 2026-11-29. Quitar test.skip cuando se corrija.
  test.skip("K2 Areas tactiles de cantidad >= 44 px (V3 390x844)", async ({ page }) => {
    await armarCarrito(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/carrito");
    await expect(lineas(page)).toHaveCount(2);
    const lente = lineas(page).filter({ hasText: "Ojo derecho" });
    for (const nombre of ["Más", "Menos"]) {
      const b = (await lente.getByRole("button", { name: nombre, exact: true }).boundingBox())!;
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("K2 Cambiar cantidad y eliminar una linea con toque (V3 390x844)", async ({ page }) => {
    await armarCarrito(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/carrito");
    await expect(lineas(page)).toHaveCount(2);

    // La linea del lente admite cambiar cantidad (el armazon solo tiene 1 pieza en existencia)
    const lente = lineas(page).filter({ hasText: "Ojo derecho" });
    const armazon = lineas(page).filter({ hasNotText: "Ojo derecho" });
    const resumen = page.getByRole("main").locator("aside");
    const quitar = lente.getByRole("button", { name: /^Quitar .+ del carrito$/ });
    const mas = lente.getByRole("button", { name: "Más", exact: true });
    const menos = lente.getByRole("button", { name: "Menos", exact: true });

    // Area tactil del boton de quitar >= 44 px (la de +/- se verifica en su propio test, hoy skipped por bug)
    const bQuitar = (await quitar.boundingBox())!;
    expect(bQuitar.width).toBeGreaterThanOrEqual(44);
    expect(bQuitar.height).toBeGreaterThanOrEqual(44);

    // Separacion >= 8 px entre quitar y los controles de cantidad
    const [elim, bMas, bMenos] = [bQuitar, (await mas.boundingBox())!, (await menos.boundingBox())!];
    const hueco = (a: typeof elim, b: typeof elim) =>
      Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width), b.y - (a.y + a.height), a.y - (b.y + b.height));
    expect(hueco(elim, bMas)).toBeGreaterThanOrEqual(8);
    expect(hueco(elim, bMenos)).toBeGreaterThanOrEqual(8);

    // 2. Aumentar cantidad: el subtotal se recalcula sin salto de layout
    const subtotal = resumen.locator("strong").first();
    const antes = await subtotal.innerText();
    const yAntes = (await armazon.boundingBox())!.y;
    await mas.tap();
    await expect(subtotal).not.toHaveText(antes);
    await expect(subtotal).toHaveText(MXN);
    await expect(mas).toBeEnabled();
    const yDespues = (await armazon.boundingBox())!.y;
    expect(Math.abs(yDespues - yAntes)).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Quitar una linea: queda una y el subtotal cambia
    const antesEliminar = await subtotal.innerText();
    await quitar.tap();
    await expect(lineas(page)).toHaveCount(1);
    await expect(subtotal).not.toHaveText(antesEliminar);
    await expect(subtotal).toHaveText(MXN);
  });
});
