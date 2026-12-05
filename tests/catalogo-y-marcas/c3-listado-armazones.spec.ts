// spec: C3 Listado /armazones
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

const filtros = (page: Page) => page.getByRole("complementary", { name: "Filtros" });
const tarjetas = (page: Page) => page.locator("main a[href^='/armazones/']");

// Misma estructura de tarjeta que /lentes: imagen, marca, nombre y precio 'Desde $X.XX'
async function verificarTarjetas(page: Page) {
  const n = await tarjetas(page).count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    const t = tarjetas(page).nth(i);
    await expect.soft(t.locator("img"), `tarjeta ${i}: imagen`).toBeVisible();
    await expect.soft(t.locator("p").first(), `tarjeta ${i}: marca`).not.toBeEmpty();
    await expect.soft(t.getByRole("heading", { level: 3 }), `tarjeta ${i}: nombre`).toBeVisible();
    await expect.soft(t, `tarjeta ${i}: precio`).toContainText(/Desde\s*\$[\d,]+\.\d{2}/);
  }
}

async function escenario(page: Page) {
  // 1. Precondicion: ANONIMO. Abrir /armazones.
  await page.goto("/armazones");
  await expect(page.getByRole("heading", { level: 1, name: "Armazones" })).toBeVisible();

  // Barra "Filtros", contador y tarjetas consistentes con /lentes
  const barra = filtros(page);
  await expect(barra).toBeVisible();
  await expect(page.getByText(/^\d+ productos?$/)).toBeVisible();
  await expect(tarjetas(page).first()).toBeVisible();
  await verificarTarjetas(page);

  // Usar filtros: se elige el primer valor existente (distinto de "Todos")
  const opcion = barra.getByRole("link").filter({ hasNotText: /^Todos$/ }).first();
  const nombreOpcion = ((await opcion.textContent()) ?? "").trim();
  const href = await opcion.getAttribute("href");
  expect(href, "debe existir al menos un filtro con valores").toContain("?");
  await opcion.click();
  await expect(page).toHaveURL(new RegExp(href!.split("?")[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await expect(barra.getByRole("link", { name: nombreOpcion, exact: true })).toHaveClass(/font-semibold/);
  await expect(tarjetas(page).first()).toBeVisible();
  await expect(page.getByText(/^\d+ productos?$/)).toBeVisible();
  await verificarTarjetas(page);

  // Corazon de favoritos sin sesion: sigue SPEC 09 (no pide iniciar sesion); el favorito se guarda
  // en localStorage ('favorites') y no hay peticion de escritura a la API.
  const escrituras: string[] = [];
  page.on("request", (r) => {
    if (/\/me\/favorites/.test(r.url()) && r.method() !== "GET") escrituras.push(`${r.method()} ${r.url()}`);
  });
  const corazon = tarjetas(page).first().locator("xpath=..").getByRole("button", { name: /favoritos/i });
  await expect(corazon).toBeVisible();
  await expect(corazon).toHaveAttribute("aria-pressed", "false");
  await corazon.click();
  await expect(corazon).toHaveAttribute("aria-pressed", "true");
  await expect(async () => {
    const guardado = await page.evaluate(() => JSON.parse(localStorage.getItem("favorites") ?? "[]"));
    expect(guardado.length).toBeGreaterThan(0);
    expect(guardado[0]).toHaveProperty("product_id");
  }).toPass({ timeout: 5_000 });
  expect(new URL(page.url()).pathname).not.toMatch(/\/login/);
  expect(escrituras, "sin sesion no debe escribir favoritos en la API").toEqual([]);
}

test.describe("Catalogo y marcas", () => {
  test.describe("escritorio 1440x900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("C3 Listado /armazones", async ({ page }) => {
      await escenario(page);
    });
  });

  test.describe("movil 390x844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("C3 Listado /armazones", async ({ page }) => {
      await escenario(page);
    });
  });
});
