// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO: carrito anonimo y nuevo; nunca se paga ni se envia un checkout
test.use({ storageState: { cookies: [], origins: [] } });

const slug = process.env.E2E_LENS_SLUG || "acuvue-oasys-1-day";

const viewports = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V4", width: 844, height: 390 },
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "1023", width: 1023, height: 768 },
  { nombre: "1024", width: 1024, height: 768 },
];

const hoja = (page: Page) => page.getByRole("dialog");

const sinScrollHorizontal = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// Red de seguridad: se aborta y cuenta cualquier POST a /checkout (cuenta o invitado)
async function protegerCheckout(page: Page) {
  const posts = { n: 0 };
  await page.route(/\/v1\/checkout(\/guest)?(\?.*)?$/, async (r) => {
    if (r.request().method() === "POST") {
      posts.n++;
      return r.abort();
    }
    return r.fallback();
  });
  await page.route("**/checkout", async (r) => {
    if (r.request().method() === "POST") {
      posts.n++;
      return r.abort();
    }
    return r.fallback();
  });
  return posts;
}

// Agrega un lente desde la ficha (graduacion minima y casilla de confirmacion) al carrito anonimo
async function agregarLente(page: Page) {
  await page.goto(`/lentes/${slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const ojo of [/Ojo derecho/, /Ojo izquierdo/]) {
    const grupo = page.getByRole("group", { name: ojo });
    await grupo.getByRole("combobox").first().click();
    await page.getByRole("option").first().click();
  }
  await page.getByRole("checkbox", { name: /Revisé que mi graduación/ }).check();
  await page.getByRole("button", { name: "Agregar al carrito" }).click();
  try {
    await expect(hoja(page)).toBeVisible({ timeout: 8000 });
  } catch {
    await page.getByRole("button", { name: /Carrito/ }).click();
    await expect(hoja(page)).toBeVisible();
  }
  await expect(hoja(page).getByRole("listitem").first()).toBeVisible();
}

const box = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())!;

test.describe("Checkout y resultado", () => {
  for (const vp of viewports) {
    test(`X1 Checkout invitado y compuerta: 1 columna, 2 columnas y resumen (${vp.nombre} ${vp.width}x${vp.height})`, async ({ page }) => {
      const posts = await protegerCheckout(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await agregarLente(page);

      // 1. Precondicion: ANONIMO con carrito anonimo. Abrir /checkout
      await page.goto("/checkout");
      const main = page.getByRole("main");
      const invitado = main.getByRole("button", { name: "Continuar como invitado" });
      const login = main.getByRole("button", { name: "Iniciar sesión" });
      await expect(invitado).toBeVisible();
      await expect(login).toBeVisible();

      // Compuerta: 2 columnas desde 768 (md), apiladas debajo
      const opcionInv = page.locator("section[aria-labelledby='checkout-guest']");
      const opcionLog = page.locator("section[aria-labelledby='checkout-login']");
      const a = await box(opcionInv);
      const b = await box(opcionLog);
      if (vp.width >= 768) {
        expect(Math.abs(a.y - b.y)).toBeLessThan(2);
        expect(b.x).toBeGreaterThan(a.x + a.width - 2);
        // Misma altura solo cuando van lado a lado
        expect(Math.abs(a.height - b.height)).toBeLessThan(2);
      } else {
        expect(Math.abs(a.x - b.x)).toBeLessThan(2);
        expect(b.y).toBeGreaterThan(a.y + a.height - 2);
      }
      for (const boton of [invitado, login]) {
        const bb = await box(boton);
        expect(bb.height).toBeGreaterThanOrEqual(44);
        expect(bb.x).toBeGreaterThanOrEqual(0);
        expect(bb.x + bb.width).toBeLessThanOrEqual(vp.width);
      }
      expect(await sinScrollHorizontal(page)).toBe(true);

      // 2. Elegir invitado: el formulario usa 2 columnas desde 640 y una debajo
      await invitado.click();
      const email = page.getByLabel("Correo electrónico");
      const nombre = page.getByLabel("Nombre", { exact: true });
      const apellidos = page.getByLabel("Apellidos");
      const tel = page.getByLabel("Teléfono celular (10 dígitos)");
      await expect(email).toBeVisible();
      const n = await box(nombre);
      const ap = await box(apellidos);
      if (vp.width >= 640) {
        expect(Math.abs(n.y - ap.y)).toBeLessThan(2);
        expect(ap.x).toBeGreaterThan(n.x + n.width - 2);
      } else {
        expect(Math.abs(n.x - ap.x)).toBeLessThan(2);
        expect(ap.y).toBeGreaterThan(n.y + n.height - 2);
      }
      // Los campos no se cortan
      for (const campo of [email, nombre, apellidos, tel]) {
        const cb = await box(campo);
        expect(cb.x).toBeGreaterThanOrEqual(0);
        expect(cb.x + cb.width).toBeLessThanOrEqual(vp.width + 1);
      }
      expect(await sinScrollHorizontal(page)).toBe(true);

      // 3. Resumen: plegable bajo 1024 (lg:hidden) y columna sticky de 380 px desde 1024
      const plegable = page.locator("details").filter({ hasText: "Ver resumen" });
      const aside = page.getByRole("complementary", { name: "Resumen" });
      if (vp.width < 1024) {
        await expect(plegable).toBeVisible();
        await expect(aside).toBeHidden();
        // No queda vacio: al abrirlo muestra contenido del pedido
        await plegable.locator("summary").click();
        await expect(plegable).toHaveJSProperty("open", true);
        const texto = (await plegable.innerText()).trim();
        expect(texto.length).toBeGreaterThan("Ver resumen".length + 5);
        await expect(plegable.getByText("Subtotal").first()).toBeVisible();
      } else {
        await expect(plegable).toBeHidden();
        await expect(aside).toBeVisible();
        const ab = await box(aside);
        expect(Math.round(ab.width)).toBe(380);
        expect(await aside.evaluate((el) => getComputedStyle(el).position)).toBe("sticky");
        await expect(aside.getByText("Subtotal").first()).toBeVisible();
      }
      expect(await sinScrollHorizontal(page)).toBe(true);

      expect(posts.n, "No debe haberse enviado POST a /checkout").toBe(0);
    });
  }

  test("X1 Checkout invitado y compuerta: validacion de formulario en V3 y teclado virtual", async ({ page }) => {
    const posts = await protegerCheckout(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await agregarLente(page);
    await page.goto("/checkout");
    await page.getByRole("main").getByRole("button", { name: "Continuar como invitado" }).click();

    const email = page.getByLabel("Correo electrónico");
    const nombre = page.getByLabel("Nombre", { exact: true });
    const apellidos = page.getByLabel("Apellidos");
    const tel = page.getByLabel("Teléfono celular (10 dígitos)");
    const enviar = page.getByRole("button", { name: "Continuar al envío" });

    // Teclado adecuado: type=email y type=tel (el codigo usa inputMode=numeric para el telefono)
    await expect(email).toHaveAttribute("type", "email");
    await expect(tel).toHaveAttribute("type", "tel");
    await expect(tel).toHaveAttribute("inputmode", /^(tel|numeric)$/);

    const header = page.locator("header").first();
    const verificarError = async (campo: ReturnType<Page["locator"]>, texto: string) => {
      await expect(campo).toHaveAttribute("aria-invalid", "true");
      const ids = (await campo.getAttribute("aria-describedby")) ?? "";
      expect(ids, "aria-describedby presente").not.toBe("");
      const desc = page.locator(`[id="${ids.split(" ")[0]}"]`);
      await expect(desc).toBeVisible();
      await expect(desc).toHaveText(texto);
      // El texto del error no desborda el viewport
      const db = await box(desc);
      expect(db.x + db.width).toBeLessThanOrEqual(390 + 1);
      const desborda = await desc.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      expect(desborda).toBe(false);
    };

    // 1. Formulario vacio: errores en espanol bajo cada campo
    await enviar.click();
    await verificarError(email, "Correo no válido");
    await verificarError(nombre, "Requerido");
    await verificarError(apellidos, "Requerido");
    await verificarError(tel, "10 dígitos");

    // El primer campo invalido recibe foco y no queda detras del header sticky
    await expect(email).toBeFocused();
    await expect(email).toBeInViewport();
    const hb = await box(header);
    const eb = await box(email);
    expect(eb.y, "El campo no debe quedar bajo el header sticky").toBeGreaterThanOrEqual(hb.y + hb.height - 1);

    // 2. Correo y telefono invalidos
    await email.fill("no-es-un-correo");
    await nombre.fill("Ana");
    await apellidos.fill("López");
    await tel.fill("12345");
    await enviar.click();
    await verificarError(email, "Correo no válido");
    await verificarError(tel, "10 dígitos");
    await expect(nombre).not.toHaveAttribute("aria-invalid", "true");
    await expect(email).toBeFocused();
    expect(await sinScrollHorizontal(page)).toBe(true);

    // 3. Teclado virtual simulado (390x450): el boton sigue alcanzable y el foco no queda tapado
    await page.setViewportSize({ width: 390, height: 450 });
    await tel.focus();
    await tel.scrollIntoViewIfNeeded();
    await expect(tel).toBeFocused();
    const tapado = await tel.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return top !== el;
    });
    expect(tapado, "El campo enfocado no debe quedar tapado").toBe(false);
    await enviar.scrollIntoViewIfNeeded();
    await expect(enviar).toBeInViewport();
    const enviarTapado = await enviar.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !el.contains(top);
    });
    expect(enviarTapado, "El boton de continuar no debe quedar tapado").toBe(false);

    // Seguimos en Identificacion y no se envio ningun checkout
    expect(posts.n, "No debe haberse enviado POST a /checkout").toBe(0);
  });
});
