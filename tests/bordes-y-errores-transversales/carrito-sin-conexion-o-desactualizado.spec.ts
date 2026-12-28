import { expect, test, type Page } from "@playwright/test";
import { STORAGE_STATE } from "../../playwright.config";
import { address, cartOf, cors, lensItem, micasItem, mockGuestApi, mockSessionApi, payAndLeave, payButton, rx, rxHeader } from "../checkout-receta-opcional-spec-29/mocks";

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

// Al volver a la pestaña, React Query relee lo que tenga más de un minuto.
async function volverALaPestana(page: Page) {
  await page.clock.fastForward(61_000);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
}

// Responde 500 mientras `falla()` sea verdadero; si no, deja pasar a la simulación anterior.
async function con500(page: Page, url: RegExp, falla: () => boolean) {
  const cuenta = { errores: 0 };
  await page.route(url, (route) => {
    if (route.request().method() !== "GET" || !falla()) return route.fallback();
    cuenta.errores++;
    return route.fulfill({
      status: 500, contentType: "application/problem+json", headers: cors, body: JSON.stringify({ status: 500, title: "Error" }),
    });
  });
  return cuenta;
}
const CARRITO = /\/v1\/cart(\?.*)?$/;
const DIRECCIONES = /\/v1\/me\/addresses(\?.*)?$/;

