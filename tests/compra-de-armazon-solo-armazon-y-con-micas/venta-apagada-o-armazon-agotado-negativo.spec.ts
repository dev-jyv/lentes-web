// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión).
test.use({ storageState: { cookies: [], origins: [] } });

// La ficha de armazón se renderiza en el servidor, así que page.route no puede simular GET /products/{slug}.
// Se busca, vía la API pública, un armazón real con la venta apagada (sin paquetes o sin tiempo de entrega)
// o con todos los colores agotados; si no existe, se omite el test.
type Detalle = {
  slug: string;
  lens_packages: { vision_type: string }[];
  frame_variants: { in_stock: boolean }[];
  frame_lead_time_days: number | null;
};

test.describe("Compra de armazon: solo armazon y con micas", () => {
  test("Venta apagada o armazon agotado (negativo)", async ({ page, request }) => {
    const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
    test.skip(!base, "Falta NEXT_PUBLIC_API_URL");

    let apagado: Detalle | undefined;
    let agotado: Detalle | undefined;
    let cursor = "";
    for (let i = 0; i < 3 && !apagado && !agotado; i++) {
      const lista = await request.get(`${base}/products?category=frame&limit=50${cursor ? `&cursor=${cursor}` : ""}`);
      if (!lista.ok()) break;
      const cuerpo = (await lista.json()) as { items: { slug: string }[]; next_cursor?: string };
      for (const it of cuerpo.items) {
        const res = await request.get(`${base}/products/${it.slug}`);
        if (!res.ok()) continue;
        const d = (await res.json()) as Detalle;
        if (d.frame_variants.length === 0) continue;
        if (d.frame_lead_time_days == null || d.lens_packages.length === 0) apagado ??= d;
        else if (d.frame_variants.every((v) => !v.in_stock)) agotado ??= d;
      }
      if (!cuerpo.next_cursor) break;
      cursor = cuerpo.next_cursor;
    }
    test.skip(
      !apagado && !agotado,
      "No hay un armazón real con venta apagada o agotado (la ficha es de servidor y no se puede simular con page.route)",
    );

    // 1. Anonimo. Armazón con lens_packages vacío o sin existencias.
    if (apagado) {
      await page.goto(`/armazones/${apagado.slug}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      // Se ve el aviso de no disponible y no hay forma de elegir micas ni agregar al carrito.
      await expect(page.getByText("Muy pronto podrás comprarlo en línea.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Elegir micas" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Agregar al carrito" })).toHaveCount(0);
    } else {
      await page.goto(`/armazones/${agotado!.slug}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      // Elegir micas queda deshabilitado y se informa que está agotado.
      await expect(page.getByRole("button", { name: "Elegir micas" })).toBeDisabled();
      await expect(page.getByText("Agotado").first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Agregar al carrito" })).toHaveCount(0);
    }
  });
});
