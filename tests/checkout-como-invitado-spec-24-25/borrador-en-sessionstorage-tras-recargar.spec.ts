// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Checkout como invitado (SPEC-24/25)", () => {
  test("Borrador en sessionStorage tras recargar", async ({ page, baseURL }) => {
    test.skip(!process.env.E2E_FRAME_SLUG, "Define E2E_FRAME_SLUG");
    await page.context().addCookies([
      { name: "cart_token", value: await addFrameAnonymous(process.env.E2E_FRAME_SLUG!), url: baseURL! },
    ]);
    // Nunca se llega a pagar; se bloquea cualquier checkout por seguridad.
    await page.route("**/v1/checkout/guest", (r) => r.abort());
    await page.route("**/v1/checkout", (r) => r.abort());
    await page.route("**/*mercadopago.com*/**", (r) => r.abort());
    await page.route("**/v1/postal-codes/*", (r) => r.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ postal_code: "06600", state: "Ciudad de México", municipality: "Cuauhtémoc", city: "Ciudad de México",
        neighborhoods: [{ name: "Juárez", type: "Colonia" }] }),
    }));

    // 1. Anonimo. Completar Identificacion y Envio, recargar /checkout; luego abrir en otra pestana nueva.
    await page.goto("/checkout");
    await page.getByRole("button", { name: "Continuar como invitado" }).click();
    await page.getByLabel("Correo electrónico").fill("invitada@example.test");
    await page.getByLabel("Nombre", { exact: true }).fill("Ana");
    await page.getByLabel("Apellidos").fill("Prueba");
    await page.getByLabel("Teléfono celular (10 dígitos)").fill("5512345678");
    await page.getByRole("button", { name: "Continuar al envío" }).click();

    await page.getByLabel("Código postal").fill("06600");
    await expect(page.getByText("Ciudad de México, Ciudad de México")).toBeVisible();
    await page.getByLabel("Calle").fill("Reforma");
    await page.getByLabel("No. exterior").fill("100");
    await page.getByLabel("Referencias de entrega").fill("Portón negro");
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await expect(page.locator("#step-payment-header")).toHaveAttribute("aria-expanded", "true");

    // El borrador queda en sessionStorage con contacto y direccion, y nada de receta.
    const raw = await page.evaluate(() => sessionStorage.getItem("guest-checkout"));
    expect(raw).not.toBeNull();
    const draft = JSON.parse(raw!);
    expect(draft.contact).toMatchObject({ email: "invitada@example.test", first_name: "Ana", last_name: "Prueba", phone: "5512345678" });
    expect(draft.address).toMatchObject({ postal_code: "06600", street: "Reforma", references: "Portón negro" });
    expect(Object.keys(draft).every((k) => ["contact", "address", "order"].includes(k))).toBe(true);
    expect(raw!.toLowerCase()).not.toMatch(/prescription|receta|r2_key/);

    // Tras recargar, contacto y direccion siguen prellenados.
    await page.reload();
    await expect(page.locator("#step-contact-header")).toContainText("Cambiar");
    await expect(page.locator("#step-address-header")).toContainText("Cambiar");
    await page.locator("#step-contact-header").click();
    await expect(page.getByLabel("Correo electrónico")).toHaveValue("invitada@example.test");
    await expect(page.getByLabel("Nombre", { exact: true })).toHaveValue("Ana");
    await expect(page.getByLabel("Apellidos")).toHaveValue("Prueba");
    await expect(page.getByLabel("Teléfono celular (10 dígitos)")).toHaveValue("5512345678");
    await page.locator("#step-address-header").click();
    await expect(page.getByLabel("Código postal")).toHaveValue("06600");
    await expect(page.getByLabel("Calle")).toHaveValue("Reforma");
    await expect(page.getByLabel("Referencias de entrega")).toHaveValue("Portón negro");
    expect(await page.evaluate(() => sessionStorage.getItem("guest-checkout"))).not.toContain("prescription");

    // En una pestana nueva (mismo contexto y cookie de carrito) sessionStorage esta vacio: no hay borrador.
    const otra = await page.context().newPage();
    await otra.route("**/v1/checkout/guest", (r) => r.abort());
    await otra.route("**/v1/checkout", (r) => r.abort());
    await otra.goto("/checkout");
    expect(await otra.evaluate(() => sessionStorage.getItem("guest-checkout"))).toBeNull();
    await otra.getByRole("button", { name: "Continuar como invitado" }).click();
    await expect(otra.getByLabel("Correo electrónico")).toHaveValue("");
    await expect(otra.getByLabel("Nombre", { exact: true })).toHaveValue("");
    await expect(otra.locator("#step-contact-header")).not.toContainText("Cambiar");
    await otra.close();
  });
});
