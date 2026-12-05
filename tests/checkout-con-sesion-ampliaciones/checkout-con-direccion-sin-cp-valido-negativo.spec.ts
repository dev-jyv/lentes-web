// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { addFrame, cleanupAddresses, emptyCart, listAddresses } from "../support/api";

const FRAME = process.env.E2E_FRAME_SLUG;

test.afterEach(async () => {
  await emptyCart();
  await cleanupAddresses();
});

test.describe("Checkout con sesion: ampliaciones", () => {
  test("Checkout con direccion sin CP valido (negativo)", async ({ page }) => {
    test.skip(!FRAME, "Define E2E_FRAME_SLUG en .env");

    // El CP inexistente se simula (404) para no depender del catalogo importado (SPEC-23).
    let lookups = 0;
    await page.route("**/v1/postal-codes/*", (route) => {
      lookups++;
      return route.fulfill({
        status: 404,
        contentType: "application/problem+json",
        headers: { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true" },
        body: JSON.stringify({ title: "Not Found", status: 404, detail: "no encontramos ese código postal" }),
      });
    });

    await emptyCart();
    await addFrame(FRAME!);
    const initialCount = (await listAddresses()).length;
    const hadAddresses = initialCount > 0;

    // Seguridad (cuenta real): nunca se escribe una direccion; cualquier POST/PUT a /me/addresses se aborta.
    let writes = 0;
    await page.route("**/me/addresses**", (route) => {
      if (route.request().method() === "GET") return route.fallback();
      writes++;
      return route.abort();
    });

    // 1. Sesion. En el formulario de nueva direccion escribir CP de 4 digitos y uno inexistente.
    await page.goto("/checkout");
    if (hadAddresses) {
      // Con direcciones guardadas el paso de direccion llega completo y colapsado: se reabre antes de agregar otra.
      await page.locator("#step-address-header").click();
      await page.getByRole("button", { name: "Agregar otra dirección" }).click();
    }
    const postal = page.getByLabel("Código postal");
    await expect(postal).toBeVisible();

    // CP de 4 digitos: error "5 dígitos" al intentar guardar y sin consulta al catalogo
    await postal.fill("0720");
    await page.getByRole("button", { name: "Guardar dirección" }).click();
    await expect(page.getByText("5 dígitos")).toBeVisible();
    expect(lookups).toBe(0);
    await expect(postal).toHaveAttribute("aria-invalid", "true");

    // El campo no admite mas de 5 digitos
    await postal.fill("999999");
    await expect(postal).toHaveValue("99999");

    // CP inexistente: mensaje de no encontrado y captura manual sin bloqueo
    await expect(page.getByText("No encontramos ese código postal; escribe tu dirección.")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Colonia" })).toBeEditable();
    await expect(page.getByLabel("Estado")).toBeEditable();
    await expect(page.getByLabel("Municipio o ciudad")).toBeEditable();
    await page.getByLabel("Estado").fill("E2E Estado");
    await expect(page.getByLabel("Estado")).toHaveValue("E2E Estado");
    await expect(page.getByRole("link", { name: "No sé mi código postal" })).toHaveAttribute("target", "_blank");

    // No se guarda nada: la cuenta conserva el mismo numero de direcciones (R3)
    expect(writes).toBe(0);
    expect((await listAddresses()).length).toBe(initialCount);
  });
});
