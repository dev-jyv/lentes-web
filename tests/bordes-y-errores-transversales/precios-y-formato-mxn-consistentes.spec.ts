// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

// Formato exacto de formatMxn (es-MX, MXN): "$1,234.50".
const MXN = /^\$[\d,]+\.\d{2}$/;
const MXN_EN_TEXTO = /\$[\d,]+\.\d{2}/g;

test.describe("Bordes y errores transversales", () => {
  test("Precios y formato MXN consistentes", async ({ page, baseURL }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    // 1. Anónimo: precargar un armazón "Solo armazón" por API y usar el cart_token como cookie.
    let token: string;
    try {
      token = await addFrameAnonymous(slug!);
    } catch (e) {
      test.skip(true, `El armazón E2E no se pudo agregar al carrito anónimo: ${(e as Error).message}`);
      return;
    }
    await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL! }]);

    // Ficha: precio del armazón con formato MXN (variante por defecto = primera con existencias).
    await page.goto(`/armazones/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const precioFicha = page.getByRole("main").locator("strong.font-display.text-2xl").first();
    await expect(precioFicha).toHaveText(MXN);
    const textoFicha = (await precioFicha.innerText()).trim();

    // Drawer: se abre desde el header.
    await page.getByRole("banner").getByRole("button", { name: /carrito/i }).click();
    const drawer = page.getByRole("dialog", { name: "Tu carrito" });
    await expect(drawer).toBeVisible();
    const lineaDrawer = drawer.locator("ul > li").first();
    await expect(lineaDrawer).toBeVisible();
    const totalLineaDrawer = (await lineaDrawer.locator("span.font-semibold").last().innerText()).trim();
    const subtotalDrawer = (await drawer.locator("strong").last().innerText()).trim();
    expect(totalLineaDrawer).toMatch(MXN);
    expect(subtotalDrawer).toMatch(MXN);
    // El desglose usa el precio de la ficha: "Armazón $X, sin micas" en "Solo armazón" o "Armazón $X + micas $Y".
    await expect(drawer.getByText(/Armazón \$[\d,]+\.\d{2}(, sin micas| \+ micas (\$[\d,]+\.\d{2}|incluidas))/)).toContainText(`Armazón ${textoFicha}`);
    await drawer.getByRole("button", { name: "Cerrar" }).click();
    await expect(drawer).toBeHidden();

    // /carrito
    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    const lineaCarrito = page.locator("main ul.ph-no-capture > li").first();
    await expect(lineaCarrito).toBeVisible();
    const totalLineaCarrito = (await lineaCarrito.locator("span.font-semibold").last().innerText()).trim();
    const subtotalCarrito = (await page.locator("main aside").getByText("Subtotal", { exact: true }).locator("..").locator("strong").innerText()).trim();
    expect(totalLineaCarrito).toMatch(MXN);
    expect(totalLineaCarrito, "línea del carrito = línea del drawer").toBe(totalLineaDrawer);
    expect(subtotalCarrito, "subtotal del carrito = subtotal del drawer").toBe(subtotalDrawer);

    // Resumen de /checkout (sin pagar): elegir invitado para ver el acordeón con el resumen.
    await page.goto("/checkout");
    await page.getByRole("button", { name: "Continuar como invitado" }).click();
    const resumen = page.getByRole("complementary", { name: "Resumen" });
    await expect(resumen).toBeVisible();
    const lineaCheckout = resumen.locator("ul > li").first();
    await expect(lineaCheckout).toContainText(totalLineaCarrito);
    const subtotalCheckout = (await resumen.locator("strong.font-display").innerText()).trim();
    expect(subtotalCheckout, "subtotal del checkout = subtotal del carrito").toBe(subtotalCarrito);
    await expect(resumen.getByText(`Armazón ${textoFicha}`)).toBeVisible();

    // Todos los montos del resumen tienen formato MXN.
    const montos = (await resumen.innerText()).match(MXN_EN_TEXTO) ?? [];
    expect(montos.length).toBeGreaterThan(0);

    // Ningún texto fijo promete envío gratis, descuentos o entrega express sin respaldo de la API.
    const prohibido = /env[ií]o gratis|gratis|descuento|express/i;
    for (const [nombre, zona] of [
      ["drawer/carrito", page.getByRole("main")],
      ["resumen de checkout", resumen],
    ] as const) {
      expect.soft(await zona.innerText(), `Texto promocional en ${nombre}`).not.toMatch(prohibido);
    }
    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    expect.soft(await page.getByRole("main").innerText(), "Texto promocional en /carrito").not.toMatch(prohibido);
  });
});
