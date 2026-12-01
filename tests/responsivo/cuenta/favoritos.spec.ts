// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Escenario SESION (storageState por defecto): estrictamente de solo lectura.
// Solo se navega con goto; nunca se pulsa el corazon ni "Quitar".

// V1 320, V5 768, 1023 y 1024 (quiebre lg)
const ANCHOS = [320, 768, 1023, 1024];

// Columnas esperadas: 2 en movil, 3 desde 768 (md), 4 desde 1024 (lg)
const columnasEsperadas = (ancho: number) => (ancho >= 1024 ? 4 : ancho >= 768 ? 3 : 2);

test.describe("Cuenta (SESION, solo lectura)", () => {
  for (const ancho of ANCHOS) {
    test(`U4 Favoritos (rejilla 2/3/4 columnas) a ${ancho}px`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 844 });

      // Red de seguridad: se cuentan escrituras hacia la API (excluye /auth/v1/, telemetria)
      const escrituras: string[] = [];
      page.on("request", (req) => {
        if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method())) return;
        const url = req.url();
        if (/posthog|sentry/i.test(url) || url.includes("/auth/v1/")) return;
        if (url.includes("/v1/")) escrituras.push(`${req.method()} ${new URL(url).pathname}`);
      });

      // 1. Precondicion: SESION. Abrir /cuenta/favoritos sin agregar ni quitar nada
      await page.goto("/cuenta/favoritos");
      const main = page.getByRole("main");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

      const vacio = main.getByText("Aún no tienes favoritos");
      const rejilla = main.locator("ul.grid");
      const cargaFallida = main.getByRole("alert");
      // Espera a que termine la carga: rejilla, estado vacio o error
      await expect(vacio.or(rejilla.first()).or(cargaFallida)).toBeVisible({ timeout: 20_000 });
      await expect(cargaFallida).toHaveCount(0);

      if (await rejilla.count()) {
        // Rejilla con N columnas segun el ancho
        const columnas = await rejilla
          .first()
          .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length);
        expect(columnas).toBe(columnasEsperadas(ancho));

        // Ninguna tarjeta se sale del viewport
        for (const li of await rejilla.first().locator("> li").all()) {
          const b = (await li.boundingBox())!;
          expect(b.x).toBeGreaterThanOrEqual(-1);
          expect(b.x + b.width).toBeLessThanOrEqual(ancho + 1);
        }
      } else {
        // Estado vacio: llamada a la accion centrada y de al menos 44 px
        const cta = main.getByRole("link", { name: "Ver armazones" });
        await expect(cta).toBeVisible();
        const b = (await cta.boundingBox())!;
        expect(b.height).toBeGreaterThanOrEqual(44);
        const centroCta = b.x + b.width / 2;
        const area = (await main.boundingBox())!;
        expect(Math.abs(centroCta - (area.x + area.width / 2)), "CTA centrado en el area de contenido").toBeLessThanOrEqual(24);
      }

      // Sin desborde horizontal
      const medidas = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      }));
      expect(medidas.scroll).toBeLessThanOrEqual(medidas.inner);

      // Ninguna escritura hacia la API
      expect(escrituras).toEqual([]);
    });
  }
});
