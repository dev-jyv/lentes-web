// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Precondición: SESIÓN (storageState por defecto del proyecto chromium). Solo lectura:
// nunca se pulsan corazones ni "Quitar".

const PRECIO = /Desde\s+\$\d{1,3}(,\d{3})*\.\d{2}/;

async function sinDesborde(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

// Blindaje de solo lectura: toda escritura a la API se aborta y se cuenta.
async function bloquearEscrituras(page: Page, vacio: boolean) {
  const estado = { escrituras: 0 };
  await page.route(/\/v1\//, async (route) => {
    const req = route.request();
    if (["POST", "PATCH", "PUT", "DELETE"].includes(req.method())) {
      estado.escrituras++;
      await route.abort();
      return;
    }
    // Forma del cliente: ListFavorites200 = { items: Favorite[] }.
    if (vacio && req.method() === "GET" && /\/me\/favorites(\?|$)/.test(req.url())) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [] }) });
      return;
    }
    await route.continue();
  });
  return estado;
}

async function ejecutarU4(page: Page, ancho: number, vacioForzado: boolean) {
  const estado = await bloquearEscrituras(page, vacioForzado);

  // 1. Abrir /cuenta/favoritos y observar (sin agregar ni quitar).
  await page.goto("/cuenta/favoritos");
  const main = page.locator("main");
  await expect(main.getByRole("heading", { level: 1, name: "Mis favoritos" })).toBeVisible();

  // Título de pestaña específico de favoritos, no el genérico del sitio.
  await expect.soft(page, "título de pestaña de favoritos").toHaveTitle(/Favoritos/i);

  const tarjetas = main.getByRole("list").locator("li").filter({ has: page.getByRole("link").filter({ has: page.locator("h3") }) });
  const mensajeVacio = main.getByText("Aún no tienes favoritos");
  await expect(tarjetas.first().or(mensajeVacio)).toBeVisible();

  if (await mensajeVacio.isVisible()) {
    // Estado vacío: mensaje en español y llamada a la acción hacia un catálogo.
    await expect.soft(mensajeVacio).toBeVisible();
    const cta = main.getByRole("link", { name: /Ver armazones|Ver lentes/ });
    await expect.soft(cta, "llamada a la acción").toBeVisible();
    await expect.soft(cta).toHaveAttribute("href", /^\/(armazones|lentes)$/);
    await expect.soft(tarjetas).toHaveCount(0);
  } else {
    // Rejilla igual a la del catálogo: imagen, marca, nombre y precio "Desde".
    const total = await tarjetas.count();
    expect.soft(total).toBeGreaterThan(0);
    for (let i = 0; i < total; i++) {
      const tarjeta = tarjetas.nth(i);
      await expect.soft(tarjeta.locator("img, :text('Sin imagen')").first(), `imagen de la tarjeta ${i + 1}`).toBeVisible();
      await expect.soft(tarjeta.locator("p").first(), `marca de la tarjeta ${i + 1}`).not.toBeEmpty();
      await expect.soft(tarjeta.getByRole("heading", { level: 3 }), `nombre de la tarjeta ${i + 1}`).not.toBeEmpty();
      await expect.soft(tarjeta, `precio de la tarjeta ${i + 1}`).toContainText(PRECIO);
    }
  }

  if (ancho <= 390) {
    expect.soft(await sinDesborde(page), "favoritos sin scroll horizontal").toBe(true);
  }

  // Solo lectura: ninguna escritura salió hacia la API.
  expect(estado.escrituras, "escrituras abortadas a /v1/").toBe(0);
}

test.describe("Cuenta (SESION, solo lectura)", () => {
  test.describe("escritorio 1440x900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("U4 Favoritos y estados vacios", async ({ page }) => {
      await ejecutarU4(page, 1440, false);
    });

    test("U4 Favoritos y estados vacios (lista vacia simulada)", async ({ page }) => {
      await ejecutarU4(page, 1440, true);
      await expect(page.locator("main").getByText("Aún no tienes favoritos")).toBeVisible();
    });
  });

  test.describe("movil 390x844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("U4 Favoritos y estados vacios en movil", async ({ page }) => {
      await ejecutarU4(page, 390, false);
    });

    test("U4 Favoritos y estados vacios en movil (lista vacia simulada)", async ({ page }) => {
      await ejecutarU4(page, 390, true);
      await expect(page.locator("main").getByText("Aún no tienes favoritos")).toBeVisible();
    });
  });
});
