// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

const MAX_QUANTITY = 12;

// "$1,234.50" -> 123450 (centavos)
const aCentavos = (texto: string) => {
  const m = texto.match(/\$\s*([\d,]+(?:\.\d{2})?)/);
  if (!m) throw new Error(`No se pudo leer un monto MXN en: ${texto}`);
  return Math.round(parseFloat(m[1].replace(/,/g, "")) * 100);
};

const lineas = (page: Page) => page.locator("main ul.ph-no-capture > li");
const resumen = (page: Page) => page.locator("main aside");
const subtotal = (page: Page) => resumen(page).getByText("Subtotal", { exact: true }).locator("..").locator("strong");

test.describe("Carrito: drawer y pagina /carrito", () => {
  test("Cantidad mas/menos y limites", async ({ page, baseURL }) => {
    // Anónimo: una línea (armazón) precargada por API con su cart_token.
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

    // Se retrasan las escrituras sobre las líneas para poder observar el estado "en curso".
    await page.route("**/cart/items/**", async (route) => {
      if (route.request().method() !== "GET") await new Promise((r) => setTimeout(r, 600));
      await route.continue();
    });

    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    await expect(lineas(page)).toHaveCount(1);
    const linea = lineas(page).first();
    const mas = linea.getByRole("button", { name: "Más" });
    const menos = linea.getByRole("button", { name: "Menos" });
    const totalLinea = linea.locator("span.font-semibold").last();
    const cantidad = async () => parseInt(((await linea.locator("span.grid.w-8").innerText()).match(/\d+/) ?? ["0"])[0], 10);

    const unitario = aCentavos(await totalLinea.innerText());
    expect(await cantidad()).toBe(1);

    // Disminuir en 1 no baja de 1
    await expect(menos).toBeDisabled();

    // 1. Pulsar repetidamente aumentar hasta el tope
    let actual = 1;
    for (let i = 0; i < MAX_QUANTITY && (await mas.isEnabled()); i++) {
      await mas.click();
      // Mientras la petición está en curso, los botones están deshabilitados
      await expect(mas).toBeDisabled();
      await expect(menos).toBeDisabled();
      actual++;
      await expect(linea.locator("span.grid.w-8")).toContainText(String(actual), { timeout: 15_000 });
      await expect(mas.or(menos).first()).toBeEnabled({ timeout: 15_000 });
      // Subtotal y total se recalculan: cantidad x precio unitario
      await expect.poll(async () => aCentavos(await totalLinea.innerText())).toBe(unitario * actual);
      await expect.poll(async () => aCentavos(await subtotal(page).innerText())).toBe(unitario * actual);
    }
    // Aumentar se deshabilita al llegar a min(12, existencias)
    await expect(mas).toBeDisabled();
    expect(actual).toBeGreaterThanOrEqual(1);
    expect(actual).toBeLessThanOrEqual(MAX_QUANTITY);
    expect(await cantidad()).toBe(actual);

    // Disminuir hasta 1
    while (actual > 1) {
      await menos.click();
      await expect(menos).toBeDisabled();
      await expect(mas).toBeDisabled();
      actual--;
      await expect(linea.locator("span.grid.w-8")).toContainText(String(actual), { timeout: 15_000 });
      await expect.poll(async () => aCentavos(await totalLinea.innerText())).toBe(unitario * actual);
      await expect.poll(async () => aCentavos(await subtotal(page).innerText())).toBe(unitario * actual);
    }
    // En 1, disminuir queda deshabilitado
    await expect(menos).toBeDisabled();
    expect(await cantidad()).toBe(1);
  });
});
