// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión).
test.use({ storageState: { cookies: [], origins: [] } });

// La ficha de armazón se renderiza en el servidor (getProduct en app/(tienda)/armazones/[slug]/page.tsx),
// así que page.route no puede simular GET /products/{slug}. En su lugar se busca, vía la API pública,
// un armazón real con progressive_eligible=false y un paquete progressive activo; si no existe, se omite.
type Paquete = { name: string; vision_type: string };
type Detalle = {
  slug: string;
  frame?: { progressive_eligible: boolean | null } | null;
  lens_packages: Paquete[];
  frame_variants: { in_stock: boolean }[];
  frame_lead_time_days: number | null;
};

test.describe("Compra de armazon: solo armazon y con micas", () => {
  test("Armazon no apto para progresivas oculta esa opcion", async ({ page, request }) => {
    const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
    test.skip(!base, "Falta NEXT_PUBLIC_API_URL");

    // Buscar un armazón real no apto para progresivos (hasta 3 páginas del catálogo).
    let candidato: Detalle | undefined;
    let cursor = "";
    for (let i = 0; i < 3 && !candidato; i++) {
      const lista = await request.get(`${base}/products?category=frame&limit=50${cursor ? `&cursor=${cursor}` : ""}`);
      if (!lista.ok()) break;
      const cuerpo = (await lista.json()) as { items: { slug: string }[]; next_cursor?: string };
      for (const it of cuerpo.items) {
        const res = await request.get(`${base}/products/${it.slug}`);
        if (!res.ok()) continue;
        const d = (await res.json()) as Detalle;
        if (
          d.frame?.progressive_eligible === false &&
          d.frame_lead_time_days != null &&
          d.frame_variants.some((v) => v.in_stock) &&
          d.lens_packages.some((p) => p.vision_type === "progressive") &&
          d.lens_packages.some((p) => p.vision_type !== "progressive")
        ) {
          candidato = d;
          break;
        }
      }
      if (!cuerpo.next_cursor) break;
      cursor = cuerpo.next_cursor;
    }
    test.skip(!candidato, "No hay un armazón real con progressive_eligible=false y paquete progresivo activo (la ficha es de servidor y no se puede simular)");

    // 1. Anonimo. Armazón no apto con paquete progressive activo.
    await page.goto(`/armazones/${candidato!.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const abrir = page.getByRole("button", { name: "Elegir micas" });
    await expect(abrir).toBeVisible();
    test.skip(await abrir.isDisabled(), "El color por defecto está agotado");
    await abrir.click();

    const panel = page.getByRole("dialog");
    await expect(panel.getByRole("heading", { name: "Elige tu necesidad visual" })).toBeVisible();

    // La tarjeta de Visión progresiva no se muestra.
    const progresivos = candidato!.lens_packages.filter((p) => p.vision_type === "progressive");
    for (const p of progresivos) {
      await expect(panel.locator("label").filter({ hasText: p.name })).toHaveCount(0);
    }

    // Las demás necesidades siguen disponibles.
    const otros = candidato!.lens_packages.filter((p) => p.vision_type !== "progressive");
    await expect(panel.locator("label").filter({ hasText: otros[0].name }).first()).toBeVisible();
  });
});
