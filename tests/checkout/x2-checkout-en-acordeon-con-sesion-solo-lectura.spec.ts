// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

// Solo lectura: toda mutación a la API se aborta y se cuenta; al final debe haber 0.
const MUTATIONS = /\/v1\/(checkout|addresses|prescriptions|cart|me)(\/|\?|$)/;
const STEPS = ["Dirección de envío", "Receta", "Pago"] as const;

const stepHeader = (page: Page, title: string) =>
  page.getByRole("button", { name: new RegExp(`^${title}`) }).and(page.locator("[aria-controls]"));
const payButton = (page: Page) => page.getByRole("button", { name: "Pagar con Mercado Pago" });

async function prepare(page: Page) {
  const state = { mutations: 0 };
  await page.route(MUTATIONS, (route) => {
    if (/^(POST|PATCH|PUT|DELETE)$/.test(route.request().method())) {
      state.mutations++;
      return route.abort();
    }
    return route.fallback();
  });
  // CLS acumulado desde el inicio de la carga.
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
        if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  return state;
}

async function openCheckout(page: Page) {
  await page.goto("/checkout");
  await expect(page.getByRole("heading", { level: 1, name: "Finalizar compra" })).toBeVisible();
  // Solo lectura: no se agrega nada al carrito de la sesión. Si otro test lo dejó vacío (checkout.spec lo vacía
  // en afterEach), no hay acordeón que revisar.
  const pasos = page.getByRole("list", { name: "Pasos" });
  const vacio = page.getByText("Tu carrito está vacío.");
  await expect(pasos.or(vacio).first()).toBeVisible();
  test.skip(await vacio.isVisible(), "El carrito de la sesión está vacío");
  await expect(pasos).toBeVisible();
  await expect(page.getByLabel("Cargando…")).toHaveCount(0);
}

const openPanels = (page: Page) => page.locator("[aria-controls][aria-expanded=true]");

