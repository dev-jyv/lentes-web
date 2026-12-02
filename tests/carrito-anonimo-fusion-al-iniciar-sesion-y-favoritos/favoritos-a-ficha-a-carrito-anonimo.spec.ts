// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión). Nunca se tocan favoritos ni carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

// NOTA: el plan dice "sin sesión el corazón lleva a login", pero eso contradice SPEC 09
// (requisitos 2 y 7): sin sesión el corazón guarda el favorito en localStorage (clave
// `favorites`) sin escribir a la API. La lista anónima es el popover del header; solo su
// botón "Ver mis favoritos" lleva a /login?next=/cuenta/favoritos (/cuenta/* exige sesión).
// Aquí se alinean las expectativas con SPEC 09.

test.describe("Carrito anonimo, fusion al iniciar sesion y favoritos", () => {
  test("Favoritos a ficha a carrito (anonimo)", async ({ page }) => {
    const slug = process.env.E2E_LENS_SLUG;
    test.skip(!slug, "Falta E2E_LENS_SLUG");

    // Sin escrituras a la API de favoritos.
    const escriturasFavoritos: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/me/favorites") && req.method() !== "GET") {
        escriturasFavoritos.push(`${req.method()} ${req.url()}`);
      }
    });

    // 1. Anónimo: abrir la ficha y marcar el corazón.
    await page.goto(`/lentes/${slug}`);
    const cookies = await page.context().cookies();
    expect(cookies.some((c) => c.name.startsWith("sb-")), "debe ser anónimo").toBe(false);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const corazon = page.getByRole("main").getByRole("button", { name: /^Guardar .* en favoritos$/ });
    await expect(corazon).toBeEnabled(); // habilitado al hidratar
    await expect(corazon).toHaveAttribute("aria-pressed", "false");
    await corazon.click();
    await expect(corazon).toHaveAttribute("aria-pressed", "true");

    // Sin login: seguimos en la ficha y el favorito vive en localStorage.
    await expect(page).toHaveURL(new RegExp(`/lentes/${slug}$`));
    const guardado = await page.evaluate(() => JSON.parse(localStorage.getItem("favorites") ?? "[]"));
    expect(guardado).toHaveLength(1);
    expect(guardado[0]).toMatchObject({ product_id: expect.any(String), added_at: expect.any(String) });

    // El contador del header sube a 1 y persiste al recargar.
    const banner = page.getByRole("banner");
    await expect(banner.getByRole("button", { name: "Favoritos, 1 producto" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("banner").getByRole("button", { name: "Favoritos, 1 producto" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("button", { name: /^Guardar .* en favoritos$/ })).toHaveAttribute("aria-pressed", "true");

    // 2. Abrir la lista anónima (popover del header) desde otra página.
    await page.goto("/");
    await page.getByRole("banner").getByRole("button", { name: "Favoritos, 1 producto" }).click();
    const popover = page.getByRole("dialog", { name: "Mis favoritos (1)" });
    await expect(popover).toBeVisible();
    const enlaceFicha = popover.locator("li").getByRole("link").first();
    await expect(enlaceFicha).toHaveAttribute("href", `/lentes/${slug}`);

    // "Ver mis favoritos" sin sesión lleva a login (SPEC 09 req. 7), sin crear nada en la cuenta.
    await expect(popover.getByRole("link", { name: "Ver mis favoritos" })).toHaveAttribute(
      "href",
      "/login?next=%2Fcuenta%2Ffavoritos",
    );

    // 3. Desde el favorito ir a la ficha.
    await enlaceFicha.click();
    await expect(page).toHaveURL(new RegExp(`/lentes/${slug}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // 4. Agregar al carrito (anónimo): esfera, misma graduación en ambos ojos y confirmación de receta.
    const main = page.getByRole("main");
    const od = main.getByRole("group", { name: "Ojo derecho (OD)" });
    const oi = main.getByRole("group", { name: "Ojo izquierdo (OI)" });
    test.skip((await main.getByRole("combobox").count()) !== 4, "E2E_LENS_SLUG no es una ficha simple (esfera + cajas por ojo)");
    const esferaOd = od.getByRole("combobox").first();
    test.skip(await esferaOd.isDisabled(), "El lente no tiene esferas disponibles");
    await esferaOd.click();
    await page.getByRole("option").first().click();
    await main.getByRole("button", { name: "Misma graduación en ambos ojos" }).click();
    await expect(oi.getByRole("combobox").first()).not.toContainText("Requerido");
    await main.getByRole("checkbox").check();
    await main.getByRole("button", { name: "Agregar al carrito" }).click();
    await expect(page.getByRole("dialog", { name: "Tu carrito" })).toBeVisible({ timeout: 15_000 });

    // El favorito sigue en localStorage y nunca hubo escrituras a /me/favorites.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("favorites") ?? "[]"))).toHaveLength(1);
    expect(escriturasFavoritos, "sin escrituras a la API de favoritos").toEqual([]);
  });
});
