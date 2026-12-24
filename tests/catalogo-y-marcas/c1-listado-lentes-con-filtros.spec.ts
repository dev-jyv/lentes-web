// spec: C1 Listado /lentes con filtros
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });
test.use({ viewport: { width: 1440, height: 900 } });

const filtros = (page: Page) => page.getByRole("complementary", { name: "Filtros" });
const tarjetas = (page: Page) => page.locator("main a[href^='/lentes/']");

async function combinacionVacia(page: Page) {
  const base = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080/v1").replace(/\/$/, "");
  for (const brand of ["acuvue", "coopervision", "air-optix"]) {
    for (const type of ["multifocal", "toric", "spherical"]) {
      for (const replacement of ["monthly", "daily", "biweekly"]) {
        const query = `brand=${brand}&lens_type=${type}&replacement=${replacement}`;
        const res = await page.request.get(`${base}/products?category=contact_lens&${query}`);
        if (res.ok() && (await res.json()).items.length === 0) return query;
      }
    }
  }
  return null;
}

test.describe("Catalogo y marcas", () => {
  test("C1 Listado /lentes con filtros", async ({ page }) => {
    // 1. Precondicion: ANONIMO, escritorio. Abrir /lentes.
    await page.goto("/lentes");
    await expect(page.getByRole("heading", { level: 1, name: "Lentes de contacto" })).toBeVisible();

    // Barra lateral a la izquierda, contador y tarjetas
    const barra = filtros(page);
    await expect(barra).toBeVisible();
    const boxBarra = await barra.boundingBox();
    const boxPrimera = await tarjetas(page).first().boundingBox();
    expect(boxBarra!.x).toBeLessThan(boxPrimera!.x);
    await expect(page.getByText(/^\d+ productos?$/)).toBeVisible();

    const n = await tarjetas(page).count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const t = tarjetas(page).nth(i);
      await expect(t.locator("img")).toBeVisible();
      await expect(t.locator("p").first()).not.toBeEmpty(); // marca
      await expect(t.getByRole("heading", { level: 3 })).toBeVisible(); // nombre
      await expect(t).toContainText(/Diario|Mensual|Quincenal|Anual|Semanal/); // etiqueta de reemplazo
      await expect(t).toContainText(/Desde\s*\$[\d,]+\.\d{2}/); // precio MXN con 2 decimales
    }

    // Filtro Marca
    await barra.getByRole("link", { name: "CooperVision", exact: true }).click();
    await expect(page).toHaveURL(/brand=coopervision/);
    await expect(barra.getByRole("link", { name: "CooperVision", exact: true })).toHaveClass(/font-semibold/);
    await expect(tarjetas(page).first()).toBeVisible();
    for (const t of await tarjetas(page).all()) await expect(t).toContainText("CooperVision");

    // Filtro Tipo (combinado con Marca)
    await barra.getByRole("link", { name: "Tórico (astigmatismo)" }).click();
    await expect(page).toHaveURL(/brand=coopervision/);
    await expect(page).toHaveURL(/lens_type=toric/);
    await expect(barra.getByRole("link", { name: "Tórico (astigmatismo)" })).toHaveClass(/font-semibold/);
    await expect(tarjetas(page).first()).toBeVisible();

    // Filtro Reemplazo (combinado)
    await barra.getByRole("link", { name: "Mensual", exact: true }).click();
    await expect(page).toHaveURL(/replacement=monthly/);
    await expect(barra.getByRole("link", { name: "Mensual", exact: true })).toHaveClass(/font-semibold/);
    await expect(tarjetas(page).first()).toBeVisible();
    for (const t of await tarjetas(page).all()) await expect(t).toContainText("Mensual");

    // Filtros sueltos: Tipo y Reemplazo por separado
    await page.goto("/lentes?replacement=daily");
    await expect(barra.getByRole("link", { name: "Diario", exact: true })).toHaveClass(/font-semibold/);
    await expect(tarjetas(page).first()).toContainText("Diario");

    // Combinacion sin resultados: estado vacio claro. Se busca en la API porque el catalogo cambia con los datos.
    const vacia = await combinacionVacia(page);
    expect(vacia, "alguna combinacion de filtros sin productos").toBeTruthy();
    await page.goto(`/lentes?${vacia}`);
    await expect(page.getByText("No encontramos lentes con esos filtros.")).toBeVisible();
    await expect(tarjetas(page)).toHaveCount(0);

    // 2. Revisar todas las tarjetas: ninguna imagen rota
    await page.goto("/lentes");
    const total = await tarjetas(page).count();
    for (let i = 0; i < total; i++) {
      const t = tarjetas(page).nth(i);
      const img = t.locator("img");
      await img.scrollIntoViewIfNeeded();
      const nombre = (await t.getByRole("heading", { level: 3 }).textContent()) ?? `tarjeta ${i}`;
      await expect
        .soft(
          img,
          `Imagen rota en "${nombre}"`,
        )
        .toHaveJSProperty("complete", true);
      const ancho = await img.evaluate((el: HTMLImageElement) => el.naturalWidth);
      expect.soft(ancho, `Imagen rota en "${nombre}" (naturalWidth 0)`).toBeGreaterThan(0);
    }
  });
});
