// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

// "$1,234.50" -> 123450 (centavos)
const aCentavos = (texto: string) => {
  const m = texto.match(/\$\s*([\d,]+(?:\.\d{2})?)/);
  if (!m) throw new Error(`No se pudo leer un monto MXN en: ${texto}`);
  return Math.round(parseFloat(m[1].replace(/,/g, "")) * 100);
};

test.describe("Compra de lentes de contacto con receta", () => {
  test("Receta por ojo con cajas distintas", async ({ page }) => {
    const slug = process.env.E2E_LENS_SLUG;
    test.skip(!slug, "Falta E2E_LENS_SLUG");

    // 1. Anonimo. En la ficha del lente elegir valores distintos para ojo derecho e izquierdo y cajas distintas (2 y 3). Agregar.
    await page.goto("/");
    expect((await page.context().cookies()).some((c) => c.name.startsWith("sb-")), "debe ser anónimo").toBe(false);

    await page.goto(`/lentes/${slug}`);
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const od = main.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = main.getByRole("group", { name: "Ojo izquierdo (OI)" });
    test.skip((await main.getByRole("combobox").count()) !== 4, "Ficha con cilindro/eje/adición: no cubierta por este test");

    // Esfera distinta por ojo: primera y segunda opción disponibles.
    const esferaOd = od.getByRole("combobox").first();
    test.skip(await esferaOd.isDisabled(), "Lente agotado");
    await esferaOd.click();
    const opciones = page.getByRole("option");
    // count() no espera: sin esto la prueba se omitía si la lista aún no se pintaba.
    await expect(opciones.first()).toBeVisible();
    test.skip((await opciones.count()) < 2, "El lente tiene una sola esfera");
    const esfOd = (await opciones.nth(0).innerText()).trim();
    await opciones.nth(0).click();

    await oi.getByRole("combobox").first().click();
    const esfOi = (await page.getByRole("option").nth(1).innerText()).trim();
    await page.getByRole("option").nth(1).click();
    expect(esfOd).not.toBe(esfOi);

    // Cajas: 2 para OD y 3 para OI (último combobox de cada ojo).
    await od.getByRole("combobox").last().click();
    await page.getByRole("option", { name: "2", exact: true }).click();
    await oi.getByRole("combobox").last().click();
    await page.getByRole("option", { name: "3", exact: true }).click();

    // Si la combinación no existe o no hay existencias, el botón queda deshabilitado.
    const agregar = main.getByRole("button", { name: "Agregar al carrito" });
    await expect(main.getByText("Consultando")).toHaveCount(0, { timeout: 15_000 });
    test.skip(await agregar.isDisabled(), "Combinación sin existencias suficientes para 2 y 3 cajas");

    await main.getByRole("checkbox").check();
    await agregar.click();
    await expect(page.getByRole("dialog", { name: "Tu carrito" })).toBeVisible({ timeout: 15_000 });

    // expect: El carrito crea una linea por ojo con su graduacion y sus cajas
    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    const lineas = page.locator("main ul.ph-no-capture > li");
    await expect(lineas).toHaveCount(2);
    const lineaOd = lineas.filter({ hasText: "Ojo derecho" });
    const lineaOi = lineas.filter({ hasText: "Ojo izquierdo" });
    await expect(lineaOd).toHaveCount(1);
    await expect(lineaOi).toHaveCount(1);
    await expect(lineaOd.getByText(/Cantidad:\s*2/)).toBeVisible();
    await expect(lineaOi.getByText(/Cantidad:\s*3/)).toBeVisible();
    await expect(lineaOd.locator(".optic")).toContainText(/Esf [+-]?\d/);
    await expect(lineaOi.locator(".optic")).toContainText(/Esf [+-]?\d/);
    // Graduaciones distintas por ojo.
    const opticOd = (await lineaOd.locator(".optic").innerText()).match(/Esf\s*([+-]?[\d.]+)/)?.[1];
    const opticOi = (await lineaOi.locator(".optic").innerText()).match(/Esf\s*([+-]?[\d.]+)/)?.[1];
    expect(opticOd).toBeDefined();
    expect(opticOi).toBeDefined();
    expect(Number(opticOd)).not.toBe(Number(opticOi));

    // expect: El total es la suma de ambas lineas
    const totales = await lineas.locator("span.font-semibold").allInnerTexts();
    const suma = totales.reduce((s, t) => s + aCentavos(t), 0);
    const subtotal = page.locator("main aside").getByText("Subtotal", { exact: true }).locator("..").locator("strong");
    expect(aCentavos(await subtotal.innerText())).toBe(suma);

    // expect: El conteo del header coincide (item_count = total de cajas = 2 + 3)
    await expect(page.getByRole("banner").getByRole("button", { name: "Carrito, 5 artículos" })).toBeVisible();
  });
});
