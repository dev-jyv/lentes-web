// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Escenario anónimo: nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Compra de lentes de contacto con receta", () => {
  test("Valores fuera de catalogo o sin existencias", async ({ page }) => {
    const slug = process.env.E2E_LENS_SLUG;
    test.skip(!slug, "Falta E2E_LENS_SLUG");

    // 1. Anónimo. Interceptar POST /cart/items con 409 y detail en español.
    let fallar = true;
    const posts: string[] = [];
    await page.route("**/cart/items", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      posts.push(route.request().postData() ?? "");
      if (fallar) {
        return route.fulfill({
          status: 409,
          contentType: "application/problem+json",
          body: JSON.stringify({
            type: "about:blank",
            title: "Conflict",
            status: 409,
            detail: "No hay existencias suficientes para esa graduación.",
          }),
        });
      }
      // Reintento corregido: respuesta simulada para no escribir en el API.
      return route.fulfill({ status: 201, contentType: "application/json", body: "{}" });
    });

    await page.goto(`/lentes/${slug}`);
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const od = main.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = main.getByRole("group", { name: "Ojo izquierdo (OI)" });
    const esferaOd = od.getByRole("combobox").first();
    test.skip(await esferaOd.isDisabled(), "El lente no tiene existencias");

    await esferaOd.click();
    await page.getByRole("option").first().click();
    await main.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    for (const grupo of [od, oi]) {
      const cajas = grupo.getByRole("combobox").last();
      await cajas.click();
      await page.getByRole("option", { name: "1", exact: true }).click();
    }
    await main.getByRole("checkbox").check();
    await main.getByRole("button", { name: "Agregar al carrito" }).click();

    // Expect: se muestra un mensaje en español dentro de una alerta en la ficha.
    // Nota: la UI muestra su propio texto para 409 (rx.selector.notEnoughStock), no el detail del API.
    const alerta = main.getByRole("alert");
    await expect(alerta).toContainText("No hay existencias suficientes para esa graduación.");

    // Expect: el drawer no se abre y se hizo un solo intento (se detiene en el primer ojo).
    await expect(page.getByRole("dialog", { name: "Tu carrito" })).toHaveCount(0);
    expect(posts).toHaveLength(1);

    // Expect: se puede corregir (cambiar cajas) y reintentar; la alerta desaparece y se agrega.
    fallar = false;
    const cajasOd = od.getByRole("combobox").last();
    await cajasOd.click();
    await page.getByRole("option", { name: "2", exact: true }).click();
    await main.getByRole("button", { name: "Agregar al carrito" }).click();
    await expect(page.getByRole("dialog", { name: "Tu carrito" })).toBeVisible({ timeout: 15_000 });
    await expect(alerta).toHaveCount(0);
  });
});
