// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Escenario anónimo: nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Compra de lentes de contacto con receta", () => {
  test("Mismo valor en ambos ojos", async ({ page }) => {
    const slug = process.env.E2E_LENS_SLUG;
    test.skip(!slug, "Falta E2E_LENS_SLUG");

    // 1. Anónimo. Activar la opción de usar el mismo valor en ambos ojos, elegir esfera y cajas, agregar.
    await page.goto(`/lentes/${slug}`);
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const od = main.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = main.getByRole("group", { name: "Ojo izquierdo (OI)" });
    const esferaOd = od.getByRole("combobox").first();
    const esferaOi = oi.getByRole("combobox").first();
    test.skip(await esferaOd.isDisabled(), "El lente no tiene existencias");

    // Esfera del ojo derecho (primera opción) y copia al izquierdo.
    await esferaOd.click();
    const opciones = page.getByRole("option");
    // count() no espera: sin esto la prueba se omitía si la lista aún no se pintaba.
    await expect(opciones.first()).toBeVisible();
    test.skip((await opciones.count()) < 2, "El lente tiene una sola esfera");
    await opciones.first().click();
    const primera = (await esferaOd.innerText()).trim();
    await main.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    // Expect: el ojo izquierdo copia al derecho.
    await expect(esferaOi).not.toContainText("Requerido");
    await expect(esferaOi).toContainText(primera);

    // Cambiar el primer ojo y volver a copiar actualiza el segundo antes de agregar.
    await esferaOd.click();
    await page.getByRole("option").nth(1).click();
    const segunda = (await esferaOd.innerText()).trim();
    expect(segunda).not.toBe(primera);
    await main.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    await expect(esferaOi).toContainText(segunda);

    // Cajas: la copia no las toca; se elige 2 en cada ojo (último combobox del grupo).
    for (const grupo of [od, oi]) {
      const cajas = grupo.getByRole("combobox").last();
      await cajas.click();
      await page.getByRole("option", { name: "2", exact: true }).click();
    }

    await main.getByRole("checkbox").check();
    await main.getByRole("button", { name: "Agregar al carrito" }).click();
    await expect(page.getByRole("dialog", { name: "Tu carrito" })).toBeVisible({ timeout: 15_000 });

    // Expect: el carrito lo muestra con un renglón por ojo (contrato: dos líneas right/left).
    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    const lineas = page.locator("main ul.ph-no-capture > li");
    await expect(lineas).toHaveCount(2);
    const lineaOd = lineas.filter({ hasText: "Ojo derecho" });
    const lineaOi = lineas.filter({ hasText: "Ojo izquierdo" });
    await expect(lineaOd).toHaveCount(1);
    await expect(lineaOi).toHaveCount(1);
    await expect(lineaOd.getByText(/Cantidad:\s*2/)).toBeVisible();
    await expect(lineaOi.getByText(/Cantidad:\s*2/)).toBeVisible();
    // Misma esfera en ambos renglones.
    const opticoOd = (await lineaOd.locator(".optic").first().innerText()).match(/Esf\s*[+-]?[\d.]+/)?.[0];
    const opticoOi = (await lineaOi.locator(".optic").first().innerText()).match(/Esf\s*[+-]?[\d.]+/)?.[0];
    expect(opticoOd).toBeTruthy();
    expect(opticoOi).toBe(opticoOd);
  });
});