// Sale del checkout sin recargar mientras se crea el pedido: la respuesta llega cuando ya está en otra página.
async function salirMientrasSeCrea(page: Page, checkout: RegExp) {
  let soltar = () => {};
  const atrasado = new Promise<void>((r) => { soltar = r; });
  let creando = false;
  await page.route(checkout, async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    creando = true;
    await atrasado;
    await route.fallback();
  });
  let mercadoPago = 0;
  page.on("request", (r) => { if (/mercadopago\.com/.test(r.url())) mercadoPago++; });
  await page.goto("/checkout");
  await expect(payButton(page)).toBeEnabled();
  await page.waitForTimeout(300);
  await payButton(page).click();
  await expect.poll(() => creando).toBe(true);
  await page.getByRole("banner").getByRole("link", { name: /Blinka/ }).first().click();
  await expect(page).toHaveURL(/\/$/);
  soltar();
  await expect(page.getByText("No terminaste de pagar")).toBeVisible();
  await page.waitForTimeout(500);
  expect(mercadoPago).toBe(0);
  await expect(page).toHaveURL(/\/$/);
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

  test("checkout de invitado: salir mientras se crea el pedido no lleva a Mercado Pago", async ({ page }) => {
    await mockGuestApi(page, { cart: uno });
    await salirMientrasSeCrea(page, /\/v1\/checkout\/guest$/);
  });

  test("checkout de invitado: al volver y pagar otra vez, el intento anterior no avisa ni redirige", async ({ page }) => {
    await mockGuestApi(page, { cart: uno });
    const soltar: (() => void)[] = [];
    await page.route(/\/v1\/checkout\/guest$/, async (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      await new Promise<void>((r) => soltar.push(r));
      await route.fallback();
    });
    let mercadoPago = 0;
    page.on("request", (r) => { if (/mercadopago\.com/.test(r.url())) mercadoPago++; });
    await page.goto("/checkout");
    await expect(payButton(page)).toBeEnabled();
    await page.waitForTimeout(300);
    await payButton(page).click();
    await expect.poll(() => soltar.length).toBe(1);
    await page.getByRole("banner").getByRole("link", { name: /Blinka/ }).first().click();
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await expect(payButton(page)).toBeEnabled();
    await page.waitForTimeout(300);
    await payButton(page).click();
    await expect.poll(() => soltar.length).toBe(2);
    const primera = page.waitForResponse(/\/v1\/checkout\/guest$/);
    soltar[0]();
    await primera;
    await page.waitForTimeout(500);
    await expect(page.getByText("No terminaste de pagar")).toHaveCount(0);
    expect(mercadoPago).toBe(0);
    soltar[1]();
    await expect.poll(() => mercadoPago).toBe(1);
  });

  test("checkout de invitado: un 500 al releer el carrito no borra lo escrito", async ({ page }) => {
    await page.clock.install();
    await mockGuestApi(page, { cart: uno, seedDraft: false });
    let falla = false;
    const cuenta = await con500(page, CARRITO, () => falla);
    await page.goto("/checkout");
    await page.getByRole("button", { name: "Continuar como invitado" }).click();
    const nombre = page.getByLabel("Nombre", { exact: true });
    await nombre.fill("Ana");
    falla = true;
    await volverALaPestana(page);
    await expect.poll(() => cuenta.errores).toBeGreaterThan(0);
    await expect(aviso(page, "Puede que falten cambios recientes")).toBeVisible();
    await expect(nombre).toHaveValue("Ana");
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

  test("checkout con sesión: salir mientras se crea el pedido no lleva a Mercado Pago", async ({ page }) => {
    await mockSessionApi(page, { cart: uno });
    await salirMientrasSeCrea(page, /\/v1\/checkout(\?.*)?$/);
  });

  test("checkout con sesión: un 500 al releer carrito y direcciones no borra lo escrito", async ({ page }) => {
    await page.clock.install();
    await mockSessionApi(page, { cart: uno });
    let falla = false;
    const carrito = await con500(page, CARRITO, () => falla);
    const direcciones = await con500(page, DIRECCIONES, () => falla);
    await page.goto("/checkout");
    await page.locator("#step-address-header").click();
    await page.getByRole("button", { name: "Agregar otra dirección" }).click();
    const calle = page.getByLabel("Calle");
    await calle.fill("Calle E2E");
    falla = true;
    await volverALaPestana(page);
    await expect.poll(() => Math.min(carrito.errores, direcciones.errores)).toBeGreaterThan(0);
    await expect(aviso(page, "Puede que falten cambios recientes")).toBeVisible();
    await expect(calle).toHaveValue("Calle E2E");
    // Sigue sabiendo que ya hay direcciones: la nueva no pasa a predeterminada sin marcarlo.
    await expect(page.getByRole("checkbox", { name: "Usar como dirección predeterminada" })).not.toBeChecked();
  });

  test("checkout con sesión: si no cargan las direcciones, no ofrece el formulario como si no hubiera", async ({ page }) => {
    await mockSessionApi(page, { cart: uno });
    let falla = true;
    await con500(page, DIRECCIONES, () => falla);
    await page.goto("/checkout");
    await expect(aviso(page, "No pudimos cargar tus direcciones")).toBeVisible();
    await expect(page.getByLabel("Calle")).toHaveCount(0);
    falla = false;
    await page.getByRole("main").getByRole("button", { name: "Reintentar" }).click();
    await expect(page.getByText(address.recipient).first()).toBeVisible();
    await expect(payButton(page)).toBeEnabled();
  });

  test("checkout con sesión: la dirección recién guardada sigue elegida aunque falle la relectura", async ({ page }) => {
    await mockSessionApi(page, { cart: uno });
    let falla = false;
    await con500(page, DIRECCIONES, () => falla);
    const nueva = { ...address, id: "e2e-addr-2", recipient: "E2E Nueva", references: "Portón", is_default: false };
    await page.route(DIRECCIONES, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      falla = true;
      return route.fulfill({ status: 201, contentType: "application/json", headers: cors, body: JSON.stringify(nueva) });
    });
    await page.route(/\/v1\/postal-codes\//, (route) => route.abort());
    await page.goto("/checkout");
    await page.locator("#step-address-header").click();
    await page.getByRole("button", { name: "Agregar otra dirección" }).click();
    const panel = page.locator("#step-address-panel");
    for (const [campo, valor] of [
      ["Código postal", "06600"], ["Nombre de quien recibe", "E2E Nueva"], ["Calle", "Av. Reforma"], ["No. exterior", "100"],
      ["Colonia", "Juárez"], ["Municipio o ciudad", "CDMX"], ["Estado", "CDMX"], ["Teléfono (10 dígitos)", "5555555555"],
      ["Referencias de entrega", "Portón"],
    ]) await panel.getByLabel(campo, { exact: true }).fill(valor);
    await panel.getByRole("button", { name: "Guardar dirección" }).click();
    await expect(payButton(page)).toBeEnabled();
    await expect(page.locator("#step-payment-panel")).toContainText("E2E Nueva");
  });

  test("checkout con sesión: si no cargan las recetas, no pide capturar la que ya está guardada", async ({ page }) => {
    await mockSessionApi(page, {
      cart: cartOf(micasItem), prescriptions: [rx({ id: "e2e-rx-micas", kind: "glasses", pd_mm: 62 })],
    });
    let falla = true;
    await con500(page, /\/v1\/me\/prescriptions(\?.*)?$/, () => falla);
    await page.goto("/checkout");
    await expect(aviso(page, "No pudimos cargar tus recetas")).toBeVisible();
    await expect(page.getByText("Tus micas necesitan la graduación")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Poder (esfera)" })).toHaveCount(0);
    falla = false;
    await page.getByRole("main").getByRole("button", { name: "Reintentar" }).click();
    await expect(payButton(page)).toBeEnabled();
  });

  test("resultado del pago sin red: el aviso de no volver a pagar no desaparece", async ({ page }) => {
    test.setTimeout(60_000);
    let consultas = 0;
    await page.route(/\/v1\/me\/orders\/[^/]+$/, (route) => {
      if (route.request().method() === "GET") consultas++;
      return route.abort();
    });
    await page.goto("/checkout/resultado?external_reference=0f0e0d0c-0b0a-4908-8706-050403020100");
    const nota = page.getByText("Si ya pagaste, no vuelvas a pagar", { exact: false });
    await expect(nota).toBeVisible({ timeout: 20_000 });
    // Vigila la página durante el siguiente sondeo completo, sin depender de cuándo se mire.
    await page.evaluate(() => {
      const w = window as unknown as { desaparecio: boolean };
      w.desaparecio = false;
      new MutationObserver(() => {
        if (!document.body.innerText.includes("no vuelvas a pagar")) w.desaparecio = true;
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    const antes = consultas;
    await expect.poll(() => consultas, { timeout: 25_000 }).toBeGreaterThan(antes + 1);
    expect(await page.evaluate(() => (window as unknown as { desaparecio: boolean }).desaparecio)).toBe(false);
    await expect(nota).toBeVisible();
  });
});
