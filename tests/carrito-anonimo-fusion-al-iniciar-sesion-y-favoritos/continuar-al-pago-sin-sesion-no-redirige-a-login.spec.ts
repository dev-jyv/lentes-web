// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Carrito anonimo, fusion al iniciar sesion y favoritos", () => {
  test("Continuar al pago sin sesion no redirige a login", async ({ page, baseURL }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    // 1. Anónimo con un item. Pulsar Continuar al pago en el drawer.
    const token = await addFrameAnonymous(slug!);
    await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL! }]);

    await page.goto("/");
    // Abre el drawer desde el botón del carrito del header (con items su nombre incluye el conteo).
    await page.getByRole("banner").getByRole("button", { name: /carrito/i }).first().click();
    const drawer = page.getByRole("dialog", { name: "Tu carrito" });
    await expect(drawer).toBeVisible();

    // El CTA es un Button render={<Link/>}: según el render expone role=button o link.
    const cta = drawer
      .getByRole("link", { name: "Continuar al pago" })
      .or(drawer.getByRole("button", { name: "Continuar al pago" }));
    await cta.click();

    // La URL es /checkout (no /login).
    await expect(page).toHaveURL(/\/checkout(\?|$)/);
    await expect(page).not.toHaveURL(/\/login/);

    // Se muestra Continuar como invitado (acción principal) e Iniciar sesión.
    await expect(page.getByRole("heading", { name: "Compra como invitado" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continuar como invitado" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ya tengo cuenta" })).toBeVisible();
    // Se acota al contenido principal: el header también tiene un botón "Iniciar sesión".
    await expect(page.locator("#main").getByRole("button", { name: "Iniciar sesión" })).toBeVisible();
  });
});
