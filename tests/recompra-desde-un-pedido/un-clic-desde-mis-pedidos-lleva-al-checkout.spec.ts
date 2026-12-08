// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
// "Volver a pedir" en Mis pedidos y en el detalle: un clic copia el pedido al carrito y lleva al pago.
// La lista, el detalle y POST /reorder van simulados: el carrito real de la cuenta no se toca.
import { expect, type Page, test } from "@playwright/test";

const ORDER_ID = "00000000-0000-4000-8000-000000000e3a";

const resumen = {
  id: ORDER_ID,
  number: 987700,
  status: "delivered",
  total_cents: 124000,
  units: 2,
  reorderable: true,
  frame_lines: [],
  created_at: "2026-11-05T18:00:00Z",
  paid_at: "2026-11-05T18:05:00Z",
  tracking_carrier: "Estafeta",
  tracking_number: "E2E123",
};

const pedido = {
  ...resumen,
  subtotal_cents: 124000,
  shipping_cents: 0,
  discount_cents: 0,
  has_account: true,
  prescriptions: [],
  items: [
    {
      category: "contact_lens", lens_package_name: null, lens_treatment: null, treatment_price_cents: null,
      product_name: "Lente de prueba E2E", brand_name: "Marca E2E", product_slug: "lente-de-prueba-e2e", sku: "E2E-LENS-1",
      eye: "right", quantity: 2, unit_price_cents: 62000, sphere: -2.75, cylinder: null, axis: null, addition: null,
      dominance: null, base_curve: 8.6, diameter: 14.2,
    },
  ],
};

// Línea de carrito completa (el carrito y el encabezado la pintan tal cual).
const lineaCarrito = (i: number) => ({
  id: `00000000-0000-4000-8000-00000000c${String(i).padStart(3, "0")}`, category: "contact_lens",
  variant_id: `00000000-0000-4000-8000-00000000d${String(i).padStart(3, "0")}`, sku: `E2E-LENS-${i}`, eye: "right",
  quantity: 1, unit_price_cents: 62000, line_total_cents: 62000, available: 10, on_demand: false, purchasable: true,
  product: { name: `Lente E2E ${i}`, slug: "lente-de-prueba-e2e", brand: "Marca E2E", image_url: null, requires_prescription: false },
  sphere: -2.75, cylinder: null, axis: null, addition: null, dominance: null, base_curve: 8.6, diameter: 14.2, color: null,
  lens_package: null, frame_price_cents: null, package_price_cents: null, lens_treatment: null, treatment_price_cents: null,
});

const carritoVacio = { items: [], subtotal_cents: 0, item_count: 0, frame_lead_time_days: null, cart_token: null };

// `lineasAntes`: líneas de otros productos que ya tenía el carrito (0: va directo al pago; más: a revisar el carrito).
// `previas`: líneas explícitas que el carrito trae siempre (p. ej. las de este mismo pedido).
// Tras la recompra se suma la línea del pedido. El checkout y el carrito no dependen de la cuenta real.
async function simular(page: Page, reorder: { status: number; body: object }, lineasAntes = 0, previas: object[] = []) {
  const llamadas = { reorder: 0 };
  await page.route(/\/cart(\?.*)?$/, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const n = lineasAntes + (llamadas.reorder > 0 ? 1 : 0);
    const items = [...previas, ...Array.from({ length: n }, (_, i) => lineaCarrito(i + 10))];
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...carritoVacio, items }) });
  });
  await page.route(/\/me\/orders(\?.*)?$/, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [resumen], next_cursor: null }) });
  });
  await page.route(`**/me/orders/${ORDER_ID}`, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(pedido) });
  });
  await page.route(`**/me/orders/${ORDER_ID}/reorder`, (route) => {
    llamadas.reorder++;
    return route.fulfill({
      status: reorder.status,
      contentType: reorder.status === 200 ? "application/json" : "application/problem+json",
      body: JSON.stringify(reorder.body),
    });
  });
  return llamadas;
}

const EMPTY_CHECKOUT = "Tu carrito está vacío.";

const tarjeta = (page: Page) => page.getByRole("main").locator("li").filter({ hasText: "LC-987700" });

