// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Compra de armazon: solo armazon y con micas", () => {
  test("Armazon solo armazon", async ({ page }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    // 1. Anonimo. Abrir /armazones/E2E_FRAME_SLUG, pulsar Elegir micas, elegir Solo armazon.
    await page.goto(`/armazones/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const abrir = page.getByRole("button", { name: "Elegir micas" });
    await expect(abrir).toBeVisible();
    test.skip(await abrir.isDisabled(), "El color por defecto está agotado");
    await abrir.click();

    const panel = page.getByRole("dialog");
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();

    // Los radios son sr-only: se hace clic en su label.
    const solo = panel.locator("label").filter({ hasText: /Solo armaz[oó]n/i }).first();
    test.skip((await solo.count()) === 0, 'El armazón no tiene la necesidad "Solo armazón" activa');
    await solo.click();

    // Resumen al pie: armazón (con color si lo hay) y total.
    const resumen = panel.locator("dl").first();
    await expect(resumen.getByText(/^Armazón /)).toBeVisible();
    await expect(panel.getByText("Subtotal")).toBeVisible();
    await expect(panel.locator("p", { hasText: "Subtotal" }).locator("strong")).toHaveText(/^\$[\d,]+\.\d{2}$/);

    // Se salta tratamiento y receta (SPEC-17 req.21): un solo paso y el botón ya es "Agregar".
    await expect(panel.getByText("Paso 1 de 1")).toBeVisible();
    await expect(panel.getByRole("heading", { name: "Elige tu tratamiento" })).toHaveCount(0);
    await expect(panel.getByRole("heading", { name: "Ingresa tu receta" })).toHaveCount(0);

    // Al agregar se cierra el panel y abre el drawer con línea sin receta.
    await panel.getByRole("button", { name: "Agregar al carrito" }).click();
    const drawer = page.getByRole("dialog", { name: "Tu carrito" });
    await expect(drawer).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("dialog", { name: "Elige tu necesidad visual" })).toHaveCount(0);
    await expect(drawer.getByText(/receta/i)).toHaveCount(0);
    await expect(drawer.getByText(/\$[\d,]+\.\d{2}/).first()).toBeVisible();
  });
});
