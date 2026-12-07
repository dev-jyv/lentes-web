// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";
import { addLensAnonymous } from "../support/api";

test.use({ storageState: { cookies: [], origins: [] } });

// PNG de 1x1 pixel generado en memoria.
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("Checkout como invitado (SPEC-24/25)", () => {
  test("Receta de invitado: subida valida e invalida", async ({ page, baseURL }) => {
    test.skip(!process.env.E2E_LENS_SLUG, "Define E2E_LENS_SLUG");
    await page.context().addCookies([
      { name: "cart_token", value: await addLensAnonymous(process.env.E2E_LENS_SLUG!), url: baseURL! },
    ]);

    // Nunca se llega a pagar; se bloquea cualquier checkout y Mercado Pago.
    await page.route("**/v1/checkout/guest", (r) => r.abort());
    await page.route("**/v1/checkout", (r) => r.abort());
    await page.route("**/mercadopago.com/**", (r) => r.abort());
    await page.route("**/v1/postal-codes/*", (r) => r.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ postal_code: "06600", state: "Ciudad de México", municipality: "Cuauhtémoc", city: "Ciudad de México",
        neighborhoods: [{ name: "Juárez", type: "Colonia" }] }),
    }));

    // Subida simulada: URL firmada y PUT al almacenamiento (origen de la API por la CSP).
    const putUrl = `${process.env.NEXT_PUBLIC_API_URL}/__e2e_r2_put/receta.png`;
    let urlRequests = 0;
    let puts = 0;
    await page.route("**/v1/guest/prescriptions/upload-url", (r) => {
      urlRequests++;
      return r.fulfill({
        status: 200, contentType: "application/json",
        body: JSON.stringify({ upload_url: putUrl, r2_key: "recetas/invitados/c/receta.png", expires_in: 600 }),
      });
    });
    await page.route("**/__e2e_r2_put/**", (r) => {
      if (r.request().method() === "OPTIONS" || r.request().method() === "PUT") {
        if (r.request().method() === "PUT") puts++;
        return r.fulfill({ status: 200, headers: {
          "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "PUT", "Access-Control-Allow-Headers": "Content-Type",
        } });
      }
      return r.fulfill({ status: 200 });
    });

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

    // 1. En el paso Receta (opcional) elegir un .txt, un archivo demasiado grande y luego una imagen pequena valida.
    // Desde SPEC 29 el archivo se valida al elegirlo y se sube al pulsar "Usar esta receta" (foto, valores o ambos).
    await expect(page.locator("#step-prescription-header")).toHaveAttribute("aria-expanded", "true");
    const panel = page.locator("#step-prescription-panel");
    const input = panel.getByLabel("Foto o PDF de tu receta");
    const usar = panel.getByRole("button", { name: "Usar esta receta" });
    const continuar = page.getByRole("button", { name: "Continuar", exact: true });
    await expect(continuar).toBeDisabled();

    // Tipo invalido: error junto al campo y no sube; sin foto valida ni esferas, "Usar esta receta" no envia nada.
    await input.setInputFiles({ name: "nota.txt", mimeType: "text/plain", buffer: Buffer.from("hola") });
    // El error del archivo es su propia alerta junto al campo; la del formulario se filtra por texto.
    await expect(panel.getByText("Usa JPG, PNG, WebP o PDF.")).toBeVisible();
    await usar.click();
    await expect(panel.getByRole("alert").filter({ hasText: "Agrega la foto de tu receta o la esfera de cada ojo." })).toBeVisible();
    await expect(continuar).toBeDisabled();

    // Demasiado grande (> 10 MB): error y no sube.
    await input.setInputFiles({ name: "grande.png", mimeType: "image/png", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
    await expect(panel.getByText("El archivo pesa más de 10 MB.")).toBeVisible();
    await usar.click();
    await expect(panel.getByRole("alert").filter({ hasText: "Agrega la foto de tu receta o la esfera de cada ojo." })).toBeVisible();
    await expect(continuar).toBeDisabled();
    expect(urlRequests).toBe(0);
    expect(puts).toBe(0);

    // Imagen pequena valida: sube al usarla y avanza a Pago.
    await input.setInputFiles({ name: "receta.png", mimeType: "image/png", buffer: PNG_1X1 });
    await expect(panel.getByText("Usa JPG, PNG, WebP o PDF.")).toHaveCount(0);
    await expect(panel.getByText("El archivo pesa más de 10 MB.")).toHaveCount(0);
    await usar.click();
    await expect(page.getByText("Receta lista: con foto")).toBeVisible();
    expect(urlRequests).toBe(1);
    expect(puts).toBe(1);
    await expect(continuar).toBeEnabled();
    await continuar.click();
    await expect(page.locator("#step-payment-header")).toHaveAttribute("aria-expanded", "true");

    // La receta no se guarda en sessionStorage (solo Identificacion y Envio).
    const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage }));
    expect(stored).not.toContain("receta.png");
    expect(stored).not.toContain("recetas/invitados");
  });
});
