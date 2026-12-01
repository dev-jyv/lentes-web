// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

// Nota: cart-view.tsx muestra el `detail` del problem+json en un toast (sonner) y, ante cualquier
// respuesta distinta de 200, vuelve a consultar el carrito, por lo que la cantidad regresa al valor del servidor.
// Coincide con el plan.

test.describe("Bordes y errores transversales", () => {
  test("Respuesta 4xx del carrito muestra detail", async ({ page, baseURL }) => {
    // 1. Anonimo. Simular 400 y 409 problem+json en PATCH de cantidad.
    await page.goto("/armazones");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const hrefs = await page.locator('main a[href^="/armazones/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    const slugs = [...new Set(hrefs.map((h) => h.match(/^\/armazones\/([^/?#]+)$/)?.[1]).filter((s): s is string => !!s))];
    let cargado = false;
    for (const slug of slugs.slice(0, 8)) {
      try {
        const token = await addFrameAnonymous(slug);
        await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL! }]);
        cargado = true;
        break;
      } catch {
        // armazón sin existencias o sin "Solo armazón": se prueba el siguiente
      }
    }
    test.skip(!cargado, "Ningún armazón de producción se pudo agregar al carrito anónimo");

    // Respuestas simuladas, en orden: primero 400 y luego 409 (problem+json en español).
    const errores = [
      { status: 400, detail: "La cantidad solicitada no es válida." },
      { status: 409, detail: "No hay existencias suficientes de este producto." },
    ];
    let llamadas = 0;
    await page.route("**/cart/items/**", async (route) => {
      if (route.request().method() !== "PATCH") return route.continue();
      const e = errores[Math.min(llamadas++, errores.length - 1)];
      await route.fulfill({
        status: e.status,
        contentType: "application/problem+json",
        body: JSON.stringify({ type: "about:blank", title: "Error", status: e.status, detail: e.detail }),
      });
    });

    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    const linea = page.locator("main ul.ph-no-capture > li").first();
    const cantidad = linea.locator("span.grid.w-8");
    await expect(cantidad).toContainText("1");

    for (let i = 0; i < errores.length; i++) {
      const mas = linea.getByRole("button", { name: "Más" });
      test.skip(!(await mas.isEnabled()), "El armazón solo tiene 1 existencia: no se puede aumentar");
      await mas.click();

      // Se muestra el detail en español
      await expect(page.getByText(errores[i].detail)).toBeVisible();
      // La cantidad vuelve al valor previo
      await expect(cantidad).toContainText("1");
      await expect(mas).toBeEnabled({ timeout: 15_000 });
    }
    expect(llamadas).toBe(errores.length);
  });
});
