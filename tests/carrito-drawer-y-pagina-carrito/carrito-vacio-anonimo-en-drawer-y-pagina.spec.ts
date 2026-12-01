// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (R2), sin cookie cart_token ni sesión.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Carrito: drawer y pagina /carrito", () => {
  test("Carrito vacio anonimo en drawer y pagina", async ({ page }) => {
    // 1. Precondición: anónimo (R2), sin items. Abrir /carrito y luego abrir el drawer desde el icono de carrito del header.
    await page.goto("/carrito");
    const cookies = await page.context().cookies();
    expect(cookies.some((c) => c.name.startsWith("sb-"))).toBe(false);

    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    await expect(main.getByText("Tu carrito está vacío.")).toBeVisible();
    // Los CTA son <a> con role="button" (Button render=Link, nativeButton=false)
    await expect(main.getByRole("button", { name: "Ver armazones" })).toHaveAttribute("href", "/armazones");
    await expect(main.getByRole("button", { name: "Ver lentes de contacto" })).toHaveAttribute("href", "/lentes");
    await expect(main.getByRole("link", { name: "Continuar al pago" })).toHaveCount(0);
    await expect(main.getByRole("button", { name: "Continuar al pago" })).toHaveCount(0);
    await expect(main.getByText("Subtotal", { exact: true })).toHaveCount(0);

    // Contador del header: sin número (el botón se llama "Carrito" y no "Carrito, N")
    const botonCarrito = page.getByRole("banner").getByRole("button", { name: "Carrito", exact: true });
    await expect(botonCarrito).toBeVisible();
    await expect(botonCarrito.locator("span.optic")).toHaveCount(0);

    // Drawer desde el icono del header
    await botonCarrito.click();
    const drawer = page.getByRole("dialog", { name: "Tu carrito" });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText("Tu carrito está vacío.")).toBeVisible();
    await expect(drawer.getByRole("button", { name: "Ver armazones" })).toHaveAttribute("href", "/armazones");
    await expect(drawer.getByRole("button", { name: "Ver lentes de contacto" })).toHaveAttribute("href", "/lentes");
    await expect(drawer.getByRole("link", { name: "Continuar al pago" })).toHaveCount(0);
    await expect(drawer.getByRole("button", { name: "Continuar al pago" })).toHaveCount(0);
    await expect(drawer.getByText("Subtotal", { exact: true })).toHaveCount(0);
  });
});
