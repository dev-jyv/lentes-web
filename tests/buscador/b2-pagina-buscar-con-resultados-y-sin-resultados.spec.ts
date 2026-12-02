// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Buscador", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("B2 Pagina /buscar con resultados y sin resultados", async ({ page }) => {
    // Ningún diálogo (alert) debe dispararse en toda la prueba.
    const dialogos: string[] = [];
    page.on("dialog", async (dialog) => {
      dialogos.push(dialog.message());
      await dialog.dismiss();
    });

    // 1. Abrir /buscar sin parametro.
    await page.goto("/buscar");
    await expect(page.getByRole("heading", { level: 1, name: "Buscar", exact: true })).toBeVisible();
    await expect(page.getByText("Escribe entre 2 y 80 caracteres para buscar.")).toBeVisible();
    await expect(page.locator("main")).not.toBeEmpty();

    // 2. Abrir /buscar?q=zzzzxx.
    const sinResultados = "zzzzxx";
    await page.goto(`/buscar?q=${encodeURIComponent(sinResultados)}`);
    await expect(page.getByRole("heading", { level: 1, name: `Resultados para “${sinResultados}”` })).toBeVisible();
    const mensaje = page.getByText("No encontramos productos.");
    await expect(mensaje).toBeVisible();
    await expect(mensaje.getByRole("link", { name: "Armazones" })).toHaveAttribute("href", "/armazones");
    await expect(mensaje.getByRole("link", { name: "Lentes de contacto" })).toHaveAttribute("href", "/lentes");

    // Caracteres especiales: <script>, comillas y %; deben mostrarse literales y escapados.
    const especial = `<script>alert(1)</script> "x" 'y' 100%`;
    await page.goto(`/buscar?q=${encodeURIComponent(especial)}`);
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(`Resultados para “${especial}”`);
    await expect(page.getByText("No encontramos productos.")).toBeVisible();
    // No existe un <script> inyectado con ese contenido ni se disparó ningún diálogo.
    await expect(page.locator("main script")).toHaveCount(0);
    const inyectados = await page.evaluate(
      () => [...document.querySelectorAll("script")].filter((s) => (s.textContent ?? "").includes("<script>alert(1)</script>") && !s.textContent!.includes("self.__next_f")).length,
    );
    expect(inyectados, "scripts inyectados con alert(1)").toBe(0);
    expect(dialogos, "diálogos disparados").toEqual([]);

    // 3. Abrir /buscar?q=biofinity.
    await page.goto(`/buscar?q=${encodeURIComponent("biofinity")}`);
    await expect(page.getByRole("heading", { level: 1, name: "Resultados para “biofinity”" })).toBeVisible();
    const seccion = page.getByRole("region", { name: "Lentes de contacto" });
    await expect(seccion).toBeVisible();
    const tarjetas = seccion.locator('a[href^="/lentes/"]');
    expect(await tarjetas.count()).toBeGreaterThan(0);

    // Misma estructura de tarjeta que el catalogo: imagen, marca, nombre y precio 'Desde $X.XX'.
    const tarjeta = tarjetas.first();
    await expect(tarjeta.locator("img")).toBeVisible();
    await expect(tarjeta.locator("p").first()).not.toBeEmpty();
    await expect(tarjeta.getByRole("heading", { level: 3 })).toContainText(/Biofinity/);
    await expect(tarjeta).toContainText(/Desde\s*\$[\d,]+\.\d{2}/);

    // Contador "N productos" (o equivalente), como en el catalogo.
    // HAL-B2-1: /buscar no muestra contador de resultados (el catalogo si usa "N productos").
    await expect.soft(page.getByText(/\b\d+\s+productos?\b/), "contador de resultados").toBeVisible();

    expect(dialogos, "diálogos disparados").toEqual([]);
  });
});
