// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión). No se sube ninguna receta ni se escribe en el carrito.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Compra de armazon: solo armazon y con micas", () => {
  test("Subir receta sin sesion lleva al login y regresa a la ficha", async ({ page }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");
    const ficha = `/armazones/${slug}`;

    // 1. Anonimo. Con necesidad que requiere receta (si activa), pulsar Subir mi receta.
    await page.goto(ficha);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const abrir = page.getByRole("button", { name: "Elegir micas" });
    test.skip(await abrir.isDisabled(), "El color por defecto está agotado");
    await abrir.click();

    const panel = page.getByRole("dialog");
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();

    const conReceta = panel.locator("fieldset label").filter({ hasText: "Requiere receta de armazones." });
    test.skip(
      (await conReceta.count()) === 0,
      "Producción no tiene necesidades que requieran receta (paso de receta inexistente)",
    );
    await conReceta.first().click();
    await panel.getByRole("button", { name: "Continuar" }).click();

    // Paso de tratamiento (si lo hay): elegir el primero.
    if (await panel.getByRole("heading", { name: "Elige tu tratamiento" }).isVisible()) {
      await panel.locator("fieldset label").first().click();
      await panel.getByRole("button", { name: "Continuar" }).click();
    }
    await expect(panel.getByRole("heading", { name: "Ingresa tu receta" })).toBeVisible();

    // Los radios son sr-only: clic en su label.
    await panel.locator("label").filter({ hasText: "Subir mi receta" }).click();

    // Sin sesión: no aparece el formulario de receta, sino el aviso con enlace al login.
    const aviso = panel.getByText("para subir tu receta. Al volver conservamos lo que elegiste.");
    await expect(aviso).toBeVisible();
    await expect(panel.getByRole("status")).toHaveCount(0);
    const enlace = panel.getByRole("link", { name: "Inicia sesión" });
    await expect(enlace).toHaveAttribute("href", `/login?next=${encodeURIComponent(ficha)}`);

    // Se redirige a /login?next=<ficha> sin crear receta.
    await enlace.click();
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(ficha);

    // safeNext evita redirecciones externas: con next externo la página queda en el sitio (sin enviar el formulario).
    await page.goto("/login?next=https://evil.test");
    await page.waitForLoadState("networkidle");
    expect(new URL(page.url()).hostname).not.toBe("evil.test");
    await expect(page).toHaveURL(/\/login/);
  });
});
