// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Escenario anónimo: nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Carrito: drawer y pagina /carrito", () => {
  test("Agregar lente de contacto abre el drawer y actualiza contador", async ({ page }) => {
    const slug = process.env.E2E_LENS_SLUG;
    test.skip(!slug, "Falta E2E_LENS_SLUG");

    // 1. Anonimo. Abrir /lentes/E2E_LENS_SLUG, elegir receta valida y pulsar Agregar al carrito.
    await page.goto(`/lentes/${slug}`);
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const cookies = await page.context().cookies();
    expect(cookies.some((c) => c.name.startsWith("sb-")), "debe ser anónimo").toBe(false);

    const od = main.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = main.getByRole("group", { name: "Ojo izquierdo (OI)" });
    test.skip((await main.getByRole("combobox").count()) !== 4, "La ficha no es simple (esfera + cajas por ojo)");

    const esferaOd = od.getByRole("combobox").first();
    await esferaOd.click();
    await page.getByRole("option").first().click();
    await main.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    await expect(oi.getByRole("combobox").first()).not.toContainText("Requerido");
    await main.getByRole("checkbox").check();

    const esAgregar = (r: { request(): { method(): string }; url(): string }) =>
      r.request().method() === "POST" && /\/cart\/items$/.test(new URL(r.url()).pathname);
    const respuestasAgregar: import("@playwright/test").Response[] = [];
    page.on("response", (r) => {
      if (esAgregar(r)) respuestasAgregar.push(r);
    });
    await main.getByRole("button", { name: "Agregar al carrito" }).click();

    // POST /cart/items responde 2xx
    await expect.poll(() => respuestasAgregar.length).toBeGreaterThan(0);
    for (const r of respuestasAgregar) {
      expect(r.status()).toBeGreaterThanOrEqual(200);
      expect(r.status()).toBeLessThan(300);
    }

    // Se abre el drawer con la linea (nombre, ojo, cajas, graduacion en .optic, precio)
    const drawer = page.getByRole("dialog", { name: "Tu carrito" });
    await expect(drawer).toBeVisible({ timeout: 15_000 });
    await expect(drawer.getByText(/Ojo (derecho|izquierdo)/).first()).toBeVisible();
    await expect(drawer.locator(".optic").first()).toContainText(/Esf/);
    await expect(drawer.getByText(/\$[\d,]+\.\d{2}/).first()).toBeVisible();
    await expect(drawer.getByRole("link").first()).toBeVisible();

    // El contador del header refleja el numero de lineas/piezas
    // Con "misma graduación" se envía un POST por ojo: la primera respuesta solo trae un ojo,
    // así que se compara con la última respuesta de /cart/items (carrito completo).
    const cuerpos = await Promise.all(respuestasAgregar.map((r) => r.json() as Promise<{ item_count?: number }>));
    const cuerpo = cuerpos[cuerpos.length - 1];
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    const boton = page.getByRole("banner").getByRole("button", { name: /^Carrito, \d+ artículos?$/ });
    await expect(boton).toBeVisible();
    const cuenta = Number((await boton.getAttribute("aria-label"))!.match(/\d+/)![0]);
    expect(cuenta).toBeGreaterThan(0);
    if (typeof cuerpo.item_count === "number") expect(cuenta).toBe(cuerpo.item_count);

    // Se guarda la cookie cart_token
    const tras = await page.context().cookies();
    expect(tras.find((c) => c.name === "cart_token")?.value).toBeTruthy();
  });
});
