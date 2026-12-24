import { expect, test, type Page } from "@playwright/test";
import { STORAGE_STATE } from "../../playwright.config";
import { cartOf, cors, lensItem, micasItem, mockGuestApi, mockSessionApi, payAndLeave, payButton, rxHeader } from "../checkout-receta-opcional-spec-29/mocks";

// Todo simulado: nada llega a la API ni al carrito de la cuenta.
const armazon = { ...micasItem, lens_package: null, package_price_cents: null, unit_price_cents: 120000, line_total_cents: 120000 };
const uno = cartOf(armazon as unknown as typeof micasItem);
const dos = cartOf({ ...armazon, quantity: 2, line_total_cents: 240000 } as unknown as typeof micasItem);

// Tapa el carrito simulado: devuelve `estado.carrito`, o corta la lectura si es null.
async function carritoCambiante(page: Page, estado: { carrito: object | null }) {
  await page.route(/\/v1\/cart(\?.*)?$/, (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    if (!estado.carrito) return route.abort();
    return route.fulfill({
      status: 200, contentType: "application/json", headers: cors,
      body: JSON.stringify(estado.carrito),
    });
  });
}

// En escritorio, el resumen lateral; en móvil, el plegable, que muestra el monto aunque esté cerrado.
const resumen = (page: Page) =>
  page.getByRole("complementary", { name: "Resumen" }).or(page.getByRole("main").locator("details > summary").filter({ visible: true }));
const aviso = (page: Page, texto: string) => page.getByRole("main").getByRole("alert").filter({ hasText: texto });

async function noPagaSiCambio(page: Page, enviados: unknown[], estado: { carrito: object | null }) {
  await expect(payButton(page)).toBeEnabled();
  await page.waitForTimeout(300); // el Turnstile simulado entrega el token

  // El carrito cambió en otra pestaña: no se cobra un total distinto del que se ve.
  estado.carrito = dos;
  await payButton(page).click();
  await expect(aviso(page, "Tu carrito cambió")).toBeVisible();
  await expect(resumen(page)).toContainText("2,400");
  expect(enviados).toHaveLength(0);

  // Sin poder releerlo tampoco se cobra, y el checkout sigue a la vista.
  estado.carrito = null;
  await payButton(page).click();
  await expect(aviso(page, "No pudimos confirmar tu carrito")).toBeVisible();
  expect(enviados).toHaveLength(0);

  // Confirmado el resumen a la vista, el pago sigue.
  estado.carrito = dos;
  await payAndLeave(page);
  expect(enviados).toHaveLength(1);
}

