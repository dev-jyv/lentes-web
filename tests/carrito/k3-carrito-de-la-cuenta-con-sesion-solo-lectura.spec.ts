// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Precondición: SESIÓN (storageState por defecto del proyecto). Solo lectura: nunca se muta el carrito real.

const lineas = (page: Page) => page.locator("main ul.ph-no-capture > li");

async function ejecutarK3(page: Page) {
  // Blindaje de solo lectura: cualquier escritura al carrito se aborta y se cuenta.
  let escrituras = 0;
  await page.route(/\/cart(\/|\?|$)/, async (route) => {
    if (["POST", "PATCH", "PUT", "DELETE"].includes(route.request().method())) {
      escrituras++;
      await route.abort();
      return;
    }
    await route.continue();
  });

  // 1. Precondición: SESIÓN. Abrir /carrito y solo observar.
  await page.goto("/carrito");
  await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();

  const hayLineas = await lineas(page)
    .first()
    .waitFor({ state: "visible", timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  test.skip(!hayLineas, "El carrito de la cuenta está vacío: no hay nada que observar (y no se agrega nada para no mutarlo)");

  // Estructura de línea igual a la del carrito anónimo (K2): imagen, marca, nombre, cantidad y precio MXN.
  const todas = await lineas(page).all();
  for (const li of todas) {
    await expect.soft(li.locator("img, svg").first(), "imagen o ícono neutro").toBeVisible();
    await expect.soft(li.locator("p.text-xs.text-muted-foreground").first(), "marca").not.toHaveText("");
    await expect.soft(li.locator("a.font-medium"), "nombre").toBeVisible();
    await expect.soft(li.getByText(/^Cantidad:/), "cantidad").toHaveCount(1);
    await expect.soft(li.locator("span.font-semibold").last(), "precio de línea").toHaveText(/^\$[\d,]+\.\d{2}$/);
  }

  // Resumen con subtotal en MXN y acción de pago.
  const resumen = page.locator("main aside");
  await expect.soft(resumen.getByText("Subtotal", { exact: true }).locator("..").locator("strong")).toHaveText(/^\$[\d,]+\.\d{2}$/);
  await expect
    .soft(resumen.getByRole("button", { name: "Continuar al pago" }).or(resumen.getByRole("link", { name: "Continuar al pago" })))
    .toBeVisible();

  // Sin scroll horizontal.
  const sinDesborde = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect.soft(sinDesborde, "sin scroll horizontal").toBe(true);

  // Solo lectura: ninguna escritura salió hacia /cart.
  expect(escrituras, "escrituras abortadas al carrito").toBe(0);

  // Líneas repetidas del mismo producto: el cliente debe poder distinguirlas a simple vista.
  // La API guarda una línea por variante y ojo, así que dos líneas del mismo lente pueden compartir
  // ojo con otra graduación (o dos personas, o un cambio de graduación). Lo que no puede repetirse
  // es el detalle visible: ojo y graduación, o color y micas en un armazón.
  const porProducto = new Map<string, number[]>();
  for (const [i, li] of todas.entries()) {
    const enlace = (await li.locator("a.font-medium").getAttribute("href")) ?? "";
    porProducto.set(enlace, [...(porProducto.get(enlace) ?? []), i]);
  }
  for (const [enlace, indices] of porProducto) {
    if (indices.length < 2) continue;
    const firmas: string[] = [];
    for (const i of indices) {
      const li = todas[i];
      // Armazones: color, micas y tratamiento van en el primer texto de detalle; no llevan rótulo de ojo.
      if (enlace.startsWith("/armazones/")) {
        firmas.push((await li.locator("p.text-sm").first().innerText()).trim());
        continue;
      }
      const rotulo = li.getByText(/^(Ojo (derecho|izquierdo)|Ambos ojos)$/);
      const graduacion = li.locator("p.optic");
      await expect(rotulo, `rótulo de ojo visible en línea repetida de ${enlace}`).toBeVisible();
      await expect(graduacion, `graduación visible en línea repetida de ${enlace}`).toBeVisible();
      firmas.push(`${(await rotulo.innerText()).trim()} | ${(await graduacion.innerText()).trim()}`);
    }
    // El mensaje no lleva la graduación: el reporte guarda los mensajes y es un dato de salud.
    expect.soft(new Set(firmas).size, `detalle distinto en las líneas de ${enlace}`).toBe(firmas.length);
  }
}

test.describe("Carrito", () => {
  test.describe("escritorio 1440x900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("K3 Carrito de la cuenta con sesion (solo lectura)", async ({ page }) => {
      await ejecutarK3(page);
    });
  });

  test.describe("movil 390x844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("K3 Carrito de la cuenta con sesion (solo lectura) en movil", async ({ page }) => {
      await ejecutarK3(page);
    });
  });
});
