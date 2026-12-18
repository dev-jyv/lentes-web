// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Checkout como invitado (SPEC-24/25)", () => {
  test("Identificacion valida y resumen con Cambiar", async ({ page, baseURL }) => {
    test.skip(!process.env.E2E_FRAME_SLUG, "Define E2E_FRAME_SLUG");
    await page.context().addCookies([
      { name: "cart_token", value: await addFrameAnonymous(process.env.E2E_FRAME_SLUG!), url: baseURL! },
    ]);
    // Nunca se llega a pagar; se bloquea cualquier checkout por seguridad.
    await page.route("**/v1/checkout/guest", (r) => r.abort());
    await page.route("**/v1/checkout", (r) => r.abort());
    await page.route("**/mercadopago.com/**", (r) => r.abort());

    await page.goto("/checkout");
    await page.getByRole("button", { name: "Continuar como invitado" }).click();

    // 1. Anonimo. Llenar correo sintetico, nombre, apellidos y telefono de 10 digitos; Continuar al envio.
    const email = page.getByLabel("Correo electrónico");
    const nombre = page.getByLabel("Nombre", { exact: true });
    const apellidos = page.getByLabel("Apellidos");
    const telefono = page.getByLabel("Teléfono celular (10 dígitos)");

    await expect(email).toHaveAttribute("autocomplete", "email");
    await expect(nombre).toHaveAttribute("autocomplete", "given-name");
    await expect(apellidos).toHaveAttribute("autocomplete", "family-name");
    await expect(telefono).toHaveAttribute("autocomplete", "tel-national");
    // "tel" y no "numeric": el teclado del celular ofrece "+" para la lada +52, que el formulario acepta.
    await expect(telefono).toHaveAttribute("inputmode", "tel");

    await email.fill("invitada@example.test");
    await nombre.fill("Ana");
    await apellidos.fill("Prueba");
    await telefono.fill("5512345678");
    await page.getByRole("button", { name: "Continuar al envío" }).click();

    // El paso completado se resume en dos lineas con Cambiar.
    const header = page.locator("#step-contact-header");
    await expect(header).toHaveAttribute("aria-expanded", "false");
    await expect(header).toContainText("Cambiar");
    const resumen = page.locator("section", { has: header });
    await expect(resumen).toContainText("invitada@example.test");
    await expect(resumen).toContainText("Ana Prueba · 5512345678");
    await expect(page.locator("#step-address-header")).toHaveAttribute("aria-expanded", "true");

    // Cambiar reabre el paso con valores conservados.
    await header.click();
    await expect(header).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByLabel("Correo electrónico")).toHaveValue("invitada@example.test");
    await expect(page.getByLabel("Nombre", { exact: true })).toHaveValue("Ana");
    await expect(page.getByLabel("Apellidos")).toHaveValue("Prueba");
    await expect(page.getByLabel("Teléfono celular (10 dígitos)")).toHaveValue("5512345678");
  });
});
