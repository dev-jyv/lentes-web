// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Checkout como invitado (SPEC-24/25)", () => {
  test("Correo con cuenta existente muestra sugerencia sin revelar", async ({ page, baseURL }) => {
    test.skip(!process.env.E2E_FRAME_SLUG, "Define E2E_FRAME_SLUG");
    await page.context().addCookies([
      { name: "cart_token", value: await addFrameAnonymous(process.env.E2E_FRAME_SLUG!), url: baseURL! },
    ]);
    // Nunca se llega a pagar; se bloquea cualquier checkout por seguridad.
    await page.route("**/v1/checkout/guest", (r) => r.abort());
    await page.route("**/v1/checkout", (r) => r.abort());
    await page.route("**/mercadopago.com/**", (r) => r.abort());

    // La sugerencia es generica: ninguna peticion a la API debe consultar si el correo existe.
    const consultas: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (url.includes("/v1/") && /email|exists|lookup|account/i.test(url)) consultas.push(url);
    });

    await page.goto("/checkout");
    await page.getByRole("button", { name: "Continuar como invitado" }).click();

    const sugerencia = page.getByText("¿Ya tienes cuenta?");
    const enlace = page.getByRole("button", { name: "Inicia sesión" });
    const email = page.getByLabel("Correo electrónico");

    // La sugerencia ya esta visible antes de escribir nada (no depende del correo).
    await expect(sugerencia).toBeVisible();

    // 1. Anonimo. Escribir un correo sintetico cualquiera.
    await email.fill("cualquiera@example.test");
    await email.blur();

    // Bajo el campo aparece "¿Ya tienes cuenta? Inicia sesión" como sugerencia generica.
    await expect(sugerencia).toBeVisible();
    await expect(enlace).toBeVisible();
    // No revela si el correo existe: sin errores ni mensajes distintos en el campo.
    await expect(email).not.toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText(/ya está registrado|ya existe|ya tiene una cuenta/i)).toHaveCount(0);

    // No se bloquea el avance.
    await page.getByLabel("Nombre", { exact: true }).fill("Ana");
    await page.getByLabel("Apellidos").fill("Prueba");
    await page.getByLabel("Teléfono celular (10 dígitos)").fill("5512345678");
    await page.getByRole("button", { name: "Continuar al envío" }).click();
    await expect(page.locator("#step-address-header")).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#step-contact-header")).toHaveAttribute("aria-expanded", "false");

    // Ninguna consulta de existencia de correo.
    expect(consultas).toEqual([]);
  });
});
