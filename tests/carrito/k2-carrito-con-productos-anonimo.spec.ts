// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Locator, type Page } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

// "$1,234.50" -> 123450 (centavos)
const aCentavos = (texto: string) => {
  const m = texto.match(/\$\s*([\d,]+(?:\.\d{2})?)/);
  if (!m) throw new Error(`No se pudo leer un monto MXN en: ${texto}`);
  return Math.round(parseFloat(m[1].replace(/,/g, "")) * 100);
};

// Slugs tomados del listado, sin fijarlos.
async function slugsDe(page: Page, ruta: "/lentes" | "/armazones") {
  await page.goto(ruta);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const hrefs = await page.locator(`main a[href^="${ruta}/"]`).evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
  const re = new RegExp(`^${ruta}/([^/?#]+)$`);
  return [...new Set(hrefs.map((h) => h.match(re)?.[1]).filter((s): s is string => !!s))];
}

async function verificarAnonimo(page: Page) {
  await page.goto("/");
  const cookies = await page.context().cookies();
  if (cookies.some((c) => c.name.startsWith("sb-"))) {
    throw new Error("Hay sesión activa (cookie sb-): se aborta para no tocar el carrito real");
  }
  // Escritorio: botón que abre el popover; móvil: enlace del icono de cuenta hacia /login.
  const banner = page.getByRole("banner");
  await expect(
    banner.getByRole("button", { name: /Iniciar sesión/ }).or(banner.getByRole("link", { name: /Iniciar sesión/ })).first(),
  ).toBeVisible();
}

// Agrega un lente por la UI anónima de su ficha: esfera y cajas en ambos ojos + confirmación de receta.
async function agregarLente(page: Page, slugs: string[]) {
  for (const slug of slugs.slice(0, 8)) {
    await page.goto(`/lentes/${slug}`);
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const od = main.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = main.getByRole("group", { name: "Ojo izquierdo (OI)" });
    if ((await main.getByRole("combobox").count()) !== 4) continue; // solo fichas simples (esfera + cajas por ojo)
    const esferaOd = od.getByRole("combobox").first();
    if (await esferaOd.isDisabled()) continue;
    await esferaOd.click();
    await page.getByRole("option").first().click();
    await main.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    await expect(oi.getByRole("combobox").first()).not.toContainText("Requerido");
    await main.getByRole("checkbox").check();
    await main.getByRole("button", { name: "Agregar al carrito" }).click();
    await expect(page.getByRole("dialog", { name: "Tu carrito" })).toBeVisible({ timeout: 15_000 });
    return slug;
  }
  throw new Error("Ningún lente de /lentes se pudo agregar por la UI anónima");
}

async function agregarArmazon(page: Page, slugs: string[], baseURL: string) {
  for (const slug of slugs.slice(0, 8)) {
    try {
      const token = await addFrameAnonymous(slug);
      // Misma cookie que usa lib/api/mutator.ts (lib/cart-token.ts).
      await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL }]);
      return slug;
    } catch {
      // armazón sin existencias o sin "Solo armazón": se prueba el siguiente
    }
  }
  throw new Error("Ningún armazón de /armazones se pudo agregar por API anónima");
}

const lineas = (page: Page) => page.locator("main ul.ph-no-capture > li");
const totalDeLinea = (li: Locator) => li.locator("span.font-semibold").last();
const resumen = (page: Page) => page.locator("main aside");
const subtotal = (page: Page) => resumen(page).getByText("Subtotal", { exact: true }).locator("..").locator("strong");

async function sumaDeLineas(page: Page) {
  const textos = await lineas(page).locator("span.font-semibold").allInnerTexts();
  return textos.reduce((s, t) => s + aCentavos(t), 0);
}

async function verificarTotales(page: Page, etiqueta: string) {
  const esperado = await sumaDeLineas(page);
  const real = aCentavos(await subtotal(page).innerText());
  expect.soft(real, `${etiqueta}: subtotal = suma de líneas`).toBe(esperado);
}

