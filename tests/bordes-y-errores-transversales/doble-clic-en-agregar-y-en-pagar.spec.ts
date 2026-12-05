// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Escenario anónimo: nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

const ORDER_ID = "0f0e0d0c-0b0a-4908-8706-050403020100";
const MP_URL = "https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=e2e-falso";

test.describe("Bordes y errores transversales", () => {
  test("Doble clic en Agregar y en Pagar", async ({ page, baseURL }) => {
    const lensSlug = process.env.E2E_LENS_SLUG;
    const frameSlug = process.env.E2E_FRAME_SLUG;
    test.skip(!lensSlug || !frameSlug, "Falta E2E_LENS_SLUG o E2E_FRAME_SLUG");

    // 1. Anónimo. Doble clic rápido en Agregar al carrito (la petición real se retrasa para observar el estado ocupado).
    const adds: string[] = [];
    await page.route(/\/cart\/items(\?.*)?$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      adds.push(route.request().postData() ?? "");
      await new Promise((res) => setTimeout(res, 1500));
      await route.continue();
    });

    await page.goto(`/lentes/${lensSlug}`);
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const od = main.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = main.getByRole("group", { name: "Ojo izquierdo (OI)" });
    test.skip((await main.getByRole("combobox").count()) !== 4, "Solo fichas simples (esfera + cajas por ojo)");
    const esferaOd = od.getByRole("combobox").first();
    test.skip(await esferaOd.isDisabled(), "El lente no tiene existencias");

    await esferaOd.click();
    await page.getByRole("option").first().click();
    await main.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    await expect(oi.getByRole("combobox").first()).not.toContainText("Requerido");
    await main.getByRole("checkbox").check();

    const agregar = main.getByRole("button", { name: "Agregar al carrito" });
    test.skip(await agregar.isDisabled(), "La combinación elegida no está disponible");
    await agregar.dblclick();

    // Expect: el botón muestra estado ocupado y solo hay un envío de agregar (2 POST, uno por ojo).
    const ocupado = main.getByRole("button", { name: /Agregando/ });
    await expect(ocupado).toBeVisible();
    await expect(ocupado).toBeDisabled();
    await expect(page.getByRole("dialog", { name: "Tu carrito" })).toBeVisible({ timeout: 15_000 });
    // Un envío = un POST por ojo (derecho e izquierdo); un doble clic no debe duplicarlos (serían 4).
    expect(adds).toHaveLength(2);
    expect(adds.map((a) => (JSON.parse(a) as { eye: string }).eye).sort()).toEqual(["left", "right"]);

    // 2. Carrito anónimo nuevo con un armazón y Pagar como invitado con POST guest interceptado.
    await page.context().addCookies([
      { name: "cart_token", value: await addFrameAnonymous(frameSlug!), url: baseURL! },
    ]);

    // Turnstile simulado: entrega un token falso de inmediato.
    await page.route("https://challenges.cloudflare.com/**", (r) => r.fulfill({
      status: 200, contentType: "application/javascript",
      body: `window.turnstile = {
        render: function (_el, opts) { setTimeout(function () { opts.callback("e2e-fake-token"); }, 0); return "e2e-widget"; },
        reset: function () {}, remove: function () {}
      };`,
    }));
    await page.route("**/v1/postal-codes/*", (r) => r.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ postal_code: "06600", state: "Ciudad de México", municipality: "Cuauhtémoc", city: "Ciudad de México",
        neighborhoods: [{ name: "Juárez", type: "Colonia" }] }),
    }));

    // R1: el POST guest nunca llega a producción; la respuesta se retrasa.
    const posts: unknown[] = [];
    await page.route("**/v1/checkout/guest", async (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      posts.push(r.request().postDataJSON());
      await new Promise((res) => setTimeout(res, 1500));
      await r.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({
        order_id: ORDER_ID, number: 321, total_cents: 120000, order_token: "tok-e2e", init_point: MP_URL,
      }) });
    });
    // Bloquea mercadopago.com con una página vacía.
    await page.route("**/*mercadopago.com*/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<html><body>MP simulado</body></html>" }));

    await page.goto("/checkout");
    await page.getByRole("button", { name: "Continuar como invitado" }).click();
    await page.getByLabel("Correo electrónico").fill("invitada@example.test");
    await page.getByLabel("Nombre", { exact: true }).fill("Ana");
    await page.getByLabel("Apellidos").fill("López");
    await page.getByLabel("Teléfono celular (10 dígitos)").fill("5512345678");
    await page.getByRole("button", { name: "Continuar al envío" }).click();

    await page.getByLabel("Código postal").fill("06600");
    await expect(page.getByText("Ciudad de México, Ciudad de México")).toBeVisible();
    await page.getByLabel("Calle").fill("Reforma");
    await page.getByLabel("No. exterior").fill("100");
    await page.getByLabel("Referencias de entrega").fill("Portón negro");
    await page.getByRole("button", { name: "Continuar", exact: true }).click();

    await expect(page.locator("#step-payment-header")).toHaveAttribute("aria-expanded", "true");
    const pagar = page.getByRole("button", { name: "Pagar con Mercado Pago" });
    await expect(pagar).toBeEnabled();
    await page.waitForTimeout(300); // deja que el widget simulado entregue el token

    await pagar.dblclick();

    // Expect: el botón muestra estado ocupado y solo se envía un POST de pago.
    const redirigiendo = page.getByRole("button", { name: /Redirigiendo/ });
    await expect(redirigiendo).toBeVisible();
    await expect(redirigiendo).toBeDisabled();
    await expect(redirigiendo).toHaveAttribute("aria-busy", "true");
    await page.waitForURL(/mercadopago\.com/);
    expect(posts).toHaveLength(1);
  });
});
