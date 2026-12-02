// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

test.use({ storageState: { cookies: [], origins: [] } });

const ORDER_ID = "0f0e0d0c-0b0a-4908-8706-050403020100";
const MP_URL = "https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=e2e-falso";

test.describe("Checkout como invitado (SPEC-24/25)", () => {
  test("Pagar como invitado con POST guest interceptado", async ({ page, baseURL }) => {
    test.skip(!process.env.E2E_FRAME_SLUG, "Define E2E_FRAME_SLUG");
    await page.context().addCookies([
      { name: "cart_token", value: await addFrameAnonymous(process.env.E2E_FRAME_SLUG!), url: baseURL! },
    ]);

    // Turnstile simulado: el script de Cloudflare se reemplaza por uno que entrega un token falso de inmediato.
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

    // R1: el POST guest nunca llega a producción. La respuesta se retrasa para observar el estado "Redirigiendo".
    const posts: Record<string, unknown>[] = [];
    await page.route("**/v1/checkout/guest", async (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      posts.push(r.request().postDataJSON());
      await new Promise((res) => setTimeout(res, 1000));
      await r.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({
        order_id: ORDER_ID, number: 321, total_cents: 120000, order_token: "tok-e2e", init_point: MP_URL,
      }) });
    });
    // Se bloquea mercadopago.com con una página vacía.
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
    // Deja que el widget simulado entregue el token.
    await page.waitForTimeout(300);

    // Un solo POST; el botón pasa a "Redirigiendo" y queda deshabilitado.
    await pagar.click();
    const redirigiendo = page.getByRole("button", { name: /Redirigiendo/ });
    await expect(redirigiendo).toBeVisible();
    await expect(redirigiendo).toBeDisabled();

    await page.waitForURL(/mercadopago\.com/);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({
      contact: { email: "invitada@example.test", first_name: "Ana", last_name: "López", phone: "5512345678" },
      address: { postal_code: "06600", neighborhood: "Juárez", references: "Portón negro", recipient: "Ana López" },
      prescription_upload: null,
    });

    // order_id y token quedaron en sessionStorage de la pestaña.
    await page.goBack();
    const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem("guest-checkout") ?? "{}"));
    expect(draft.order).toEqual({ id: ORDER_ID, token: "tok-e2e" });
  });
});
