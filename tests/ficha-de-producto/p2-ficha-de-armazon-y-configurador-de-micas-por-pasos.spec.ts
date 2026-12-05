// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

// Anónimo: sin sesión, para no tocar el carrito de la cuenta real.
test.use({ storageState: { cookies: [], origins: [] } });

const MXN = /\$[\d,]+\.\d{2}/;

const viewports = [
  { nombre: "escritorio 1440x900", size: { width: 1440, height: 900 } },
  { nombre: "móvil 390x844", size: { width: 390, height: 844 } },
];

// Convierte "$3,299.00" o "+$2,000.00" a centavos.
const aCentavos = (texto: string) => {
  const m = texto.match(/\$([\d,]+)\.(\d{2})/);
  return m ? Number(m[1].replace(/,/g, "")) * 100 + Number(m[2]) : NaN;
};

// Toma el slug del primer armazón del listado en vez de fijarlo.
async function rutaPrimerArmazon(page: Page) {
  await page.goto("/armazones");
  const enlace = page.locator('main a[href^="/armazones/"]').first();
  await expect(enlace).toBeVisible();
  const href = await enlace.getAttribute("href");
  expect(href, "el listado debe tener al menos un armazón").toMatch(/^\/armazones\/[^/?#]+/);
  return href!;
}

for (const vp of viewports) {
  test.describe(`Ficha de producto - armazón - ${vp.nombre}`, () => {
    test.use({ viewport: vp.size });

    test(`P2 Ficha de armazon y configurador de micas por pasos (${vp.nombre})`, async ({ page }) => {
      // Nunca se debe agregar nada: se cuentan y se abortan los POST a /cart/items.
      const posts: string[] = [];
      await page.route(/\/cart\/items/, async (route) => {
        if (route.request().method() === "POST") {
          posts.push(route.request().url());
          return route.abort();
        }
        return route.continue();
      });

      // 1. Precondición: ANÓNIMO. Abrir la ficha de un armazón.
      const ruta = await rutaPrimerArmazon(page);
      await page.goto(ruta);
      const main = page.getByRole("main");
      const h1 = page.getByRole("heading", { level: 1 });
      await expect(h1).toBeVisible();
      const nombre = (await h1.innerText()).trim();

      // Galería con miniaturas
      const imagen = main.getByRole("img", { name: nombre, exact: true }).first();
      await expect.soft(imagen).toBeVisible();
      const miniaturas = main.getByRole("list").filter({ has: page.getByRole("button") }).first().getByRole("button");
      expect.soft(await miniaturas.count(), "la galería debe tener miniaturas").toBeGreaterThan(0);

      // Selector de color con nombre visible y objetivo táctil suficiente
      const colores = page.getByRole("group", { name: /^Color/ });
      await expect.soft(colores).toBeVisible();
      await expect.soft(colores.getByText(/:\s*\S+/)).toBeVisible();
      const etiquetas = colores.locator("label");
      const nColores = await etiquetas.count();
      expect.soft(nColores).toBeGreaterThan(0);
      for (let i = 0; i < nColores; i++) {
        const caja = await etiquetas.nth(i).boundingBox();
        // HAL-07: el radio es 1x1 oculto; se mide la etiqueta clicable visible.
        expect.soft(caja?.width ?? 0, `color ${i}: ancho táctil >= 40px`).toBeGreaterThanOrEqual(40);
        expect.soft(caja?.height ?? 0, `color ${i}: alto táctil >= 40px`).toBeGreaterThanOrEqual(40);
      }

      // Precio, disponibilidad, botón y nota de entrega
      const precio = main.locator("strong").filter({ hasText: MXN }).first();
      await expect.soft(precio).toBeVisible();
      await expect.soft(main.getByText(/Disponible|Agotado/).first()).toBeVisible();
      const abrir = main.getByRole("button", { name: "Elegir micas" });
      await expect.soft(abrir).toBeVisible();
      await expect.soft(main.getByText(/Entrega estimada:/)).toBeVisible();
      const precioArmazon = aCentavos(await precio.innerText());

      // 2. Abrir Elegir micas y recorrer los pasos hacia adelante y hacia atrás, sin confirmar.
      await abrir.click();
      const dialogo = page.getByRole("dialog");
      await expect(dialogo).toBeVisible();

      // Indicador de paso claro
      await expect.soft(dialogo.getByText(/^Paso 1 de \d+$/)).toBeVisible();
      await expect.soft(dialogo.getByRole("progressbar", { name: "Avance" })).toBeVisible();
      await expect.soft(dialogo.getByRole("heading", { level: 2, name: "Elige tu necesidad visual" })).toBeVisible();

      // Precios por opción en MXN
      const necesidades = dialogo.locator("label").filter({ has: page.getByRole("radio") });
      const nNecesidades = await necesidades.count();
      expect.soft(nNecesidades).toBeGreaterThan(1);
      for (let i = 0; i < nNecesidades; i++) {
        await expect.soft(necesidades.nth(i), `necesidad ${i} con precio MXN`).toContainText(MXN);
      }
      const subtotal = dialogo.getByText("Subtotal").locator("xpath=..").locator("strong");
      await expect.soft(subtotal).toHaveText(MXN);

      // Foco atrapado: Tab repetido nunca sale del diálogo
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Tab");
        // El foco pasa un instante por una guarda de foco al envolver; se espera a que vuelva al diálogo.
        await expect
          .poll(() => dialogo.evaluate((el) => el.contains(document.activeElement)), {
            message: `Tab ${i + 1}: el foco debe seguir dentro del diálogo`,
            timeout: 2000,
          })
          .toBe(true);
      }

      // Elegir una necesidad con tratamientos ("Desde ...") para avanzar sin llegar al botón final.
      await necesidades.filter({ hasText: /Desde/ }).first().click();
      await expect.soft(dialogo.getByText(/^(Incluido|\+\$)/).first()).toBeVisible();
      const continuar = dialogo.getByRole("button", { name: "Continuar" });
      await expect(continuar, "debe haber un paso siguiente (no es el último)").toBeVisible();
      await continuar.click();

      // Paso 2: tratamientos
      await expect(dialogo.getByRole("heading", { level: 2, name: "Elige tu tratamiento" })).toBeVisible();
      await expect.soft(dialogo.getByText(/^Paso 2 de \d+$/)).toBeVisible();
      const tratamientos = dialogo.locator("label").filter({ has: page.getByRole("radio") });
      const nTrat = await tratamientos.count();
      expect.soft(nTrat).toBeGreaterThan(0);
      for (let i = 0; i < nTrat; i++) {
        await expect.soft(tratamientos.nth(i), `tratamiento ${i} con precio`).toContainText(/Gratis|\+\$[\d,]+\.\d{2}/);
      }

      // Total actualizado: armazón + tratamiento con costo extra (si existe)
      const conCosto = tratamientos.filter({ hasText: /\+\$[\d,]+\.\d{2}/ }).first();
      if (await conCosto.count()) {
        const extra = aCentavos(await conCosto.innerText());
        await conCosto.click();
        await expect.soft(subtotal).toHaveText(MXN);
        expect.soft(aCentavos(await subtotal.innerText()), "subtotal = armazón + tratamiento").toBe(precioArmazon + extra);
      }

      // Se deja sin pulsar el botón final de agregar al carrito.
      await expect.soft(dialogo.getByRole("button", { name: "Agregar al carrito" })).toBeVisible();

      // Botón Atrás funcional
      await dialogo.getByRole("button", { name: "Paso anterior" }).click();
      await expect(dialogo.getByRole("heading", { level: 2, name: "Elige tu necesidad visual" })).toBeVisible();
      await expect.soft(dialogo.getByText(/^Paso 1 de \d+$/)).toBeVisible();

      // Cierra con Esc y el foco vuelve al botón que lo abrió
      await page.keyboard.press("Escape");
      await expect(dialogo).toBeHidden();
      await expect.soft(abrir, "el foco debe volver a Elegir micas").toBeFocused();

      // Cierra con el botón Cerrar y el foco vuelve
      await abrir.click();
      await expect(dialogo).toBeVisible();
      await dialogo.getByRole("button", { name: "Cerrar" }).click();
      await expect(dialogo).toBeHidden();
      await expect.soft(abrir, "el foco debe volver tras Cerrar").toBeFocused();

      // 3. Cambiar de color/miniatura y recargar: sin salto de layout fuerte.
      // El alt de la imagen principal cambia con la vista ("nombre - vista 2"), así que se localiza por estructura.
      const principal = main.locator("div.aspect-square > img").first();
      const cajaInicial = await principal.boundingBox();
      expect(cajaInicial).not.toBeNull();
      const src0 = await principal.getAttribute("src");

      if (nColores > 1) {
        await etiquetas.nth(1).click();
      }
      if ((await miniaturas.count()) > 1) {
        await miniaturas.nth(1).click();
      }
      await expect(principal).toBeVisible();
      if ((await miniaturas.count()) > 1) {
        await expect.soft(principal, "la imagen principal debe cambiar al elegir otra miniatura").not.toHaveAttribute("src", src0 ?? "");
      }
      // La imagen carga y no se deforma
      await expect
        .poll(() => principal.evaluate((el) => (el as HTMLImageElement).naturalWidth), { message: "la imagen debe cargar" })
        .toBeGreaterThan(0);
      const forma = await principal.evaluate((el) => {
        const i = el as HTMLImageElement;
        const r = i.getBoundingClientRect();
        return { fit: getComputedStyle(i).objectFit, ratioCaja: r.width / r.height, ratioNatural: i.naturalWidth / i.naturalHeight };
      });
      if (forma.fit === "fill") {
        expect.soft(Math.abs(forma.ratioCaja - forma.ratioNatural), "sin deformación").toBeLessThan(0.05);
      }
      const cajaTras = await principal.boundingBox();
      expect.soft(Math.abs((cajaTras?.width ?? 0) - cajaInicial!.width), "ancho estable tras cambio").toBeLessThanOrEqual(2);
      expect.soft(Math.abs((cajaTras?.height ?? 0) - cajaInicial!.height), "alto estable tras cambio").toBeLessThanOrEqual(2);

      await page.reload();
      await expect(h1).toBeVisible();
      await expect(principal).toBeVisible();
      const cajaRecarga = await principal.boundingBox();
      expect.soft(Math.abs((cajaRecarga?.width ?? 0) - cajaInicial!.width), "ancho estable tras recargar").toBeLessThanOrEqual(2);
      expect.soft(Math.abs((cajaRecarga?.height ?? 0) - cajaInicial!.height), "alto estable tras recargar").toBeLessThanOrEqual(2);

      // No se agregó nada al carrito
      expect(posts, "no debe haber POST a /cart/items").toHaveLength(0);
    });
  });
}
