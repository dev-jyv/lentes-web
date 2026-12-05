// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { addLens, addLensAnonymous, emptyCart, getCart, signInTestUser } from "../support/api";

// La suite respalda el carrito de la cuenta en `setup` y lo restaura en `teardown`; aquí solo se deja vacío.
test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

test.afterEach(async () => {
  await emptyCart();
});

test.describe("Carrito anonimo, fusion al iniciar sesion y favoritos", () => {
  test("Fusion del carrito anonimo al iniciar sesion (ampliacion de cart-merge)", async ({ page, context, baseURL }) => {
    const lens = process.env.E2E_LENS_SLUG;
    test.skip(!lens, "Define E2E_LENS_SLUG en .env");

    // 1. Sesion con backupAccount y carrito de cuenta vacio; contexto sin sesion con el lente anonimo.
    await emptyCart();
    // La cuenta ya tiene el mismo producto/ojo (misma variante): la fusion debe sumar cantidades.
    await addLens(lens!);
    const token = await addLensAnonymous(lens!);
    await context.addCookies([{ name: "cart_token", value: token, url: baseURL! }]);

    // Inicio de sesion por API: Turnstile no se resuelve, la respuesta del token se sustituye por una sesion real.
    const { session } = await signInTestUser();
    await page.route("**/auth/v1/token?grant_type=password", (r) =>
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) }));

    // Turnstile simulado: el script de Cloudflare entrega un token falso de inmediato.
    await page.route("https://challenges.cloudflare.com/**", (r) => r.fulfill({
      status: 200, contentType: "application/javascript",
      body: `window.turnstile = {
        render: function (_el, opts) { setTimeout(function () { opts.callback("e2e-fake-token"); }, 0); return "e2e-widget"; },
        reset: function () {}, remove: function () {}
      };`,
    }));

    await page.goto("/login?next=%2Fcarrito");
    const form = page.getByRole("main");
    await form.getByLabel("Correo").fill(process.env.APP_USER!);
    await form.getByRole("textbox", { name: "Contraseña" }).fill("no-se-usa");
    await form.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
    await page.waitForURL("**/carrito");

    // Las lineas anonimas aparecen en el carrito de la cuenta y la cookie anonima desaparece.
    await expect.poll(async () => (await context.cookies()).some((c) => c.name === "cart_token"), { timeout: 15_000 }).toBe(false);

    // Mismo producto/ojo/receta: una sola linea con la cantidad sumada (llave unica).
    await expect.poll(async () => {
      const items = (await getCart()).items.filter((i) => i.product.slug === lens);
      return { lines: items.length, quantity: items.reduce((n, i) => n + i.quantity, 0) };
    }, { timeout: 15_000 }).toEqual({ lines: 1, quantity: 2 });

    await page.reload();
    await expect(page.getByRole("main")).not.toContainText("Tu carrito está vacío.");
  });
});
