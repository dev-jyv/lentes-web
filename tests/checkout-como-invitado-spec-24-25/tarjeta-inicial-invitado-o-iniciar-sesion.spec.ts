// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// ANÓNIMO con carrito anónimo real (API). No se envía el login (Turnstile) ni se paga.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Checkout como invitado (SPEC-24/25)", () => {
  test("Tarjeta inicial: invitado o iniciar sesion", async ({ page, baseURL }) => {
    test.skip(!process.env.E2E_FRAME_SLUG, "Define E2E_FRAME_SLUG");
    const token = await addFrameAnonymous(process.env.E2E_FRAME_SLUG!);
    await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL! }]);

    // Nunca debe salir un POST de checkout (cuenta o invitado).
    const posts = { n: 0 };
    await page.route(/\/v1\/checkout(\/guest)?(\?.*)?$/, async (r) => {
      if (r.request().method() === "POST") {
        posts.n++;
        return r.abort();
      }
      return r.fallback();
    });
    const cartToken = async () => (await page.context().cookies()).find((c) => c.name === "cart_token")?.value;

    // 1. Anonimo con item. Abrir /checkout.
    await page.goto("/checkout");
    const main = page.getByRole("main");
    const invitado = main.getByRole("button", { name: "Continuar como invitado" });
    const login = main.getByRole("button", { name: "Iniciar sesión" });

    // Tarjeta con Continuar como invitado (primaria) e Iniciar sesión (secundaria).
    await expect(invitado).toBeVisible();
    await expect(login).toBeVisible();
    await expect(page).toHaveURL(/\/checkout$/);
    // La opción primaria es sólida (data-variant default) y la secundaria es de contorno.
    const fondo = (b: typeof invitado) => b.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await fondo(invitado)).not.toBe(await fondo(login));
    expect(await cartToken()).toBe(token);

    // Iniciar sesión muestra el LoginForm en línea, sin enviarlo ni perder el carrito.
    await login.click();
    await expect(main.getByRole("textbox", { name: "Contraseña" })).toBeVisible();
    await expect(main.getByLabel("Correo").first()).toBeVisible();
    await expect(page).toHaveURL(/\/checkout$/);
    expect(await cartToken()).toBe(token);

    // Recargar vuelve a la tarjeta inicial (aún no hay borrador de invitado).
    await page.reload();
    await expect(invitado).toBeVisible();

    // Pulsar invitado abre el paso Identificación.
    await invitado.click();
    await expect(page.locator("#step-contact-header")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByLabel("Correo electrónico")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continuar al envío" })).toBeVisible();

    // El carrito no se pierde con ninguna opción.
    expect(await cartToken()).toBe(token);
    expect(posts.n, "No debe haberse enviado POST a /checkout").toBe(0);
  });
});
