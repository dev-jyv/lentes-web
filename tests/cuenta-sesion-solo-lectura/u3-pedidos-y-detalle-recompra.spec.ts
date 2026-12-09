// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Precondición: SESIÓN (storageState por defecto del proyecto chromium). Solo lectura.
// /recompra/[orderId] solo hace GET (useGetOrder) al cargar; la mutación (POST reorder) ocurre
// únicamente al pulsar "Volver a pedir", que este test nunca pulsa: ni en /recompra ni en la lista o el detalle,
// donde un clic escribe en el carrito real y lleva al pago. Por eso es seguro abrir la pantalla previa.

const FECHA = /\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre) de \d{4}/;
const IMPORTE = /\$\d{1,3}(,\d{3})*\.\d{2}/;
const ESTADOS = /Pago pendiente|Pagado|Preparando|Enviado|Entregado|Cancelado|Reembolsado|Vencido/;

async function sinDesborde(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

async function ejecutarU3(page: Page, ancho: number) {
  // Blindaje de solo lectura: toda escritura a la API se aborta y se cuenta.
  let escrituras = 0;
  await page.route(/\/v1\//, async (route) => {
    if (["POST", "PATCH", "PUT", "DELETE"].includes(route.request().method())) {
      escrituras++;
      await route.abort();
      return;
    }
    await route.continue();
  });

  // 1. Abrir /cuenta/pedidos.
  await page.goto("/cuenta/pedidos");
  const main = page.locator("main");
  await expect(main.getByRole("heading", { level: 1, name: "Mis pedidos" })).toBeVisible();
  const detalle = main.getByRole("link", { name: "Ver detalle" }).first();
  const vacio = main.getByText("Aún no tienes pedidos.");
  await expect(detalle.or(vacio)).toBeVisible();
  test.skip(await vacio.isVisible(), "La cuenta de prueba no tiene pedidos");

  const tarjeta = main.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Ver detalle" }) }).first();

  // Estado con texto y color de fondo distinto del fondo de la página.
  const insignia = tarjeta.locator("span.rounded-full").filter({ hasText: ESTADOS }).first();
  await expect.soft(insignia, "insignia de estado con texto").toBeVisible();
  const colores = await insignia.evaluate((el) => {
    const bgInsignia = getComputedStyle(el).backgroundColor;
    const bgPagina = getComputedStyle(document.body).backgroundColor;
    return { bgInsignia, bgPagina };
  });
  expect.soft(colores.bgInsignia, "la insignia tiene fondo propio").not.toBe("rgba(0, 0, 0, 0)");
  expect.soft(colores.bgInsignia, "fondo de insignia distinto del fondo de la página").not.toBe(colores.bgPagina);

  // Fechas en español e importes MXN.
  await expect.soft(tarjeta).toContainText(FECHA);
  await expect.soft(tarjeta).toContainText(IMPORTE);

  // Botón de recompra claro (un clic lleva al pago; aquí nunca se pulsa: escribiría en el carrito real).
  const recompra = tarjeta.getByRole("button", { name: "Volver a pedir" });
  const hrefDetalle = await detalle.getAttribute("href");
  const id = hrefDetalle!.split("/").pop()!;
  const hayRecompra = (await recompra.count()) > 0;
  if (hayRecompra) {
    await expect.soft(recompra).toBeVisible();
    await expect.soft(recompra).toBeEnabled();
  }

  if (ancho <= 390) {
    expect.soft(await sinDesborde(page), "lista sin scroll horizontal").toBe(true);
    const caja = (await tarjeta.boundingBox())!;
    expect.soft(caja.x, "tarjeta dentro del viewport (izq.)").toBeGreaterThanOrEqual(0);
    expect.soft(caja.x + caja.width, "tarjeta dentro del viewport (der.)").toBeLessThanOrEqual(ancho);
  }

  // Detalle del pedido.
  await detalle.click();
  await expect(page).toHaveURL(/\/cuenta\/pedidos\/[0-9a-f-]+$/);
  await expect(main.getByRole("heading", { level: 1, name: /^Pedido LC-\d{6}$/ })).toBeVisible();
  await expect.soft(main.getByRole("heading", { name: "Importes" })).toBeVisible();
  await expect.soft(main).toContainText(FECHA);
  await expect.soft(main).toContainText(IMPORTE);
  const insigniaDetalle = main.locator("span.rounded-full").filter({ hasText: ESTADOS }).first();
  await expect.soft(insigniaDetalle, "estado con texto en el detalle").toBeVisible();
  const bgDetalle = await insigniaDetalle.evaluate((el) => ({
    i: getComputedStyle(el).backgroundColor,
    p: getComputedStyle(document.body).backgroundColor,
  }));
  expect.soft(bgDetalle.i, "fondo de estado distinto del de la página (detalle)").not.toBe(bgDetalle.p);

  if (ancho <= 390) {
    expect.soft(await sinDesborde(page), "detalle sin scroll horizontal").toBe(true);
  }

  // Botón de recompra en el detalle (solo si el estado lo permite).
  const recompraDetalle = main.getByRole("button", { name: "Volver a pedir" });
  if (await recompraDetalle.count()) {
    await expect.soft(recompraDetalle.first()).toBeVisible();
    await expect.soft(recompraDetalle.first()).toBeEnabled();
  }

  // Pantalla previa de recompra: solo se mira, sin confirmar.
  if (hayRecompra || (await recompraDetalle.count())) {
    await page.goto(`/recompra/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const confirmar = page.getByRole("button", { name: "Volver a pedir" });
    await expect.soft(confirmar, "botón de recompra claro").toBeVisible();
    await expect.soft(page.getByRole("main")).toContainText(IMPORTE);
    if (ancho <= 390) expect.soft(await sinDesborde(page), "recompra sin scroll horizontal").toBe(true);
    // No se pulsa "Volver a pedir": agregaría productos al carrito real.
  }

  // Solo lectura: ninguna escritura salió hacia la API.
  expect(escrituras, "escrituras abortadas a /v1/").toBe(0);
}

test.describe("Cuenta (SESION, solo lectura)", () => {
  test.describe("escritorio 1440x900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("U3 Pedidos y detalle, recompra", async ({ page }) => {
      await ejecutarU3(page, 1440);
    });
  });

  test.describe("movil 390x844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("U3 Pedidos y detalle, recompra en movil", async ({ page }) => {
      await ejecutarU3(page, 390);
    });
  });
});