test.describe("Recompra en un clic", () => {
  test("Desde Mis pedidos, Volver a pedir lleva directo al checkout", async ({ page }) => {
    const llamadas = await simular(page, { status: 200, body: { added: 1, unavailable: [] } });
    await page.goto("/cuenta/pedidos");

    const boton = tarjeta(page).getByRole("button", { name: "Volver a pedir" });
    await expect(boton).toBeEnabled();
    await boton.click();

    await expect(page).toHaveURL(/\/checkout$/);
    // El carrito ya viene recargado: el checkout nunca dice que está vacío
    await expect(page.getByRole("main")).toContainText("Lente E2E 10");
    await expect(page.getByText(EMPTY_CHECKOUT)).toHaveCount(0);
    expect(llamadas.reorder).toBe(1);
  });

  test("Desde el detalle del pedido, Volver a pedir lleva directo al checkout", async ({ page }) => {
    const llamadas = await simular(page, { status: 200, body: { added: 1, unavailable: [] } });
    await page.goto(`/cuenta/pedidos/${ORDER_ID}`);

    await page.getByRole("main").getByRole("button", { name: "Volver a pedir" }).click();

    await expect(page).toHaveURL(/\/checkout$/);
    expect(llamadas.reorder).toBe(1);
  });

  test("Si el carrito ya tenía otros artículos, lleva a revisarlo en vez de al pago", async ({ page }) => {
    const llamadas = await simular(page, { status: 200, body: { added: 1, unavailable: [] } }, 2);
    await page.goto("/cuenta/pedidos");
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();

    await expect(page).toHaveURL(/\/carrito$/);
    await expect(page.getByText("Tu carrito ya tenía otros artículos: revísalo antes de pagar.")).toBeVisible();
    expect(llamadas.reorder).toBe(1);
  });

  test("Con la sesión vencida y sin poder renovarla, lleva al login y vuelve a Mis pedidos", async ({ page }) => {
    const llamadas = await simular(page, { status: 401, body: { title: "Unauthorized", status: 401, detail: "Sesión vencida" } });
    await page.goto("/cuenta/pedidos?estado=entregados");
    // La renovación y el cierre de sesión van a Supabase: se simulan para no rotar ni revocar la sesión compartida.
    let renovo = 0;
    await page.route(/\/auth\/v1\/token\?grant_type=refresh_token/, (route) => {
      renovo++;
      return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" }) });
    });
    let cerroSesion = false;
    await page.route(/\/auth\/v1\/logout/, (route) => { cerroSesion = true; return route.fulfill({ status: 204 }); });
    // Se intercepta /login para ver el destino exacto.
    let destino = "";
    await page.route(/\/login\?/, (route) => {
      destino = route.request().url();
      return route.fulfill({ status: 200, contentType: "text/html", body: "<h1>login</h1>" });
    });
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();
    await expect.poll(() => destino).toContain("/login?next=%2Fcuenta%2Fpedidos%3Festado%3Dentregados");
    expect(renovo).toBe(1);
    expect(cerroSesion).toBe(true);
    // Sin renovar no se repite el POST
    expect(llamadas.reorder).toBe(1);
  });

  test("Mientras una recompra corre, los demás botones de la lista quedan bloqueados", async ({ page }) => {
    const OTRO = "00000000-0000-4000-8000-000000000e3b";
    await simular(page, { status: 200, body: { added: 1, unavailable: [] } });
    // Segunda tarjeta en la lista; la recompra de la primera tarda para observar el bloqueo
    await page.route(/\/me\/orders(\?.*)?$/, (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const items = [resumen, { ...resumen, id: OTRO, number: 987701 }];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items, next_cursor: null }) });
    });
    let segunda = 0;
    await page.route(`**/me/orders/${OTRO}/reorder`, (route) => { segunda++; return route.abort(); });
    await page.route(`**/me/orders/${ORDER_ID}/reorder`, async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ added: 1, unavailable: [] }) });
    });
    await page.goto("/cuenta/pedidos");
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();
    const otra = page.getByRole("main").locator("li").filter({ hasText: "LC-987701" }).getByRole("button", { name: "Volver a pedir" });
    await expect(otra).toBeDisabled();
    await expect(page).toHaveURL(/\/checkout$/);
    expect(segunda).toBe(0);
  });

  test("Si algo no se pudo agregar, avisa y deja pagar lo disponible", async ({ page }) => {
    const llamadas = await simular(page, {
      status: 200,
      body: { added: 1, unavailable: [{ product_name: "Producto agotado E2E", reason: "out_of_stock" }] },
    });
    await page.goto("/cuenta/pedidos");
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();

    // Next también expone un role="alert" (route announcer): se filtra por texto
    const alerta = tarjeta(page).getByRole("alert").filter({ hasText: "Algunos artículos no se pudieron agregar:" });
    await expect(alerta).toBeVisible();
    await expect(alerta.getByText("Producto agotado E2E: agotado")).toBeVisible();
    await expect(alerta.getByRole("link", { name: "Pagar lo disponible" })).toHaveAttribute("href", "/checkout");
    await expect(alerta.getByRole("link", { name: "Revisar el carrito" })).toHaveAttribute("href", "/carrito");
    await expect(page).toHaveURL(/\/cuenta\/pedidos$/);
    expect(llamadas.reorder).toBe(1);
  });

  test("Con artículos no disponibles y carrito previo, solo ofrece revisar el carrito", async ({ page }) => {
    await simular(page, {
      status: 200,
      body: { added: 1, unavailable: [{ product_name: "Producto agotado E2E", reason: "out_of_stock" }] },
    }, 2);
    await page.goto("/cuenta/pedidos");
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();
    const alerta = tarjeta(page).getByRole("alert").filter({ hasText: "Algunos artículos no se pudieron agregar:" });
    await expect(alerta).toBeVisible();
    await expect(alerta).toContainText("Tu carrito ya tenía otros artículos");
    await expect(alerta.getByRole("link", { name: "Pagar lo disponible" })).toHaveCount(0);
    await expect(alerta.getByRole("link", { name: "Revisar el carrito" })).toHaveAttribute("href", "/carrito");
  });

  test("Con resultado parcial, el aviso reemplaza al botón", async ({ page }) => {
    await simular(page, { status: 200, body: { added: 1, unavailable: [{ product_name: "Producto agotado E2E", reason: "out_of_stock" }] } });
    await page.goto("/cuenta/pedidos");
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();
    await expect(tarjeta(page).getByRole("link", { name: "Pagar lo disponible" })).toBeVisible();
    await expect(tarjeta(page).getByRole("button", { name: "Volver a pedir" })).toHaveCount(0);
  });

  test("Si el carrito no se pudo leer, lleva a revisarlo con un aviso neutro", async ({ page }) => {
    const llamadas = await simular(page, { status: 200, body: { added: 1, unavailable: [] } });
    // Solo falla la lectura que la recompra hace entre el clic y el POST (no la del encabezado al cargar)
    let armado = false;
    await page.route(/\/cart(\?.*)?$/, (route) => {
      if (route.request().method() !== "GET" || !armado || llamadas.reorder > 0) return route.fallback();
      return route.fulfill({ status: 500, contentType: "application/problem+json", body: JSON.stringify({ title: "Error", status: 500 }) });
    });
    await page.goto("/cuenta/pedidos");
    const boton = tarjeta(page).getByRole("button", { name: "Volver a pedir" });
    await expect(boton).toBeEnabled();
    armado = true;
    await boton.click();
    await expect(page).toHaveURL(/\/carrito$/);
    await expect(page.getByText("Agregamos tu pedido. Revisa tu carrito antes de pagar.")).toBeVisible();
  });

  test("Si la recompra no responde a tiempo, avisa y deja reintentar (repetir no duplica)", async ({ page }) => {
    test.setTimeout(90_000);
    await simular(page, { status: 200, body: { added: 1, unavailable: [] } });
    let posts = 0;
    await page.route(`**/me/orders/${ORDER_ID}/reorder`, async (route) => {
      posts++;
      if (posts === 1) {
        await new Promise((r) => setTimeout(r, 17_000));
        return route.fulfill({ status: 200, contentType: "application/json", body: "{}" }).catch(() => undefined);
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ added: 1, unavailable: [] }) });
    });
    await page.goto("/cuenta/pedidos");
    const boton = tarjeta(page).getByRole("button", { name: "Volver a pedir" });
    await boton.click();
    await expect(tarjeta(page).getByText("No recibimos respuesta a tiempo. Intenta de nuevo.")).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/cuenta\/pedidos$/);
    await expect(boton).toBeEnabled();
    // El reintento funciona y lleva al pago
    await boton.click();
    await expect(page).toHaveURL(/\/checkout$/);
    expect(posts).toBe(2);
  });

  test("Con un error de pasarela (504), avisa y deja reintentar", async ({ page }) => {
    const llamadas = await simular(page, { status: 504, body: { title: "Gateway Timeout", status: 504 } });
    await page.goto("/cuenta/pedidos");
    const boton = tarjeta(page).getByRole("button", { name: "Volver a pedir" });
    await boton.click();
    await expect(tarjeta(page).getByText("No pudimos preparar tu carrito. Intenta de nuevo.")).toBeVisible();
    await expect(boton).toBeEnabled();
    await expect(page).toHaveURL(/\/cuenta\/pedidos$/);
    expect(llamadas.reorder).toBe(1);
  });

  test("Repetir la recompra tras volver atrás sigue yendo al pago (las líneas del mismo pedido no cuentan)", async ({ page }) => {
    // El carrito ya trae la línea de este pedido (misma clave, mismo ojo, no más cajas): no es "otro artículo"
    const llamadas = await simular(page, { status: 200, body: { added: 1, unavailable: [] } }, 0, [
      { ...lineaCarrito(0), sku: "E2E-LENS-1", eye: "right", quantity: 2 },
    ]);
    await page.goto("/cuenta/pedidos");
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();
    await expect(page).toHaveURL(/\/checkout$/);
    expect(llamadas.reorder).toBe(1);
  });

  test("Más cajas de las pedidas en el carrito cuentan como otro artículo", async ({ page }) => {
    await simular(page, { status: 200, body: { added: 1, unavailable: [] } }, 0, [
      { ...lineaCarrito(0), sku: "E2E-LENS-1", eye: "right", quantity: 6 },
    ]);
    await page.goto("/cuenta/pedidos");
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();
    await expect(page).toHaveURL(/\/carrito$/);
    await expect(page.getByText("Tu carrito ya tenía otros artículos: revísalo antes de pagar.")).toBeVisible();
  });

  test("El aviso de resultado parcial sobrevive al cambio de filtro", async ({ page }) => {
    await simular(page, { status: 200, body: { added: 1, unavailable: [{ product_name: "Producto agotado E2E", reason: "out_of_stock" }] } });
    await page.goto("/cuenta/pedidos");
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();
    await expect(tarjeta(page).getByText("Producto agotado E2E: agotado")).toBeVisible();
    await page.getByRole("button", { name: "En curso" }).click();
    await expect(tarjeta(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Todos" }).click();
    await expect(tarjeta(page).getByText("Producto agotado E2E: agotado")).toBeVisible();
    await expect(tarjeta(page).getByRole("button", { name: "Volver a pedir" })).toHaveCount(0);
  });

  test("Sin conexión, avisa y el botón queda disponible para reintentar", async ({ page, context }) => {
    await simular(page, { status: 200, body: { added: 1, unavailable: [] } });
    // Playwright responde las rutas simuladas aunque el contexto esté sin conexión: el POST se aborta a mano.
    let intentos = 0;
    await page.route(`**/me/orders/${ORDER_ID}/reorder`, (route) => { intentos++; return route.abort("internetdisconnected"); });
    await page.goto("/cuenta/pedidos");
    const boton = tarjeta(page).getByRole("button", { name: "Volver a pedir" });
    await expect(boton).toBeEnabled();
    await context.setOffline(true);
    await boton.click();
    await expect(tarjeta(page).getByText("No recibimos respuesta a tiempo. Intenta de nuevo.")).toBeVisible();
    await expect(boton).toBeEnabled();
    await expect(page).toHaveURL(/\/cuenta\/pedidos$/);
    expect(intentos).toBe(1);
    await context.setOffline(false);
  });

  test("Una línea igual a un renglón no disponible cuenta como otro artículo", async ({ page }) => {
    // El carrito ya trae el lente del pedido, pero la recompra lo devuelve agotado: esa línea es de antes
    await simular(page, {
      status: 200,
      // `added` 1: otro renglón sí entró, así que sin la corrección se ofrecería pagar
      body: { added: 1, unavailable: [{ product_name: "Lente de prueba E2E", reason: "out_of_stock" }] },
    }, 0, [{ ...lineaCarrito(0), sku: "E2E-LENS-1", eye: "right", quantity: 2 }]);
    await page.goto("/cuenta/pedidos");
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();
    const alerta = tarjeta(page).getByRole("alert").filter({ hasText: "Algunos artículos no se pudieron agregar:" });
    await expect(alerta).toBeVisible();
    await expect(alerta.getByRole("link", { name: "Pagar lo disponible" })).toHaveCount(0);
    await expect(alerta).toContainText("Tu carrito ya tenía otros artículos");
  });

  test("Al volver con Atrás desde el carrito, el aviso viejo no reaparece", async ({ page }) => {
    await simular(page, { status: 200, body: { added: 1, unavailable: [{ product_name: "Producto agotado E2E", reason: "out_of_stock" }] } });
    await page.goto("/cuenta/pedidos");
    await tarjeta(page).getByRole("button", { name: "Volver a pedir" }).click();
    await tarjeta(page).getByRole("link", { name: "Revisar el carrito" }).click();
    await expect(page).toHaveURL(/\/carrito$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/cuenta\/pedidos$/);
    await expect(tarjeta(page).getByRole("button", { name: "Volver a pedir" })).toBeEnabled();
    await expect(tarjeta(page).getByText("Producto agotado E2E: agotado")).toHaveCount(0);
  });

  test("Si la recompra falla, avisa y el botón queda disponible para reintentar", async ({ page }) => {
    const llamadas = await simular(page, { status: 500, body: { title: "Internal Server Error", status: 500, detail: "Error simulado" } });
    await page.goto("/cuenta/pedidos");
    const boton = tarjeta(page).getByRole("button", { name: "Volver a pedir" });
    await boton.click();

    // Se muestra el `detail` de la API
    await expect(tarjeta(page).getByText("Error simulado")).toBeVisible();
    await expect(boton).toBeEnabled();
    await expect(page).toHaveURL(/\/cuenta\/pedidos$/);
    expect(llamadas.reorder).toBe(1);
  });
});