test.describe("Carrito sin conexión o desactualizado: invitado", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("checkout de invitado: no paga si el carrito cambió o no se puede releer", async ({ page }) => {
    const { sent } = await mockGuestApi(page, { cart: uno });
    const estado: { carrito: object | null } = { carrito: uno };
    await carritoCambiante(page, estado);
    await page.goto("/checkout");
    await noPagaSiCambio(page, sent.checkout, estado);
  });

  test("checkout de invitado: avisa si el resumen puede no estar al día", async ({ page }) => {
    await mockGuestApi(page, { cart: uno });
    const estado: { carrito: object | null } = { carrito: uno };
    await carritoCambiante(page, estado);
    // El pago se rechaza y la relectura que sigue falla.
    await page.route(/\/v1\/checkout\/guest$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      estado.carrito = null;
      return route.fulfill({
        status: 409, contentType: "application/problem+json", headers: cors,
        body: JSON.stringify({ status: 409, detail: "Sin existencias E2E" }),
      });
    });
    await page.goto("/checkout");
    await expect(payButton(page)).toBeEnabled();
    await page.waitForTimeout(300);
    await payButton(page).click();
    await expect(aviso(page, "Puede que falten cambios recientes")).toBeVisible();
    await expect(resumen(page)).toContainText("1,200");

    // React Query agota sus reintentos antes de ofrecer "Reintentar".
    const reintentar = page.getByRole("main").getByRole("button", { name: "Reintentar" });
    await expect(reintentar).toBeEnabled({ timeout: 15_000 });
    estado.carrito = dos;
    await reintentar.click();
    await expect(resumen(page)).toContainText("2,400");
    await expect(aviso(page, "Puede que falten cambios recientes")).toHaveCount(0);
  });

  test("checkout de invitado: si el carrito nuevo pide receta, el aviso se ve en ese paso", async ({ page }) => {
    const { sent } = await mockGuestApi(page, { cart: uno });
    const estado: { carrito: object | null } = { carrito: uno };
    await carritoCambiante(page, estado);
    await page.goto("/checkout");
    await expect(payButton(page)).toBeEnabled();
    await page.waitForTimeout(300);
    estado.carrito = cartOf(armazon as unknown as typeof micasItem, lensItem("right", -1.5));
    await payButton(page).click();
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    await expect(aviso(page, "Tu carrito cambió")).toBeFocused();
    expect(sent.checkout).toHaveLength(0);

    // Al volver a Pago, Turnstile se monta de nuevo y el pago sigue.
    await page.getByRole("button", { name: "Continuar sin receta" }).click();
    await expect(payButton(page)).toBeEnabled();
    await page.waitForTimeout(300);
    await payAndLeave(page);
    expect(sent.checkout).toHaveLength(1);
  });

  test("checkout de invitado: salir mientras se confirma el carrito no crea el pedido", async ({ page }) => {
    const { sent } = await mockGuestApi(page, { cart: uno });
    let lecturas = 0;
    let soltar = () => {};
    const atrasada = new Promise<void>((r) => { soltar = r; });
    await page.route(/\/v1\/cart(\?.*)?$/, async (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      if (++lecturas > 1) await atrasada;
      await route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(uno) }).catch(() => {});
    });
    await page.goto("/checkout");
    await expect(payButton(page)).toBeEnabled();
    await page.waitForTimeout(300);
    await payButton(page).click();
    await expect.poll(() => lecturas).toBeGreaterThan(1);
    // Navegación del cliente (sin recargar): la petición sigue viva.
    await page.getByRole("banner").getByRole("link", { name: /Blinka/ }).first().click();
    await expect(page).toHaveURL(/\/$/);
    soltar();
    await page.waitForTimeout(1000);
    expect(sent.checkout).toHaveLength(0);
    await expect(page).toHaveURL(/\/$/);
  });

  test("carrito: una relectura atrasada no regresa el producto quitado", async ({ page }) => {
    let lecturas = 0;
    let soltar = () => {};
    const atrasada = new Promise<void>((r) => { soltar = r; });
    await page.route(/\/v1\/cart(\?.*)?$/, async (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (++lecturas > 1) await atrasada;
      await route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(uno) }).catch(() => {});
    });
    await page.route(/\/v1\/cart\/items\/[^/]+$/, (route) => {
      const metodo = route.request().method();
      if (metodo === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      return metodo === "DELETE"
        ? route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(cartOf()) })
        : route.fulfill({ status: 409, headers: cors, contentType: "application/problem+json", body: JSON.stringify({ status: 409, detail: "Sin existencias E2E" }) });
    });
    await page.goto("/carrito");
    const main = page.getByRole("main");
    await main.getByRole("button", { name: "Más" }).click();
    await expect(page.getByText("Sin existencias E2E")).toBeVisible();
    await expect.poll(() => lecturas).toBeGreaterThan(1);
    await main.getByRole("button", { name: /^Quitar .* del carrito$/ }).click();
    await expect(main.getByText("Tu carrito está vacío.")).toBeVisible();
    soltar();
    await page.waitForTimeout(500);
    await expect(main.getByText("Tu carrito está vacío.")).toBeVisible();
  });

  for (const accion of ["Más", /^Quitar .* del carrito$/]) {
    test(`carrito sin conexión: "${accion}" avisa y no deja el carrito bloqueado`, async ({ page, context }) => {
      await carritoCambiante(page, { carrito: uno });
      let cambios = 0;
      await page.route(/\/v1\/cart\/items\/[^/]+$/, (route) => {
        if (route.request().method() !== "OPTIONS") cambios++;
        return route.abort();
      });
      await page.goto("/carrito");
      const boton = page.getByRole("main").getByRole("button", { name: accion });
      await expect(boton).toBeEnabled();
      await context.setOffline(true);
      await boton.click();
      await expect(page.getByText("No pudimos actualizar tu carrito. Intenta de nuevo.")).toBeVisible();
      await expect(boton).toBeEnabled();

      // Al volver la red el cambio no se aplica solo.
      const antes = cambios;
      await context.setOffline(false);
      await expect(aviso(page, "Puede que falten cambios recientes")).toHaveCount(0);
      expect(cambios).toBe(antes);
    });
  }
});

test.describe("Carrito sin conexión o desactualizado: con sesión", () => {
  test.use({ storageState: STORAGE_STATE });

  test("checkout con sesión: no paga si el carrito cambió o no se puede releer", async ({ page }) => {
    const { sent } = await mockSessionApi(page, { cart: uno });
    const estado: { carrito: object | null } = { carrito: uno };
    await carritoCambiante(page, estado);
    await page.goto("/checkout");
    await noPagaSiCambio(page, sent.checkout, estado);
  });
});
