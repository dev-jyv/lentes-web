// spec: C2 Listado /lentes en movil: filtros y primera pantalla
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });
test.use({ viewport: { width: 390, height: 844 } });

const VIEWPORT_ALTO = 844;
const ALTO_TACTIL_MIN = 40;

const listados = [
  { ruta: "/lentes", prefijo: "/lentes/" },
  { ruta: "/armazones", prefijo: "/armazones/" },
];

test.describe("Catalogo y marcas", () => {
  test("C2 Listado /lentes en movil: filtros y primera pantalla", async ({ page }) => {
    // 1. Precondicion: ANONIMO, 390px. Abrir /lentes y /armazones.
    for (const { ruta, prefijo } of listados) {
      await page.goto(ruta);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      const filtros = page.getByRole("complementary", { name: "Filtros" });
      const tarjetas = page.locator(`main a[href^='${prefijo}']`);
      await expect(tarjetas.first()).toBeVisible();

      // Los filtros no ocupan toda la primera pantalla y los productos se ven sin scroll largo
      // HAL-06: filtros apilados ocupan ~600px y la primera tarjeta queda fuera de la primera pantalla.
      const boxFiltros = await filtros.boundingBox();
      expect.soft(boxFiltros!.height, `${ruta}: los filtros ocupan demasiado de la primera pantalla`).toBeLessThan(VIEWPORT_ALTO / 2);
      const boxTarjeta = await tarjetas.first().boundingBox();
      expect.soft(boxTarjeta!.y, `${ruta}: la primera tarjeta empieza fuera del viewport inicial`).toBeLessThan(VIEWPORT_ALTO);

      // Enlaces de filtro con altura tactil suficiente
      // HAL-06: los enlaces de filtro miden 17px.
      const enlaces = filtros.getByRole("link");
      const total = await enlaces.count();
      expect(total).toBeGreaterThan(0);
      for (let i = 0; i < total; i++) {
        const enlace = enlaces.nth(i);
        const box = await enlace.boundingBox();
        const nombre = (await enlace.textContent())?.trim();
        expect.soft(box!.height, `${ruta}: enlace de filtro "${nombre}" mide ${box!.height}px`).toBeGreaterThanOrEqual(ALTO_TACTIL_MIN);
      }

      // Sin scroll horizontal
      const sinScrollX = await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth);
      expect.soft(sinScrollX, `${ruta}: hay scroll horizontal`).toBe(true);
    }
  });
});
