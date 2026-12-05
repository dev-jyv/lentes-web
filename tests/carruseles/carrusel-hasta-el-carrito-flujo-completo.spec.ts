// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

// Escenario anónimo: nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

test.describe("Carruseles", () => {
  test("Carrusel hasta el carrito (flujo completo)", async ({ page }) => {
    const slug = process.env.E2E_LENS_SLUG;
    test.skip(!slug, "Falta E2E_LENS_SLUG");

    const erroresConsola: string[] = [];
    page.on("pageerror", (e) => erroresConsola.push(e.message));

    // R1: POST /v1/checkout y /v1/checkout/guest siempre interceptados; nunca se crean pedidos ni se va a Mercado Pago.
    let checkoutEnviado = false;
    await page.route(/\/v1\/checkout(\/guest)?$/, async (route) => {
      if (route.request().method() === "POST") {
        checkoutEnviado = true;
        await route.abort();
      } else await route.continue();
    });
    await page.route(/mercadopago\.com/, (route) => route.abort());

    // 1. Anónimo. Desde el CTA del hero ir al catálogo, abrir una ficha y agregar al carrito; abrir /checkout.
    await page.goto("/");
    const hero = page.getByRole("region", { name: "Promociones destacadas" });
    await expect(hero).toBeVisible();
    await hero.getByRole("button", { name: "Pausar carrusel" }).click();
    const cta = hero.getByRole("group").first().getByRole("link").first();
    await expect(cta).toBeVisible();
    const href = await cta.getAttribute("href");
    expect(href, "CTA del hero").toMatch(/^\/(?!\/)/);
    await cta.click();
    await expect(page).toHaveURL(/\/[^/]*/);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();

    // El destino del CTA es administrable: si no es el catálogo de lentes, se abre el catálogo desde el sitio.
    if (!/\/lentes(\?|$)/.test(new URL(page.url()).pathname + new URL(page.url()).search)) {
      await page.goto("/lentes");
    }

    // Abrir la ficha del producto de prueba desde el catálogo (si no está listado, directo).
    const enlace = page.locator(`a[href^="/lentes/${slug}"]`).first();
    if (await enlace.count()) {
      await enlace.click();
      await expect(page).toHaveURL(new RegExp(`/lentes/${slug}`));
    } else {
      await page.goto(`/lentes/${slug}`);
    }

    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const od = main.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = main.getByRole("group", { name: "Ojo izquierdo (OI)" });
    test.skip((await main.getByRole("combobox").count()) !== 4, "La ficha no es simple (esfera + cajas por ojo)");

    await od.getByRole("combobox").first().click();
    await page.getByRole("option").first().click();
    await main.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    await expect(oi.getByRole("combobox").first()).not.toContainText("Requerido");
    await main.getByRole("checkbox").check();

    const respuestaAgregar = page.waitForResponse(
      (r) => r.request().method() === "POST" && /\/cart\/items$/.test(new URL(r.url()).pathname),
    );
    await main.getByRole("button", { name: "Agregar al carrito" }).click();
    const respuesta = await respuestaAgregar;
    expect(respuesta.status()).toBeGreaterThanOrEqual(200);
    expect(respuesta.status()).toBeLessThan(300);

    // El carrito contiene el producto agregado
    const drawer = page.getByRole("dialog", { name: "Tu carrito" });
    await expect(drawer).toBeVisible({ timeout: 15_000 });
    await expect(drawer.getByText(/Ojo (derecho|izquierdo)/).first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    const boton = page.getByRole("banner").getByRole("button", { name: /^Carrito, \d+ artículos?$/ });
    await expect(boton).toBeVisible();

    // Abrir /checkout (sin pagar)
    await page.goto("/checkout");
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(page.getByRole("heading", { name: "Compra como invitado" })).toBeVisible();

    // Flujo completo sin errores críticos ni pedidos creados
    expect(checkoutEnviado).toBe(false);
    expect(erroresConsola, "errores de JavaScript en la página").toEqual([]);
  });
});
