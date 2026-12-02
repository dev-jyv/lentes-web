// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Carrito: drawer y pagina /carrito", () => {
  test("Producto no disponible o sin existencias en carrito", async ({ page, baseURL }) => {
    // 1. Anónimo, línea en carrito. Se precarga por API y GET /cart se simula con purchasable=false y available=0.
    test.skip(!process.env.NEXT_PUBLIC_API_URL, "Falta NEXT_PUBLIC_API_URL");
    await page.goto("/armazones");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const hrefs = await page.locator('main a[href^="/armazones/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    const slugs = [...new Set(hrefs.map((h) => h.match(/^\/armazones\/([^/?#]+)$/)?.[1]).filter((s): s is string => !!s))];

    let token = "";
    for (const slug of slugs.slice(0, 8)) {
      try {
        token = await addFrameAnonymous(slug);
        break;
      } catch {
        // armazón sin existencias o sin "Solo armazón": se prueba el siguiente
      }
    }
    test.skip(!token, "Ningún armazón de producción se pudo agregar al carrito anónimo");
    await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL! }]);

    // Respuesta simulada: se toma la real y se marca cada línea como no comprable y sin existencias.
    let simular = true;
    await page.route(/\/cart(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET" || !simular) return route.fallback();
      const res = await route.fetch();
      const body = await res.json();
      body.items = (body.items ?? []).map((i: Record<string, unknown>) => ({ ...i, purchasable: false, available: 0 }));
      await route.fulfill({ response: res, json: body });
    });

    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    const lineas = page.locator("main ul.ph-no-capture > li");
    await expect(lineas).toHaveCount(1);

    // La línea se marca como no disponible con aviso en español.
    await expect(lineas.first().getByRole("alert")).toHaveText(
      "Este armazón, sus micas o su tratamiento ya no están disponibles: quítalo y elige de nuevo.",
    );

    // El botón Continuar al pago está deshabilitado.
    await expect(page.locator("main aside").getByRole("button", { name: "Continuar al pago" })).toBeDisabled();

    // Se puede eliminar la línea no disponible.
    simular = false; // tras quitarla, el GET real devuelve el carrito vacío
    await lineas.first().getByRole("button", { name: /^Quitar .* del carrito$/ }).click();
    await expect(lineas).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText("Tu carrito está vacío.")).toBeVisible();
  });
});
