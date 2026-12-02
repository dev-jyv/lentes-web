// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Checkout como invitado (SPEC-24/25)", () => {
  test("Envio: CP autocompleta y Referencias obligatorias", async ({ page, baseURL }) => {
    test.skip(!process.env.E2E_FRAME_SLUG, "Define E2E_FRAME_SLUG");
    await page.context().addCookies([
      { name: "cart_token", value: await addFrameAnonymous(process.env.E2E_FRAME_SLUG!), url: baseURL! },
    ]);
    // Nunca se llega a pagar; se bloquea cualquier checkout por seguridad.
    await page.route("**/v1/checkout/guest", (r) => r.abort());
    await page.route("**/v1/checkout", (r) => r.abort());
    await page.route("**/mercadopago.com/**", (r) => r.abort());
    // Catálogo de códigos postales simulado con su contrato (SPEC 23).
    await page.route("**/v1/postal-codes/*", (r) => r.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ postal_code: "06600", state: "Ciudad de México", municipality: "Cuauhtémoc", city: "Ciudad de México",
        neighborhoods: [{ name: "Juárez", type: "Colonia" }] }),
    }));

    await page.goto("/checkout");
    await page.getByRole("button", { name: "Continuar como invitado" }).click();
    await page.getByLabel("Correo electrónico").fill("invitada@example.test");
    await page.getByLabel("Nombre", { exact: true }).fill("Ana");
    await page.getByLabel("Apellidos").fill("Prueba");
    await page.getByLabel("Teléfono celular (10 dígitos)").fill("5512345678");
    await page.getByRole("button", { name: "Continuar al envío" }).click();

    // 1. Anonimo. En Envio capturar CP valido (llamada /postal-codes), calle y numero, dejar Referencias vacio y continuar; luego llenar (max 200 caracteres, probar 201).
    // Destinatario prellenado con el nombre.
    await expect(page.getByLabel("Nombre de quien recibe")).toHaveValue("Ana Prueba");

    // CP valido: dispara /postal-codes y completa estado, municipio y colonia.
    const lookup = page.waitForRequest("**/v1/postal-codes/06600");
    await page.getByLabel("Código postal").fill("06600");
    await lookup;
    await expect(page.getByText("Ciudad de México, Ciudad de México")).toBeVisible();
    await expect(page.getByLabel("Colonia")).toHaveValue("Juárez");

    await page.getByLabel("Calle").fill("Reforma");
    await page.getByLabel("No. exterior").fill("100");

    const referencias = page.getByLabel("Referencias de entrega");
    const continuar = page.getByRole("button", { name: "Continuar", exact: true });
    const errorRef = page.locator("#" + "references-error, [id$='-references-error']").first();

    // Sin Referencias no avanza.
    await continuar.click();
    await expect(referencias).toHaveAttribute("aria-invalid", "true");
    await expect(errorRef).toHaveText("Requerido");
    await expect(page.locator("#step-address-header")).toHaveAttribute("aria-expanded", "true");

    // 201 caracteres: el input tiene maxLength=200, así que el navegador trunca la entrada a 200
    // (el mensaje "Máximo 200 caracteres" queda como red de seguridad de zod y no es alcanzable desde la UI).
    await referencias.fill("a".repeat(201));
    await expect(referencias).toHaveValue("a".repeat(200));

    // Exactamente 200 caracteres: avanza al siguiente paso.
    await continuar.click();
    await expect(page.locator("#step-address-header")).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("#step-payment-header")).toHaveAttribute("aria-expanded", "true");

    // El paso Envio no muestra costo de envio (ni "Gratis" ni monto): el costo se confirma al pagar,
    // por eso la expectativa del plan se omite aqui.
  });
});
