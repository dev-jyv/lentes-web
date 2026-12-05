// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts

import { expect, request, test, type Page } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// Precondición: ANÓNIMO (sin sesión). Nunca se toca el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

// "$1,234.50" -> 123450 (centavos)
const aCentavos = (texto: string) => {
  const m = texto.match(/\$\s*([\d,]+(?:\.\d{2})?)/);
  if (!m) throw new Error(`No se pudo leer un monto MXN en: ${texto}`);
  return Math.round(parseFloat(m[1].replace(/,/g, "")) * 100);
};

const lineas = (page: Page) => page.locator("main ul.ph-no-capture > li");
const resumen = (page: Page) => page.locator("main aside");
const subtotal = (page: Page) => resumen(page).getByText("Subtotal", { exact: true }).locator("..").locator("strong");

// Agrega un segundo armazón al MISMO carrito anónimo (con X-Cart-Token). Devuelve true si lo logró.
async function agregarOtroArmazon(slug: string, token: string): Promise<boolean> {
  const api = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
  const req = await request.newContext({ extraHTTPHeaders: { "X-Cart-Token": token } });
  try {
    const p = (await (await req.get(`${api}/products/${slug}`)).json()) as {
      frame_variants: { id: string; in_stock: boolean }[];
      lens_packages: { id: string; vision_type: string }[];
    };
    const variant = p.frame_variants.find((v) => v.in_stock);
    const pkg = p.lens_packages.find((l) => l.vision_type === "frame_only");
    if (!variant || !pkg) return false;
    const res = await req.post(`${api}/cart/items`, {
      data: { variant_id: variant.id, eye: "both", quantity: 1, lens_package_id: pkg.id },
    });
    return res.ok();
  } catch {
    return false;
  } finally {
    await req.dispose();
  }
}

test.describe("Carrito: drawer y pagina /carrito", () => {
  test("Eliminar linea y quedar vacio", async ({ page, baseURL }) => {
    // 1. Anónimo, dos líneas: se precargan por API con el mismo cart_token.
    test.skip(!process.env.NEXT_PUBLIC_API_URL, "Falta NEXT_PUBLIC_API_URL");
    await page.goto("/armazones");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const hrefs = await page.locator('main a[href^="/armazones/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    const slugs = [...new Set(hrefs.map((h) => h.match(/^\/armazones\/([^/?#]+)$/)?.[1]).filter((s): s is string => !!s))];

    let token = "";
    let usado = "";
    for (const slug of slugs.slice(0, 8)) {
      try {
        token = await addFrameAnonymous(slug);
        usado = slug;
        break;
      } catch {
        // armazón sin existencias o sin "Solo armazón": se prueba el siguiente
      }
    }
    test.skip(!token, "Ningún armazón de producción se pudo agregar al carrito anónimo");

    let segundo = false;
    for (const slug of slugs.slice(0, 8).filter((s) => s !== usado)) {
      if (await agregarOtroArmazon(slug, token)) {
        segundo = true;
        break;
      }
    }
    test.skip(!segundo, "No hay un segundo armazón disponible para tener dos líneas");
    await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL! }]);

    await page.goto("/carrito");
    await expect(page.getByRole("heading", { level: 1, name: "Tu carrito" })).toBeVisible();
    await expect(lineas(page)).toHaveCount(2);

    const quitar = (n: number) => lineas(page).nth(n).getByRole("button", { name: /^Quitar .* del carrito$/ });

    // Eliminar la primera: desaparece y los totales se actualizan.
    const totalPrimera = aCentavos(await lineas(page).first().locator("span.font-semibold").last().innerText());
    const subAntes = aCentavos(await subtotal(page).innerText());
    await quitar(0).click();
    await expect(lineas(page)).toHaveCount(1, { timeout: 15_000 });
    await expect.poll(async () => aCentavos(await subtotal(page).innerText())).toBe(subAntes - totalPrimera);
    const totalRestante = aCentavos(await lineas(page).first().locator("span.font-semibold").last().innerText());
    expect(aCentavos(await subtotal(page).innerText())).toBe(totalRestante);

    // Eliminar la última: aparece el estado vacío.
    await quitar(0).click();
    await expect(lineas(page)).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText("Tu carrito está vacío.")).toBeVisible();

    // Recargar mantiene el estado vacío.
    await page.reload();
    await expect(page.getByText("Tu carrito está vacío.")).toBeVisible();
    await expect(lineas(page)).toHaveCount(0);
  });
});
