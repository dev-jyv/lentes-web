// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, test } from "@playwright/test";
import { request } from "@playwright/test";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

// "$1,234.50" -> 123450 (centavos)
const aCentavos = (texto: string) => {
  const m = texto.match(/\$\s*([\d,]+(?:\.\d{2})?)/);
  if (!m) throw new Error(`No se pudo leer un monto MXN en: ${texto}`);
  return Math.round(parseFloat(m[1].replace(/,/g, "")) * 100);
};

type Producto = {
  frame_variants: { id: string; in_stock: boolean; price_cents: number }[];
  lens_packages: { id: string; name: string; vision_type: string; price_cents: number; requires_prescription: boolean }[];
  lens_treatments: { id: string; name: string; price_cents: number; vision_types: string[] }[];
};

// Arma un carrito anónimo con armazón + necesidad con precio (> 0) + tratamiento. Devuelve null si no hay combinación.
async function armarCarritoConPaquete(slug: string) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
  if (!apiUrl) throw new Error("Define NEXT_PUBLIC_API_URL en .env.local");
  const req = await request.newContext();
  const res = await req.get(`${apiUrl}/products/${slug}`);
  if (!res.ok()) return null;
  const p = (await res.json()) as Producto;
  const variante = p.frame_variants?.find((v) => v.in_stock);
  if (!variante) return null;
  const paquetes = (p.lens_packages ?? []).filter((l) => l.price_cents > 0 && !l.requires_prescription);
  for (const paquete of paquetes) {
    const tratamiento = (p.lens_treatments ?? []).find((t) => t.vision_types.includes(paquete.vision_type));
    if (!tratamiento) continue;
    const alta = await req.post(`${apiUrl}/cart/items`, {
      data: { variant_id: variante.id, eye: "both", quantity: 1, lens_package_id: paquete.id, lens_treatment_id: tratamiento.id },
    });
    if (!alta.ok()) continue;
    const token = (await alta.json()).cart_token as string | undefined;
    if (token) return { token, paquete, tratamiento, variante };
  }
  return null;
}

test.describe("Carrito: drawer y pagina /carrito", () => {
  test("Desglose armazon + micas + tratamiento y total", async ({ page, baseURL }) => {
    const slug = process.env.E2E_FRAME_SLUG;
    test.skip(!slug, "Falta E2E_FRAME_SLUG");

    // 1. Anónimo. Agregar E2E_FRAME_SLUG con una necesidad que tenga precio (si existe) y tratamiento, abrir /carrito.
    const carrito = await armarCarritoConPaquete(slug!);
    test.skip(!carrito, "El armazón E2E_FRAME_SLUG no tiene paquetes con precio y tratamiento (sin receta) en producción");
    await page.context().addCookies([{ name: "cart_token", value: carrito!.token, url: baseURL! }]);

    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    const lineas = page.locator("main ul.ph-no-capture > li");
    await expect(lineas).toHaveCount(1);
    const linea = lineas.first();
    const totalLinea = linea.locator("span.font-semibold").last();

    // La línea muestra armazón, necesidad y tratamiento con su precio extra o Gratis
    await expect(linea.getByText(carrito!.paquete.name).first()).toBeVisible();
    await expect(linea.getByText(carrito!.tratamiento.name).first()).toBeVisible();
    // Micas sin costo propio se muestran como "micas incluidas" (sin monto).
    const desglose = linea.getByText(/^Armazón \$[\d,]+\.\d{2} \+ micas (\$[\d,]+\.\d{2}|incluidas) \+ .+ (\$[\d,]+\.\d{2}|Gratis)$/);
    await expect(desglose).toBeVisible();
    const texto = await desglose.innerText();
    const monto = (s?: string) => (s ? Math.round(parseFloat(s.replace(/,/g, "")) * 100) : 0);
    const partes = texto.match(/^Armazón \$([\d,]+\.\d{2}) \+ micas (?:\$([\d,]+\.\d{2})|incluidas) \+ .+? (?:\$([\d,]+\.\d{2})|Gratis)$/)!;
    // Micas incluidas o tratamiento gratis: ese monto es 0.
    const [armazon, micas, extra] = [monto(partes[1]), monto(partes[2]), monto(partes[3])];
    expect(micas, "precio de micas coincide con la API").toBe(carrito!.paquete.price_cents);
    expect(armazon, "precio del armazón coincide con la API").toBe(carrito!.variante.price_cents);
    expect(extra, "precio del tratamiento coincide con la API").toBe(carrito!.tratamiento.price_cents);

    // El precio unitario es la suma de las tres partes y el total es unitario x cantidad
    const unitario = aCentavos(await totalLinea.innerText());
    expect(unitario).toBe(armazon + micas + extra);

    const mas = linea.getByRole("button", { name: "Más" });
    await expect(mas).toBeEnabled();
    await mas.click();
    await expect(linea.locator("span.grid.w-8")).toContainText("2", { timeout: 15_000 });
    await expect.poll(async () => aCentavos(await totalLinea.innerText())).toBe(unitario * 2);

    // Subtotal del resumen coincide con el total de la línea
    const subtotal = page.locator("main aside").getByText("Subtotal", { exact: true }).locator("..").locator("strong");
    await expect.poll(async () => aCentavos(await subtotal.innerText())).toBe(unitario * 2);

    // Subtotal del resumen coincide con el checkout (el envío se confirma en el pago: aquí solo hay nota)
    await expect(page.locator("main aside").getByText("Envío e impuestos se confirman en el pago.")).toBeVisible();
    await page.goto("/checkout");
    await expect(page.getByText(/\$\s*[\d,]+\.\d{2}/).filter({ hasText: new RegExp(`^\\$${(unitario * 2 / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}$`) }).first()).toBeVisible();
  });
});
