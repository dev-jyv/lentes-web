// spec: specs/SPEC-27-consulta-de-pedidos-sin-sesion.md
// seed: tests/seed.spec.ts
import { expect, test, type Page, type Route } from "@playwright/test";

// Anónimo: la consulta no usa la sesión. Datos ficticios; la API se simula salvo en el último caso.
test.use({ storageState: { cookies: [], origins: [] } });

const ORDER_ID = "00000000-0000-4000-8000-0000000000ab";
const TOKEN = "tok-consulta";

const order = (hasAccount: boolean) => ({
  id: ORDER_ID, number: 123, status: "shipped", subtotal_cents: 150000, shipping_cents: 0, discount_cents: 0, total_cents: 150000,
  created_at: "2026-11-30T12:00:00Z", paid_at: "2026-11-30T12:05:00Z", tracking_carrier: "Estafeta", tracking_number: "E2E123",
  has_account: hasAccount,
  items: [{
    category: "frame", product_slug: "armazon-falso", product_name: "Armazón Falso", brand_name: "Marca Falsa", color: "Negro",
    quantity: 1, unit_price_cents: 150000, eye: null, lens_package_name: null, lens_treatment: null,
  }],
  shipping_address: { recipient: "Ana Prueba", street: "Calle Falsa", ext_number: "1", int_number: null, neighborhood: "Centro",
    city: "Ciudad de México", state: "Ciudad de México", postal_code: "06000", phone: "5500000000", references: null },
});

const problem = (route: Route, status: number, detail: string) =>
  route.fulfill({ status, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "", status, detail }) });

// Turnstile simulado: entrega un token al renderizar y otro tras cada reset, como el widget real.
async function abrir(page: Page, ruta = "/pedido") {
  await page.route("https://challenges.cloudflare.com/**", (r) => r.fulfill({
    status: 200, contentType: "application/javascript",
    body: `window.turnstile = {
      render: function (_el, opts) { window.__e2eOpts = opts; setTimeout(function () { opts.callback("e2e-fake-token"); window.__e2eTurnstile = true; }, 0); return "e2e-widget"; },
      reset: function () { setTimeout(function () { window.__e2eOpts.callback("e2e-fake-token"); }, 0); },
      remove: function () {} };`,
  }));
  await page.goto(ruta);
  await page.waitForFunction(() => (window as unknown as { __e2eTurnstile?: boolean }).__e2eTurnstile === true);
  const main = page.getByRole("main");
  return {
    main,
    folio: main.getByLabel("Folio"),
    contacto: main.getByLabel("Correo o teléfono"),
    consultar: main.getByRole("button", { name: "Consultar" }),
  };
}

