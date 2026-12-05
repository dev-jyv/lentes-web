// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test, type Locator, type Page } from "@playwright/test";

// Precondición: ANÓNIMO, 390px.
test.use({ storageState: { cookies: [], origins: [] } });
test.use({ viewport: { width: 390, height: 844 } });

// Recorre la página con scroll para disparar la carga diferida de imágenes.
async function scrollCompleto(page: Page) {
  const alto = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < alto; y += 400) {
    await page.mouse.wheel(0, 400);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  }
}

// Un objetivo táctil cumple si mide al menos 40x40 o si el área de toque
// ampliada (elementos hijos/pseudo-elementos) responde al toque alrededor de su centro.
async function objetivoTactil(el: Locator) {
  await el.scrollIntoViewIfNeeded();
  const box = (await el.boundingBox())!;
  if (box.width >= 40 && box.height >= 40) return { ok: true, w: box.width, h: box.height };
  const ampliado = await el.evaluate((nodo) => {
    const r = nodo.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const golpea = (x: number, y: number) => {
      const t = document.elementFromPoint(x, y);
      return !!t && (t === nodo || nodo.contains(t));
    };
    return golpea(cx - 20 + 1, cy) && golpea(cx + 20 - 1, cy) && golpea(cx, cy - 20 + 1) && golpea(cx, cy + 20 - 1);
  });
  return { ok: ampliado, w: box.width, h: box.height };
}

test.describe("Home: imágenes, enlaces y objetivos táctiles en móvil", () => {
  // BUG: las imágenes de producto deben cargar (naturalWidth > 0) — products/acuvue-oasys-1-day/1.jpg, products/air-optix-plus-hydraglyde/1.jpg y products/air-optix-plus-hydraglyde-astigmatismo/1.jpg devuelven 404 en R2 (dato, no código)
  // Detectado por /test-healer el 2026-11-26; el resto de bugs se corrigió el 2026-11-27. Quitar test.skip cuando se suban las imágenes a R2.
  test.skip("H2 Home: imagenes, enlaces y objetivos tactiles en movil", async ({ page }) => {
    // 1. Precondición: ANÓNIMO, 390px. Abrir /, hacer scroll completo.
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await scrollCompleto(page);

    // Ninguna imagen rota (HAL-02: hoy hay 1 imagen rota en el home; no se debilita).
    const imagenes = page.locator("img");
    const total = await imagenes.count();
    expect(total).toBeGreaterThan(0);
    const rotas: string[] = [];
    for (let i = 0; i < total; i++) {
      const img = imagenes.nth(i);
      await img.scrollIntoViewIfNeeded();
      const cargada = await img
        .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)
        .catch(() => false);
      if (!cargada) rotas.push((await img.getAttribute("src")) ?? "(sin src)");
    }
    expect.soft(rotas, `Imágenes rotas: ${rotas.join(", ")}`).toEqual([]);

    // Todos los enlaces internos únicos llevan a rutas existentes (200).
    const hrefs = await page.locator("a[href]").evaluateAll((as) =>
      [...new Set(as.map((a) => a.getAttribute("href") ?? ""))],
    );
    const internos = hrefs.filter((h) => h.startsWith("/") && !h.startsWith("//"));
    expect(internos.length).toBeGreaterThan(0);
    const fallidos: string[] = [];
    for (const href of internos) {
      const res = await page.request.get(href);
      if (res.status() !== 200) fallidos.push(`${href} -> ${res.status()}`);
    }
    expect.soft(fallidos, `Enlaces no 200: ${fallidos.join(", ")}`).toEqual([]);

    // 2. Medir puntos del carrusel, enlaces Ver todo/Ver todas y enlaces del footer.
    await page.evaluate(() => window.scrollTo(0, 0));
    const objetivos: [string, Locator][] = [];
    const puntos = page.getByRole("button", { name: /^Ir a la diapositiva/ });
    for (let i = 0; i < (await puntos.count()); i++) {
      objetivos.push([`punto ${i + 1}`, puntos.nth(i)]);
    }
    const ver = page.getByRole("link", { name: /^Ver tod(o|as)$/ });
    for (let i = 0; i < (await ver.count()); i++) {
      objetivos.push([`ver todo/todas ${i + 1}`, ver.nth(i)]);
    }
    const pie = page.getByRole("contentinfo").getByRole("link");
    for (let i = 0; i < (await pie.count()); i++) {
      objetivos.push([`footer ${(await pie.nth(i).innerText()).trim()}`, pie.nth(i)]);
    }
    expect(objetivos.length).toBeGreaterThan(0);

    // HAL-07: puntos 24x24, "Ver todo" 55x20 y footer ~20px de alto; no se debilita.
    for (const [nombre, el] of objetivos) {
      const r = await objetivoTactil(el);
      expect.soft(r.ok, `${nombre}: ${r.w}x${r.h} (mínimo 40x40 o área ampliada)`).toBe(true);
    }
  });
});
