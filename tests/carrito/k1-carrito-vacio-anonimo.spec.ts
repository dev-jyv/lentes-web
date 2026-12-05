// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Locator, type Page } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión ni cookie cart_token).
test.use({ storageState: { cookies: [], origins: [] } });

// Registra errores de consola y pageerror. Se ignora solo ruido conocido:
// Turnstile (challenges.cloudflare.com) y dev tools / HMR de Next (_next, webpack-hmr, React DevTools).
function vigilarConsola(page: Page) {
  const errores: string[] = [];
  const ruido = /turnstile|challenges\.cloudflare\.com|cloudflare|react devtools|webpack-hmr|\[HMR\]|Next\.js \(|nextjs-portal/i;
  page.on("console", (msg) => {
    if (msg.type() === "error" && !ruido.test(msg.text())) errores.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (err) => {
    if (!ruido.test(err.message)) errores.push(`pageerror: ${err.message}`);
  });
  return errores;
}

// "Alineados": misma fila (mismo top) o, si se apilan, mismo left y mismo ancho.
async function verificarAlineados(a: Locator, b: Locator) {
  const ba = await a.boundingBox();
  const bb = await b.boundingBox();
  expect(ba, "caja del botón Ver armazones").not.toBeNull();
  expect(bb, "caja del botón Ver lentes de contacto").not.toBeNull();
  const mismaFila = Math.abs(ba!.y - bb!.y) <= 1;
  if (mismaFila) {
    expect.soft(Math.abs(ba!.y - bb!.y), "mismo top").toBeLessThanOrEqual(1);
    expect.soft(Math.abs(ba!.height - bb!.height), "misma altura").toBeLessThanOrEqual(1);
  } else {
    expect.soft(Math.abs(ba!.x - bb!.x), "apilados: mismo left").toBeLessThanOrEqual(1);
    expect.soft(Math.abs(ba!.width - bb!.width), "apilados: mismo ancho").toBeLessThanOrEqual(1);
  }
}

async function ejecutarK1(page: Page) {
  const errores = vigilarConsola(page);

  // 1a. Abrir /carrito.
  await page.goto("/carrito");
  await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
  const main = page.locator("main");
  await expect(main.getByText("Tu carrito está vacío.")).toBeVisible();
  // Los <a> se renderizan con role="button" (Button render={<Link/>}), por eso se buscan como botón.
  const armazones = main.getByRole("button", { name: "Ver armazones" });
  const lentes = main.getByRole("button", { name: "Ver lentes de contacto" });
  await expect(armazones).toBeVisible();
  await expect(lentes).toBeVisible();
  await expect(armazones).toHaveAttribute("href", "/armazones");
  await expect(lentes).toHaveAttribute("href", "/lentes");
  await verificarAlineados(armazones, lentes);

  // 1b. Abrir el icono de carrito del header (sin artículos: su nombre es "Carrito").
  await page.getByRole("button", { name: "Carrito", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Tu carrito" });
  await expect(panel).toBeVisible();
  await expect(panel.getByText("Tu carrito está vacío.")).toBeVisible();
  const armazonesPanel = panel.getByRole("button", { name: "Ver armazones" });
  const lentesPanel = panel.getByRole("button", { name: "Ver lentes de contacto" });
  await expect(armazonesPanel).toBeVisible();
  await expect(lentesPanel).toBeVisible();
  await verificarAlineados(armazonesPanel, lentesPanel);

  // Sin errores en consola.
  expect(errores, "errores de consola / pageerror").toEqual([]);
}

test.describe("Carrito", () => {
  test.describe("escritorio 1440x900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("K1 Carrito vacio (anonimo)", async ({ page }) => {
      await ejecutarK1(page);
    });
  });

  test.describe("movil 390x844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("K1 Carrito vacio (anonimo) en movil", async ({ page }) => {
      await ejecutarK1(page);
    });
  });
});
