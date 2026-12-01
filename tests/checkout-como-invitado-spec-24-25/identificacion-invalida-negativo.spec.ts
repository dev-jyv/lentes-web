// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Checkout como invitado (SPEC-24/25)", () => {
  test("Identificacion invalida (negativo)", async ({ page, baseURL }) => {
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

    const email = page.getByLabel("Correo electrónico");
    const nombre = page.getByLabel("Nombre", { exact: true });
    const apellidos = page.getByLabel("Apellidos");
    const telefono = page.getByLabel("Teléfono celular (10 dígitos)");
    const continuar = page.getByRole("button", { name: "Continuar al envío" });

    // Comprueba que el campo apunta con aria-describedby a un mensaje de error visible.
    const expectError = async (campo: typeof email, texto: string) => {
      await expect(campo).toHaveAttribute("aria-invalid", "true");
      const describedby = await campo.getAttribute("aria-describedby");
      expect(describedby).toBeTruthy();
      await expect(page.locator(`[id="${describedby}"]`)).toHaveText(texto);
    };

    // 1. Anonimo. Enviar vacio; correo sin @; telefono de 9 digitos y con letras.
    // Enviar vacio: errores en todos los campos y foco en el primero.
    await continuar.click();
    await expectError(email, "Correo no válido");
    await expectError(nombre, "Requerido");
    await expectError(apellidos, "Requerido");
    await expectError(telefono, "10 dígitos");
    await expect(email).toBeFocused();

    // No se avanza al paso Envio.
    await expect(page.locator("#step-contact-header")).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#step-address-header")).toHaveAttribute("aria-expanded", "false");

    // Correo sin @, nombre y apellidos validos, telefono de 9 digitos.
    await email.fill("invitada.example.test");
    await nombre.fill("Ana");
    await apellidos.fill("Prueba");
    await telefono.fill("551234567");
    await continuar.click();
    await expectError(email, "Correo no válido");
    await expectError(telefono, "10 dígitos");
    await expect(nombre).not.toHaveAttribute("aria-invalid", "true");
    await expect(email).toBeFocused();
    await expect(page.locator("#step-address-header")).toHaveAttribute("aria-expanded", "false");

    // Correo valido pero telefono con letras: el error queda solo en el telefono y recibe el foco.
    await email.fill("invitada@example.test");
    await telefono.fill("55123abc78");
    await continuar.click();
    await expectError(telefono, "10 dígitos");
    await expect(email).not.toHaveAttribute("aria-invalid", "true");
    await expect(telefono).toBeFocused();
    await expect(page.locator("#step-contact-header")).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#step-address-header")).toHaveAttribute("aria-expanded", "false");
  });
});
