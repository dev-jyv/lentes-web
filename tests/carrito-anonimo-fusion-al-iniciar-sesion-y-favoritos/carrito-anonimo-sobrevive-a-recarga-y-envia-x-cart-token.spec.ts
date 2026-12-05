// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test, type Request } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

const esCart = (r: Request) => /\/cart(\?|$|\/)/.test(new URL(r.url()).pathname) && !r.url().includes("/checkout");

test.describe("Carrito anonimo, fusion al iniciar sesion y favoritos", () => {
  test("Carrito anonimo sobrevive a recarga y envia X-Cart-Token", async ({ page, baseURL }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    // 1. Anónimo. Agregar un item, observar las peticiones a /cart.
    // El item se agrega por la API anónima: el cart_token sale de la respuesta del backend.
    const token = await addFrameAnonymous(slug!);
    expect(token).toBeTruthy();
    await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL! }]);

    const peticiones: Request[] = [];
    page.on("request", (r) => {
      if (esCart(r)) peticiones.push(r);
    });

    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    const lineas = page.locator("main ul.ph-no-capture > li");
    await expect(lineas.first()).toBeVisible();
    const cuantas = await lineas.count();

    // Las peticiones a /cart llevan X-Cart-Token (el emitido por la API) y no llevan Authorization.
    expect(peticiones.length).toBeGreaterThan(0);
    for (const r of peticiones) {
      const h = await r.allHeaders();
      expect(h["x-cart-token"], `${r.method()} ${r.url()}`).toBe(token);
      expect(h["authorization"], `${r.method()} ${r.url()}`).toBeUndefined();
    }

    // Sobrevive a la recarga: mismo token en la cookie y mismas líneas.
    peticiones.length = 0;
    await page.reload();
    await expect(lineas).toHaveCount(cuantas);
    const cookie = (await page.context().cookies()).find((c) => c.name === "cart_token");
    expect(cookie?.value).toBe(token);
    expect(peticiones.length).toBeGreaterThan(0);
    for (const r of peticiones) {
      const h = await r.allHeaders();
      expect(h["x-cart-token"]).toBe(token);
      expect(h["authorization"]).toBeUndefined();
    }
  });
});