function suite(name: string, viewport: { width: number; height: number }, mobile: boolean) {
  test.describe(name, () => {
    test.use({ viewport });

    test("X2 Checkout en acordeon con sesion (solo lectura)", async ({ page }) => {
      const state = await prepare(page);

      // 1. Abrir /checkout (sin pulsar Pagar) y recorrer los pasos con ratón y teclado.
      await openCheckout(page);

      // Estado de cada paso claro (completado/pendiente) en el indicador de pasos.
      const stepper = page.getByRole("list", { name: "Pasos" });
      const items = stepper.getByRole("listitem");
      const count = await items.count();
      expect.soft(count).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < count - 1; i++) {
        await expect.soft(items.nth(i)).toContainText(/completado/);
      }
      await expect.soft(stepper.locator("[aria-current=step]")).toHaveCount(1);

      // Un solo panel abierto.
      await expect.soft(openPanels(page)).toHaveCount(1);

      // Sin texto duplicado visible en los títulos de paso (encabezados del acordeón).
      for (const title of STEPS) {
        const headings = page.getByRole("heading", { level: 2 }).filter({ hasText: new RegExp(`^\\d*\\s*${title}`) });
        if ((await stepHeader(page, title).count()) === 0) continue; // p. ej. sin paso de receta
        const visible = await headings.evaluateAll(
          (els) => els.filter((e) => (e as HTMLElement).checkVisibility({ checkVisibilityCSS: true })).length,
        );
        expect.soft(visible, `título visible "${title}"`).toBe(1);
      }

      // Resumen con precios en MXN.
      const summary = mobile
        ? page.locator("details", { has: page.locator("summary", { hasText: "Ver resumen" }) })
        : page.getByRole("complementary", { name: "Resumen" });
      if (mobile) await summary.locator("summary").click();
      await expect.soft(summary.getByText("Subtotal")).toBeVisible();
      await expect.soft(summary).toContainText(/\$\s?[\d,]+\.\d{2}/);
      if (mobile) await summary.locator("summary").click();

      // En móvil el resumen no tapa el botón de pago y este es alcanzable.
      if (mobile) {
        const pay = payButton(page);
        if (await pay.count()) {
          await pay.scrollIntoViewIfNeeded();
          await expect.soft(pay).toBeInViewport();
          const a = await pay.boundingBox();
          const b = await summary.boundingBox();
          if (a && b) {
            const overlap = a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
            expect.soft(overlap, "el resumen se solapa con el botón de pago").toBe(false);
          }
          // El botón es el elemento que recibe el clic en su centro (nada lo cubre).
          const covered = await pay.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return !(top === el || el.contains(top));
          });
          expect.soft(covered, "algo cubre el botón de pago").toBe(false);
        }
      }

      // Expandir/contraer con ratón: cada paso completado se reabre y solo hay un panel abierto.
      for (const title of ["Dirección de envío", "Receta"]) {
        const header = stepHeader(page, title);
        if ((await header.count()) === 0) continue;
        if ((await header.getAttribute("aria-expanded")) !== "true") await header.click();
        await expect.soft(header).toHaveAttribute("aria-expanded", "true");
        await expect.soft(openPanels(page)).toHaveCount(1);
      }
      const pago = stepHeader(page, "Pago");
      await pago.click();
      await expect.soft(pago).toHaveAttribute("aria-expanded", "true");
      await expect.soft(openPanels(page)).toHaveCount(1);

      // Teclado: Enter y Espacio sobre el encabezado del primer paso.
      const first = stepHeader(page, "Dirección de envío");
      await first.focus();
      await page.keyboard.press("Enter");
      await expect.soft(first).toHaveAttribute("aria-expanded", "true");
      await expect.soft(openPanels(page)).toHaveCount(1);
      await pago.focus();
      await page.keyboard.press("Space");
      await expect.soft(pago).toHaveAttribute("aria-expanded", "true");
      await expect.soft(openPanels(page)).toHaveCount(1);
      // Tab avanza al siguiente control focuseable del acordeón (el foco es visible y sigue en la página).
      await page.keyboard.press("Tab");
      await expect.soft(page.locator(":focus")).toBeVisible();

      // Tras cargar, no hay salto de layout notable.
      const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      expect.soft(cls, `CLS ${cls}`).toBeLessThan(0.1);

      // 2. Formulario de nueva dirección: validar sin guardar y cancelar.
      const address = stepHeader(page, "Dirección de envío");
      await address.click();
      await page.getByRole("button", { name: "Agregar otra dirección" }).click();
      await expect(page.getByLabel("Calle")).toBeVisible();
      await expect(page.getByRole("button", { name: "Cancelar" })).toBeVisible();
      // Enviar vacío: la validación cliente lo bloquea (no hay petición).
      await page.getByRole("button", { name: "Guardar dirección" }).click();
      await expect.soft(page.getByText("Requerido").first()).toBeVisible();
      await expect.soft(page.getByLabel("Código postal")).toBeFocused();
      // Valores inválidos: CP corto y teléfono corto.
      await page.getByLabel("Código postal").fill("0600");
      await page.getByLabel("Teléfono (10 dígitos)").fill("555555555");
      await page.getByRole("button", { name: "Guardar dirección" }).click();
      await expect.soft(page.getByText("5 dígitos", { exact: true })).toBeVisible();
      await expect.soft(page.getByText("10 dígitos", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Cancelar" }).click();
      await expect.soft(page.getByLabel("Calle")).toHaveCount(0);
      await expect.soft(page.getByRole("radio").first()).toBeAttached();

      // Receta: si el paso ofrece abrir un formulario nuevo, se valida y se cancela; si no, se anota.
      const rx = stepHeader(page, "Receta");
      if (await rx.count()) {
        await rx.click();
        const add = page.getByRole("region", { name: "Receta" }).getByRole("button", { name: /^(Agregar|Nueva|Subir)/ });
        if (await add.count()) {
          await add.first().click();
          await expect.soft(page.getByRole("button", { name: "Cancelar" })).toBeVisible();
          await page.getByRole("button", { name: "Cancelar" }).click();
        } else {
          test.info().annotations.push({
            type: "nota",
            description: "El paso Receta del checkout no abre formulario de receta nueva (solo enlace a subirla en la cuenta).",
          });
        }
      }

      // Nada se persiste: ninguna mutación llegó a la API.
      expect(state.mutations).toBe(0);
    });
  });
}

test.describe("Checkout en acordeón con sesión (solo lectura)", () => {
  suite("escritorio 1440x900", { width: 1440, height: 900 }, false);
  suite("móvil 390x844", { width: 390, height: 844 }, true);
});
