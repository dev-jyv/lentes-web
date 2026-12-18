// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });

async function sinScrollHorizontal(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe("Checkout como invitado (SPEC-24/25)", () => {
  test("Movil: checkout de invitado completo", async ({ page, baseURL }) => {
    test.skip(!process.env.E2E_FRAME_SLUG, "Define E2E_FRAME_SLUG");
    await page.context().addCookies([
      { name: "cart_token", value: await addFrameAnonymous(process.env.E2E_FRAME_SLUG!), url: baseURL! },
    ]);
    // Nunca se llega a pagar; se bloquea cualquier checkout por seguridad.
    await page.route("**/v1/checkout/guest", (r) => r.abort());
    await page.route("**/v1/checkout", (r) => r.abort());
    await page.route("**/mercadopago.com/**", (r) => r.abort());
    await page.route("**/v1/postal-codes/*", (r) => r.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ postal_code: "06600", state: "Ciudad de México", municipality: "Cuauhtémoc", city: "Ciudad de México",
        neighborhoods: [{ name: "Juárez", type: "Colonia" }] }),
    }));

    // 1. Proyecto mobile. Recorrer entrada, identificacion y envio.
    await page.goto("/checkout");
    await expect(page.getByRole("button", { name: "Continuar como invitado" })).toBeVisible();
    await sinScrollHorizontal(page);
    await page.getByRole("button", { name: "Continuar como invitado" }).click();

    // Resumen colapsable disponible (details visible solo en movil).
    const resumen = page.locator("details", { hasText: "Ver resumen" });
    await expect(resumen).toBeVisible();
    await expect(resumen).not.toHaveAttribute("open", "");
    await resumen.locator("summary").click();
    await expect(resumen).toHaveAttribute("open", "");
    await resumen.locator("summary").click();
    await expect(resumen).not.toHaveAttribute("open", "");

    // Teclado correcto: email y telefono.
    const email = page.getByLabel("Correo electrónico");
    const telefono = page.getByLabel("Teléfono celular (10 dígitos)");
    await expect(email).toHaveAttribute("type", "email");
    await expect(telefono).toHaveAttribute("type", "tel");
    // "tel" y no "numeric": el teclado del celular ofrece "+" para la lada +52, que el formulario acepta.
    await expect(telefono).toHaveAttribute("inputmode", "tel");

    await email.fill("invitada@example.test");
    await page.getByLabel("Nombre", { exact: true }).fill("Ana");
    await page.getByLabel("Apellidos").fill("Prueba");
    await telefono.fill("5512345678");
    await sinScrollHorizontal(page);
    await page.getByRole("button", { name: "Continuar al envío" }).click();

    // Envio.
    await expect(page.locator("#step-address-header")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByLabel("Nombre de quien recibe")).toHaveValue("Ana Prueba");
    await page.getByLabel("Código postal").fill("06600");
    await expect(page.getByLabel("Colonia")).toHaveValue("Juárez");
    await page.getByLabel("Calle").fill("Reforma");
    await page.getByLabel("No. exterior").fill("100");
    await page.getByLabel("Referencias de entrega").fill("Casa azul");
    await sinScrollHorizontal(page);
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await expect(page.locator("#step-payment-header")).toHaveAttribute("aria-expanded", "true");
    await sinScrollHorizontal(page);
  });
});
