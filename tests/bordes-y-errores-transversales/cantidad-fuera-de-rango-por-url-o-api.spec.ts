// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { addLensAnonymous } from "../support/api";

// Escenario anónimo: nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

const problema = (status: number, detail: string) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({ type: "about:blank", title: "Bad Request", status, detail }),
});

test.describe("Bordes y errores transversales", () => {
  test("Cantidad fuera de rango por URL o API", async ({ page, baseURL }) => {
    const slug = process.env.E2E_LENS_SLUG;
    test.skip(!slug, "Falta E2E_LENS_SLUG");

    // 1. Anónimo. POST /cart/items simulado con 400 problem+json (cajas fuera de 1-12).
    const detalle = "La cantidad debe estar entre 1 y 12.";
    const posts: string[] = [];
    await page.route(/\/cart\/items(\?.*)?$/, async (route) => {
      if (route.request().method() === "POST") {
        posts.push(route.request().postData() ?? "");
        return route.fulfill(problema(400, detalle));
      }
      return route.continue();
    });

    await page.goto(`/lentes/${slug}`);
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const od = main.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = main.getByRole("group", { name: "Ojo izquierdo (OI)" });
    const esferaOd = od.getByRole("combobox").first();
    test.skip((await main.getByRole("combobox").count()) !== 4, "Solo fichas simples (esfera + cajas por ojo)");
    test.skip(await esferaOd.isDisabled(), "El lente no tiene existencias");

    await esferaOd.click();
    await page.getByRole("option").first().click();
    await main.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    await expect(oi.getByRole("combobox").first()).not.toContainText("Requerido");
    await main.getByRole("checkbox").check();
    const agregar = main.getByRole("button", { name: "Agregar al carrito" });
    test.skip(await agregar.isDisabled(), "La combinación elegida no está disponible");
    await agregar.click();

    // Expect: la respuesta 400 se muestra como error, no como éxito.
    await expect(main.getByRole("alert")).toContainText("No pudimos agregar al carrito");
    expect(posts.length).toBeGreaterThan(0);
    // Expect: el drawer del carrito no se abre.
    await expect(page.getByRole("dialog", { name: "Tu carrito" })).toHaveCount(0);
    // Expect: el botón vuelve a quedar disponible para reintentar.
    await expect(agregar).toBeEnabled();

    // 2. Carrito anónimo con un lente real (cantidad 1): Más con 400 simulado en PATCH.
    const token = await addLensAnonymous(slug!);
    await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL! }]);

    const puts: string[] = [];
    await page.route(/\/cart\/items\/[^/?]+(\?.*)?$/, async (route) => {
      if (route.request().method() === "PATCH") {
        puts.push(route.request().postData() ?? "");
        return route.fulfill(problema(400, detalle));
      }
      return route.continue();
    });

    await page.goto("/carrito");
    const lineas = page.locator("main ul.ph-no-capture > li");
    await expect(lineas.first()).toBeVisible();
    const linea = lineas.first();
    await expect(linea.getByText(/Cantidad:\s*1/)).toBeVisible();
    await linea.getByRole("button", { name: "Más" }).click();
    // Expect: el detalle del 400 sale como error y la cantidad no cambia.
    await expect(page.getByText(detalle)).toBeVisible();
    expect(puts).toHaveLength(1);
    await expect(linea.getByText(/Cantidad:\s*1/)).toBeVisible();

    // 3. En el tope (12) el botón Más queda deshabilitado: se simula el GET /cart con cantidad 12.
    await page.route(/\/cart(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const res = await route.fetch();
      const json = await res.json();
      json.items = json.items.map((i: Record<string, unknown>) => ({ ...i, quantity: 12, available: 50 }));
      return route.fulfill({ response: res, json });
    });
    await page.reload();
    const lineaTope = page.locator("main ul.ph-no-capture > li").first();
    await expect(lineaTope.getByText(/Cantidad:\s*12/)).toBeVisible();
    // Expect: no se puede superar 12 desde la UI.
    await expect(lineaTope.getByRole("button", { name: "Más" })).toBeDisabled();
    await expect(lineaTope.getByRole("button", { name: "Menos" })).toBeEnabled();
  });
});
