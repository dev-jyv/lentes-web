// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";
import { STORAGE_STATE } from "../../playwright.config";

// Escenario anónimo: nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

// Solo se aborta lo que pide el navegador al carrito (GET /cart y POST /cart/items).
async function abortarCarrito(page: Page) {
  await page.route(/\/v1\/cart(\?.*)?$/, (route) => route.abort("failed"));
  await page.route(/\/v1\/cart\/items(\?.*)?$/, (route) => route.abort("failed"));
}

type Cajas = { right?: number; left?: number };

test.describe("Bordes y errores transversales", () => {
  test("API caida al cargar carrito (negativo): pagina /carrito", async ({ page }) => {
    // 1. Anónimo. Abortar GET /cart y POST /cart/items con route.abort.
    await abortarCarrito(page);

    // --- /carrito: error o reintento, sin página en blanco ---
    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    // React Query reintenta GET /cart antes de rendirse: se espera a que salga del esqueleto.
    const main = page.getByRole("main");
    await expect(main.getByRole("alert")).toHaveText("No pudimos cargar tu carrito. Intenta de nuevo.", { timeout: 30_000 });
    await expect(main.getByText("Tu carrito está vacío.")).toHaveCount(0);

    // Al volver la red, "Reintentar" carga el carrito (vacío: es una sesión anónima nueva).
    await page.unrouteAll();
    await main.getByRole("button", { name: "Reintentar" }).click();
    await expect(main.getByText("Tu carrito está vacío.")).toBeVisible();
    await expect(main.getByRole("alert")).toHaveCount(0);
  });

  test("API con error 500 al cargar carrito (negativo): pagina /carrito", async ({ page }) => {
    const headers = {
      "access-control-allow-origin": "http://localhost:3000",
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": "authorization, content-type, x-cart-token, sentry-trace, baggage",
    };
    let consultas = 0;
    await page.route(/\/v1\/cart(\?.*)?$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      consultas++;
      return route.fulfill({
        status: 500, headers, contentType: "application/problem+json", body: JSON.stringify({ title: "Error", status: 500 }),
      });
    });
    await page.goto("/carrito");
    const main = page.getByRole("main");
    await expect(main.getByRole("button", { name: "Reintentar" })).toBeVisible({ timeout: 30_000 });
    await expect(main.getByText("Tu carrito está vacío.")).toHaveCount(0);
    // El 500 llegó a la página (no fue un fallo de CORS, que React Query reintentaría).
    expect(consultas).toBe(1);
  });

  test("API caida al cargar carrito (negativo): checkout de invitado", async ({ page }) => {
    await abortarCarrito(page);
    await page.goto("/checkout");
    await page.getByRole("button", { name: "Continuar como invitado" }).click();
    const main = page.getByRole("main");
    await expect(main.getByRole("alert").filter({ hasText: "No pudimos cargar tu carrito" })).toBeVisible({ timeout: 30_000 });
    await expect(main.getByRole("button", { name: "Reintentar" })).toBeVisible();
  });

  test("API caida al cargar carrito (negativo): drawer", async ({ page }) => {
    await abortarCarrito(page);

    // --- Drawer del carrito: mismo comportamiento ---
    await page.goto("/");
    await page.getByRole("banner").getByRole("button", { name: /^Carrito/ }).or(
      page.getByRole("banner").getByRole("link", { name: /^Carrito/ }),
    ).first().click();
    const drawer = page.getByRole("dialog", { name: "Tu carrito" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole("alert")).toHaveText("No pudimos cargar tu carrito. Intenta de nuevo.", { timeout: 30_000 });
    await expect(drawer.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(drawer.getByText("Tu carrito está vacío.")).toHaveCount(0);
  });

  test("API caida al cargar carrito (negativo): ficha", async ({ page }) => {
    const lensSlug = process.env.E2E_LENS_SLUG;
    test.skip(!lensSlug, "Falta E2E_LENS_SLUG");

    await abortarCarrito(page);

    // --- Ficha: aviso al fallar el agregar ---
    await page.goto(`/lentes/${lensSlug}`);
    const ficha = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const od = ficha.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = ficha.getByRole("group", { name: "Ojo izquierdo (OI)" });
    test.skip((await ficha.getByRole("combobox").count()) !== 4, "La ficha no es de graduación simple (esfera + cajas por ojo)");
    const esferaOd = od.getByRole("combobox").first();
    test.skip(await esferaOd.isDisabled(), "Lente sin esferas disponibles");
    await esferaOd.click();
    await page.getByRole("option").first().click();
    await ficha.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    await expect(oi.getByRole("combobox").first()).not.toContainText("Requerido");
    await ficha.getByRole("checkbox").check();
    await ficha.getByRole("button", { name: "Agregar al carrito" }).click();

    // No se pudo leer el carrito, así que no se envió nada: reintentar es seguro.
    await expect(ficha.getByRole("alert").filter({ hasText: "No pudimos agregar al carrito" })).toBeVisible({ timeout: 15_000 });
    // No debe abrirse el drawer como si se hubiera agregado.
    await expect(page.getByRole("dialog", { name: "Tu carrito" })).toBeHidden();
  });

  // Carrito simulado: nada llega a la API. La lectura funciona al abrir la ficha y el POST del ojo izquierdo se corta.
  // `previas` son las cajas por ojo que ya estaban en el carrito; `despues`, las que hay al reintentar.
  for (const caso of [
    { nombre: "si quitó el ojo derecho, reintentar agrega los dos", previas: {}, despues: {}, reintento: ["right", "left"] },
    { nombre: "si el ojo derecho sigue en el carrito, agrega solo el izquierdo", previas: {}, despues: { right: 1 }, reintento: ["left"] },
    { nombre: "si se guardaron los dos, no los repite", previas: {}, despues: { right: 1, left: 1 }, reintento: [] },
    { nombre: "las cajas que ya tenía no cuentan como agregadas", previas: { right: 1, left: 1 }, despues: { right: 2, left: 1 }, reintento: ["left"] },
  ] as { nombre: string; previas: Cajas; despues: Cajas; reintento: string[] }[]) {
    test(`Agregar sin respuesta (negativo): ${caso.nombre}`, async ({ page }) => {
      const lensSlug = process.env.E2E_LENS_SLUG;
      test.skip(!lensSlug, "Falta E2E_LENS_SLUG");
      const headers = {
        "access-control-allow-origin": "http://localhost:3000",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "authorization, content-type, x-cart-token, sentry-trace, baggage",
      };
      const envios: { eye: string; variant_id: string; quantity: number }[] = [];
      let red: "bien" | "corta el izquierdo" | "caida" = "corta el izquierdo";
      let cajas = caso.previas;
      let variante = "";
      const linea = (eye: string, quantity: number) => ({
        id: `11111111-1111-4111-8111-11111111111${eye === "right" ? 1 : 2}`, variant_id: variante, eye, quantity,
        category: "contact_lens", sphere: -1, base_curve: 8.5, diameter: 14.2,
        unit_price_cents: 100, line_total_cents: 100 * quantity, available: 10, on_demand: false, purchasable: true,
        product: { slug: lensSlug, name: "Lente de prueba", brand: "Prueba", image_url: null, requires_prescription: true },
      });
      // La ficha consulta la variante al elegir esfera, antes de la lectura del carrito que hace al agregar.
      page.on("response", async (res) => {
        if (/\/variant\?/.test(res.url()) && res.status() === 200) variante = (await res.json().catch(() => ({ id: variante }))).id;
      });
      await page.route(/\/v1\/cart(\/items)?(\?.*)?$/, (route) => {
        const req = route.request();
        if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        const items = Object.entries(cajas).map(([eye, n]) => linea(eye, n));
        const body = JSON.stringify({ items, subtotal_cents: 0 });
        if (req.method() === "GET") {
          return red === "caida" ? route.abort() : route.fulfill({ status: 200, headers, contentType: "application/json", body });
        }
        const enviado = req.postDataJSON();
        envios.push(enviado);
        if (red !== "bien" && enviado.eye === "left") {
          red = "caida";
          return route.abort();
        }
        return route.fulfill({ status: 201, headers, contentType: "application/json", body });
      });

      await page.goto(`/lentes/${lensSlug}`);
      const ficha = page.getByRole("main");
      test.skip((await ficha.getByRole("combobox").count()) !== 4, "La ficha no es de graduación simple (esfera + cajas por ojo)");
      await ficha.getByRole("group", { name: "Ojo derecho (OD)" }).getByRole("combobox").first().click();
      await page.getByRole("option").first().click();
      await ficha.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
      await ficha.getByRole("checkbox").check();
      const agregar = ficha.getByRole("button", { name: "Agregar al carrito" });
      await expect.poll(() => variante, "variante elegida").not.toBe("");
      await agregar.click();
      await expect(ficha.getByRole("alert").filter({ hasText: "No pudimos confirmar" })).toBeVisible();
      expect(envios.map((e) => e.eye)).toEqual(["right", "left"]);

      // Con la relectura caída no se afirma que el carrito siga como antes, ni vacío ni con las cajas previas.
      await page.getByRole("banner").getByRole("button", { name: /^Carrito/ }).or(
        page.getByRole("banner").getByRole("link", { name: /^Carrito/ }),
      ).first().click();
      const drawer = page.getByRole("dialog", { name: "Tu carrito" });
      await expect(drawer.getByRole("alert")).toHaveText(
        caso.previas.right ? "No pudimos actualizar tu carrito. Puede que falten cambios recientes." : "No pudimos cargar tu carrito. Intenta de nuevo.",
      );
      await expect(drawer.getByText("Tu carrito está vacío.")).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();

      // Vuelve la red; el cliente conservó o quitó el ojo derecho.
      red = "bien";
      cajas = caso.despues;
      envios.length = 0;
      await agregar.click();
      await expect(drawer).toBeVisible();
      expect(envios.map((e) => e.eye)).toEqual(caso.reintento);
    });
  }
});

// Con sesión solo se aborta la lectura del carrito: no se modifica el de la cuenta.
test.describe("Bordes y errores transversales (con sesión)", () => {
  test.use({ storageState: STORAGE_STATE });

  test("API caida al cargar carrito (negativo): checkout con sesion", async ({ page }) => {
    await abortarCarrito(page);
    await page.goto("/checkout");
    const main = page.getByRole("main");
    await expect(main.getByRole("alert").filter({ hasText: "No pudimos cargar tu carrito" })).toBeVisible({ timeout: 30_000 });
    await expect(main.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continuar como invitado" })).toHaveCount(0);
  });
});
