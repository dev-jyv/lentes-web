// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

test.describe("Recompra desde un pedido", () => {
  test.describe("Recompra sin sesion redirige al login", () => {
    // Anónimo: se ignora el storageState del proyecto.
    test.use({ storageState: { cookies: [], origins: [] } });

    const idFalso = "00000000-0000-4000-8000-000000000000";

    test("Recompra sin sesion redirige al login", async ({ page }) => {
      // Ninguna petición a la API de pedidos debe salir (ni reorder ni detalle)
      const peticionesPedidos: string[] = [];
      page.on("request", (req) => {
        if (/\/orders(\/|\?|$)/.test(new URL(req.url()).pathname) && !req.url().includes("localhost:3000")) {
          peticionesPedidos.push(`${req.method()} ${req.url()}`);
        }
      });

      // 1. Anonimo. Abrir /recompra/<id>.
      await page.goto(`/recompra/${idFalso}`);

      // Redirige a /login?next=%2Frecompra%2F<id>
      await expect(page).toHaveURL(/\/login\?next=/);
      const url = new URL(page.url());
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("next")).toBe(`/recompra/${idFalso}`);
      expect(url.search).toContain(`next=${encodeURIComponent(`/recompra/${idFalso}`)}`);

      // No se pidió el pedido a la API
      expect(peticionesPedidos).toEqual([]);
    });

    test("Recompra sin sesion conserva un ID con caracteres a codificar", async ({ page }) => {
      const peticionesPedidos: string[] = [];
      page.on("request", (req) => {
        if (/\/orders(\/|\?|$)/.test(new URL(req.url()).pathname) && !req.url().includes("localhost:3000")) {
          peticionesPedidos.push(req.url());
        }
      });

      // 1. Anonimo. Abrir /recompra/<id> con espacio en el ID
      await page.goto("/recompra/E2E%20falso%20123");

      // Redirige a /login y next conserva la ruta completa
      await expect(page).toHaveURL(/\/login\?next=/);
      const url = new URL(page.url());
      expect(url.pathname).toBe("/login");
      const next = url.searchParams.get("next") ?? "";
      expect(next.startsWith("/recompra/E2E")).toBe(true);
      expect(next).toContain("123");
      expect(peticionesPedidos).toEqual([]);
    });
  });
});
