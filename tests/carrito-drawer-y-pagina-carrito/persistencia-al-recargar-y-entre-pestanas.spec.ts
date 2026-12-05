// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Escenario anónimo: nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Carrito: drawer y pagina /carrito", () => {
  test("Persistencia al recargar y entre pestanas", async ({ page, context, baseURL }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    // 1. Anónimo: agregar un producto (carrito anónimo creado por API y su cart_token como cookie).
    const token = await addFrameAnonymous(slug!);
    await context.addCookies([{ name: "cart_token", value: token, url: baseURL! }]);

    const lineas = (p: typeof page) => p.locator("main ul.ph-no-capture > li");

    // Recargar /carrito: conserva líneas y cantidades.
    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    await expect(lineas(page).first()).toBeVisible();
    const cantidad = await lineas(page).count();
    const textos = await lineas(page).getByText(/^Cantidad:/).allInnerTexts();

    await page.reload();
    await expect(lineas(page)).toHaveCount(cantidad);
    expect(await lineas(page).getByText(/^Cantidad:/).allInnerTexts()).toEqual(textos);

    // Segunda pestaña del mismo contexto: mismo carrito (cart_token en cookie).
    const segunda = await context.newPage();
    await segunda.goto("/carrito");
    await expect(segunda.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    await expect(lineas(segunda)).toHaveCount(cantidad);
    expect(await lineas(segunda).getByText(/^Cantidad:/).allInnerTexts()).toEqual(textos);

    // Borrar la cookie cart_token deja el carrito vacío.
    await context.clearCookies({ name: "cart_token" });
    await segunda.reload();
    await expect(segunda.getByText("Tu carrito está vacío.").first()).toBeVisible();
    await expect(lineas(segunda)).toHaveCount(0);
    await segunda.close();
  });
});