async function sinDesborde(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

async function ejecutarK2(page: Page, baseURL: string, movil: boolean) {
  // 1. Precondición: anónimo; un lente y un armazón agregados desde sus fichas.
  await verificarAnonimo(page);
  const slugsFrame = await slugsDe(page, "/armazones");
  const slugsLens = await slugsDe(page, "/lentes");
  await agregarArmazon(page, slugsFrame, baseURL);
  await agregarLente(page, slugsLens);

  await page.goto("/carrito");
  await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
  await expect(lineas(page).first()).toBeVisible();
  // Armazón (1) + lente: un renglón por ojo (2) = 3 líneas.
  await expect(lineas(page)).toHaveCount(3);

  const lineaArmazon = lineas(page).filter({ hasText: "Cambiar color o micas" });
  const lineaOd = lineas(page).filter({ hasText: "Ojo derecho" });
  const lineaOi = lineas(page).filter({ hasText: "Ojo izquierdo" });
  await expect(lineaArmazon).toHaveCount(1);
  await expect(lineaOd).toHaveCount(1);
  await expect(lineaOi).toHaveCount(1);

  // Cada línea: imagen (o ícono neutro), marca, nombre, cantidad y precio de línea.
  for (const li of await lineas(page).all()) {
    await expect.soft(li.locator("img, svg").first()).toBeVisible();
    await expect.soft(li.locator("p.text-xs.text-muted-foreground").first(), "marca").not.toHaveText("");
    await expect.soft(li.locator("a.font-medium"), "nombre").toBeVisible();
    await expect.soft(li.getByText(/^Cantidad:/)).toHaveCount(1);
    await expect.soft(totalDeLinea(li)).toHaveText(/^\$[\d,]+\.\d{2}$/);
  }
  // Lente: valores ópticos (.optic con Esf y CB/Diám).
  for (const li of [lineaOd, lineaOi]) {
    await expect.soft(li.locator(".optic")).toContainText(/Esf [+-]?\d/);
    await expect.soft(li.locator(".optic")).toContainText(/CB /);
    await expect.soft(li.locator(".optic")).toContainText(/Diám /);
  }
  // Armazón: desglose ("Armazón $X, sin micas" o "Armazón $X + micas $Y") y enlace Cambiar color o micas.
  await expect.soft(lineaArmazon.getByText(/Armazón \$[\d,]+\.\d{2}(, sin micas| \+ micas (\$[\d,]+\.\d{2}|incluidas))/)).toBeVisible();
  await expect.soft(lineaArmazon.getByRole("link", { name: "Cambiar color o micas" })).toHaveAttribute("href", /^\/armazones\//);

  await verificarTotales(page, "inicial");

  // 2. Cambiar cantidad.
  const asideAntes = await resumen(page).boundingBox();
  const subAntes = aCentavos(await subtotal(page).innerText());
  const totalOdAntes = aCentavos(await totalDeLinea(lineaOd).innerText());
  const mas = lineaOd.getByRole("button", { name: "Más" });
  await expect(mas).toBeEnabled();
  await mas.click();
  await expect(lineaOd.getByText(/Cantidad:\s*2/)).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => aCentavos(await totalDeLinea(lineaOd).innerText())).toBe(totalOdAntes * 2);
  await expect.poll(async () => aCentavos(await subtotal(page).innerText())).toBe(subAntes + totalOdAntes);
  await verificarTotales(page, "tras aumentar cantidad");

  const asideDespues = await resumen(page).boundingBox();
  if (!movil && asideAntes && asideDespues) {
    expect.soft(Math.abs(asideAntes.x - asideDespues.x), "resumen sin salto horizontal").toBeLessThanOrEqual(1);
    expect.soft(Math.abs(asideAntes.width - asideDespues.width), "resumen conserva ancho").toBeLessThanOrEqual(1);
  }

  // Disminuir de vuelta a 1.
  await lineaOd.getByRole("button", { name: "Menos" }).click();
  await expect(lineaOd.getByText(/Cantidad:\s*1/)).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => aCentavos(await subtotal(page).innerText())).toBe(subAntes);
  await verificarTotales(page, "tras disminuir cantidad");

  // Eliminar una línea (el armazón).
  await lineaArmazon.getByRole("button", { name: /^Quitar .* del carrito$/ }).click();
  await expect(lineas(page)).toHaveCount(2, { timeout: 15_000 });
  await expect(lineaArmazon).toHaveCount(0);
  await verificarTotales(page, "tras eliminar línea");
  const subTrasEliminar = aCentavos(await subtotal(page).innerText());

  // Recargar: el estado persiste.
  await page.reload();
  await expect(lineas(page)).toHaveCount(2);
  expect.soft(aCentavos(await subtotal(page).innerText()), "subtotal persiste tras recargar").toBe(subTrasEliminar);
  await verificarTotales(page, "tras recargar");

  // Revisión de medidas: botones de cantidad con área táctil adecuada (>= 40px).
  for (const li of await lineas(page).all()) {
    for (const nombre of ["Menos", "Más"]) {
      const caja = await li.getByRole("button", { name: nombre }).boundingBox();
      expect.soft(caja, `botón ${nombre}`).not.toBeNull();
      if (caja) {
        // HAL-K2-01: los botones Menos/Más miden size-9 (36px), por debajo de los 40px esperados.
        expect.soft(Math.min(caja.width, caja.height), `botón ${nombre}: lado mínimo >= 40px`).toBeGreaterThanOrEqual(40);
      }
    }
  }

  // Resumen sin desbordes y sin scroll horizontal.
  expect.soft(await sinDesborde(page), "sin scroll horizontal").toBe(true);
  const vp = page.viewportSize()!;
  const caja = await resumen(page).boundingBox();
  expect.soft(caja).not.toBeNull();
  if (caja) {
    expect.soft(caja.x).toBeGreaterThanOrEqual(0);
    expect.soft(caja.x + caja.width).toBeLessThanOrEqual(vp.width);
  }
  await expect.soft(resumen(page).getByRole("button", { name: "Continuar al pago" }).or(resumen(page).getByRole("link", { name: "Continuar al pago" }))).toBeVisible();

  // Texto legal con enlace a Términos.
  const terminos = resumen(page).getByRole("link", { name: "Términos y condiciones" });
  await expect.soft(terminos).toBeVisible();
  await expect.soft(terminos).toHaveAttribute("href", "/terminos");
  await expect.soft(resumen(page).getByRole("link", { name: "Aviso de privacidad" })).toHaveAttribute("href", "/privacidad");
}

test.describe("Carrito", () => {
  test.describe("escritorio 1440x900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("K2 Carrito con productos (anonimo)", async ({ page, baseURL }) => {
      await ejecutarK2(page, baseURL!, false);
    });
  });

  test.describe("movil 390x844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("K2 Carrito con productos (anonimo) en movil", async ({ page, baseURL }) => {
      await ejecutarK2(page, baseURL!, true);
    });
  });
});