test.describe("Consulta de pedidos sin sesión", () => {
  test("el pie de página enlaza a la consulta", async ({ page }) => {
    await page.goto("/");
    const enlace = page.getByRole("contentinfo").getByRole("link", { name: "Consulta tu pedido" });
    await expect(enlace).toHaveAttribute("href", "/pedido");
    await enlace.click();
    await expect(page.getByRole("heading", { level: 1, name: "Consulta tu pedido" })).toBeVisible();
    await expect(page).toHaveTitle(/Consulta tu pedido/);
  });

  test("encontrado por correo abre el pedido; un pedido de cuenta invita a iniciar sesión", async ({ page }) => {
    const enviados: unknown[] = [];
    await page.route("**/v1/orders/lookup", (r) => {
      enviados.push(r.request().postDataJSON());
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ order_id: ORDER_ID, order_token: TOKEN }) });
    });
    await page.route("**/v1/guest/orders/*", (r) => r.request().headers()["x-order-token"] === TOKEN
      ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(order(true)) })
      : problem(r, 404, "Pedido no encontrado"));

    const { folio, contacto, consultar } = await abrir(page);
    await folio.fill("LC-000123");
    await contacto.fill("  Ana@Correo.mx ");
    await consultar.click();

    await expect(page.getByRole("heading", { level: 1, name: /Pedido LC-000123/ })).toBeVisible();
    // El token sale de la barra de direcciones (no llega a PostHog/Sentry) y la pestaña lo recuerda al recargar.
    await expect(page).toHaveURL(`/pedido/${ORDER_ID}`);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: /Pedido LC-000123/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Inicia sesión para ver todos tus pedidos" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Iniciar sesión" }).last()).toHaveAttribute("href", "/login?next=%2Fcuenta%2Fpedidos");
    await expect(page.getByText("Crea tu cuenta para seguir tus pedidos")).toHaveCount(0);
    expect(enviados).toEqual([{ number: 123, email: "Ana@Correo.mx", captcha_token: "e2e-fake-token" }]);
  });

  test("el teléfono se manda con 10 dígitos y un pedido de invitado ofrece crear cuenta", async ({ page }) => {
    const enviados: unknown[] = [];
    await page.route("**/v1/orders/lookup", (r) => {
      enviados.push(r.request().postDataJSON());
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ order_id: ORDER_ID, order_token: TOKEN }) });
    });
    await page.route("**/v1/guest/orders/*", (r) =>
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(order(false)) }));

    const { folio, contacto, consultar } = await abrir(page);
    await folio.fill("123");
    await contacto.fill("+52 55 1234 5678");
    await consultar.click();

    await expect(page.getByRole("heading", { name: "Crea tu cuenta para seguir tus pedidos" })).toBeVisible();
    expect(enviados).toEqual([{ number: 123, phone: "5512345678", captcha_token: "e2e-fake-token" }]);
  });

  test("datos inválidos marcan el campo y no llaman a la API", async ({ page }) => {
    let llamadas = 0;
    await page.route("**/v1/orders/lookup", (r) => { llamadas++; return r.abort(); });
    const { folio, contacto, consultar } = await abrir(page);

    await consultar.click();
    await expect(folio).toBeFocused();
    await expect(folio).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Escribe un folio válido, por ejemplo LC-000123.")).toBeVisible();

    await folio.fill("AB-12");
    await contacto.fill("55123");
    await consultar.click();
    await expect(folio).toHaveAttribute("aria-invalid", "true");
    await expect(contacto).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Escribe un correo o un teléfono de 10 dígitos.")).toBeVisible();
    expect(llamadas).toBe(0);
  });

  test("no encontrado, demasiadas consultas y red caída muestran su aviso sin borrar lo escrito", async ({ page }) => {
    const respuestas: ((r: Route) => Promise<void>)[] = [
      (r) => problem(r, 404, "No encontramos un pedido con esos datos. Revisa el folio y el correo o teléfono de la compra."),
      (r) => problem(r, 429, "hiciste demasiadas consultas; intenta de nuevo en una hora"),
      (r) => r.abort("failed"),
    ];
    await page.route("**/v1/orders/lookup", (r) => respuestas.shift()!(r));
    const { main, folio, contacto, consultar } = await abrir(page);
    await folio.fill("LC-000999");
    await contacto.fill("nadie@correo.mx");
    const aviso = main.getByRole("alert");

    await consultar.click();
    await expect(aviso).toHaveText("No encontramos un pedido con esos datos. Revisa el folio y el correo o teléfono de la compra.");
    await expect(folio).toHaveValue("LC-000999");
    await expect(contacto).toHaveValue("nadie@correo.mx");
    await expect(consultar).toBeEnabled();

    await consultar.click();
    await expect(aviso).toHaveText("Hiciste demasiadas consultas. Intenta de nuevo en una hora.");

    await consultar.click();
    await expect(aviso).toHaveText("No pudimos consultar tu pedido. Intenta de nuevo.");
    await expect(consultar).toBeEnabled();
    await expect(page).toHaveURL(/\/pedido$/);
  });

  // Contra la API desplegada, sin simularla: comprueba que la ruta existe y que el navegador puede llamarla (CORS).
  // El token de Turnstile simulado no pasa la verificación real, así que se espera 403; si esta IP ya agotó sus
  // 5 consultas de la hora, 429. No se puede llegar al 404 genérico sin un token real.
  test("contra la API real la consulta llega y la rechaza el CAPTCHA", async ({ page }) => {
    // Pendiente de despliegue: POST /v1/orders/lookup llega con lentes-api feature/order-lookup. Cuando esté en
    // producción el test pasará, Playwright lo marcará como inesperado y habrá que quitar esta línea.
    test.fail(true, "POST /v1/orders/lookup todavía no está desplegado");
    const estados: number[] = [];
    const fallidas: string[] = [];
    page.on("response", (r) => { if (r.url().includes("/v1/orders/lookup") && r.request().method() === "POST") estados.push(r.status()); });
    page.on("requestfailed", (r) => { if (r.url().includes("/v1/orders/lookup")) fallidas.push(r.failure()?.errorText ?? ""); });
    const { main, folio, contacto, consultar } = await abrir(page);
    await folio.fill("LC-999999999");
    await contacto.fill("e2e-no-existe@ejemplo.mx");
    await consultar.click();
    await expect(main.getByRole("alert")).toHaveText(/Completa la verificación\.|Hiciste demasiadas consultas/);
    expect(fallidas, "POST /v1/orders/lookup bloqueado por el navegador").toEqual([]);
    expect([403, 429]).toContain(estados[0]);
  });
});
