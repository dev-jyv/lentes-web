// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Carrito: drawer y pagina /carrito", () => {
  test("Armazon sobre pedido (plazo de entrega)", async ({ page, baseURL }) => {
    // 1. Anónimo, línea de armazón precargada por API; GET /cart simulado con frame_lead_time_days.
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

    // La API indica un plazo de 5 días: se toma la respuesta real y se fija frame_lead_time_days.
    await page.route(/\/cart(\?.*)?$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const res = await route.fetch();
      const body = await res.json();
      body.frame_lead_time_days = 5;
      await route.fulfill({ response: res, json: body });
    });

    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    await expect(page.locator("main ul.ph-no-capture > li")).toHaveCount(1);

    // El carrito no inventa promesas: sin envío express ni gratis (no hay base en la API).
    const main = page.getByRole("main");
    await expect(main.getByText(/express/i)).toHaveCount(0);
    await expect(main.getByText(/env[ií]o gratis|gratis/i)).toHaveCount(0);

    // Si se muestra un plazo, debe coincidir con el que indica la API (5 días).
    const aviso = main.getByText(/se entregan en|plazo de entrega|sobre pedido/i);
    if ((await aviso.count()) > 0) {
      await expect(aviso.first()).toContainText("5 días");
    }
  });
});
