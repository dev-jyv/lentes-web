// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

test.use({ storageState: { cookies: [], origins: [] } });

const problem = (status: number, detail?: string) => ({
  status, contentType: "application/problem+json",
  body: JSON.stringify({ type: "about:blank", title: "Error", status, ...(detail ? { detail } : {}) }),
});

test.describe("Checkout como invitado (SPEC-24/25)", () => {
  test("Errores del invitado: 409, 429, captcha, 502", async ({ page, baseURL }) => {
    test.skip(!process.env.E2E_FRAME_SLUG, "Define E2E_FRAME_SLUG");
    await page.context().addCookies([
      { name: "cart_token", value: await addFrameAnonymous(process.env.E2E_FRAME_SLUG!), url: baseURL! },
    ]);

    // Turnstile simulado: entrega un token falso al renderizar y de nuevo en cada reset (los tokens son de un solo uso).
    await page.route("https://challenges.cloudflare.com/**", (r) => r.fulfill({
      status: 200, contentType: "application/javascript",
      body: `window.turnstile = {
        render: function (_el, opts) { window.__tsCb = opts.callback; setTimeout(function () { opts.callback("e2e-fake-token"); }, 0); return "e2e-widget"; },
        reset: function () { setTimeout(function () { window.__tsCb && window.__tsCb("e2e-fake-token"); }, 0); },
        remove: function () {}
      };`,
    }));
    await page.route("**/v1/postal-codes/*", (r) => r.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ postal_code: "06600", state: "Ciudad de México", municipality: "Cuauhtémoc", city: "Ciudad de México",
        neighborhoods: [{ name: "Juárez", type: "Colonia" }] }),
    }));

    // El POST guest nunca llega a producción: se responde cada intento con el error de la cola.
    const respuestas = [
      problem(409, "Sin existencias suficientes de un artículo de tu carrito."),
      problem(429, "Demasiados intentos. Espera un momento e inténtalo de nuevo."),
      problem(400, "No pudimos verificar el CAPTCHA."),
      problem(502),
    ];
    let intentos = 0;
    await page.route("**/v1/checkout/guest", async (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      const res = respuestas[Math.min(intentos, respuestas.length - 1)];
      intentos++;
      await r.fulfill(res);
    });
    await page.route("**/*mercadopago.com*/**", (r) => r.abort());

    await page.goto("/checkout");
    // Anonimo, datos completos.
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
    await page.waitForTimeout(300);

    const casos: { detail: RegExp | string }[] = [
      { detail: "Sin existencias suficientes de un artículo de tu carrito." },
      { detail: "Demasiados intentos. Espera un momento e inténtalo de nuevo." },
      { detail: "No pudimos verificar el CAPTCHA." },
      { detail: "No pudimos iniciar el pago. Intenta de nuevo." }, // 502 sin detalle: mensaje genérico
    ];
    for (let i = 0; i < casos.length; i++) {
      await pagar.click();
      // Los errores (existencias, 429, captcha, 502) se muestran en el paso Pago.
      await expect(page.getByRole("alert").filter({ hasText: casos[i].detail })).toBeVisible();
      expect(intentos).toBe(i + 1);
      // El botón Pagar queda disponible para reintentar.
      await expect(pagar).toBeEnabled();
      await expect(page.locator("#step-payment-header")).toHaveAttribute("aria-expanded", "true");
      // Espera el nuevo token simulado tras el reset.
      await page.waitForTimeout(300);
    }
  });
});
