// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Locator, type Page } from "@playwright/test";

// Escenario SESION (storageState por defecto): cuenta real, NUNCA se guarda nada.
// Solo se pulsa Guardar con los obligatorios vacios (validacion de cliente) y toda
// escritura a /v1/ (y cualquier PUT, como la subida a R2) se aborta y se cuenta.

const VIEWPORTS = [
  { nombre: "V1 320x640", width: 320, height: 640 },
  { nombre: "V3 390x844", width: 390, height: 844 },
  { nombre: "V4 844x390", width: 844, height: 390 },
  { nombre: "640x800 (quiebre sm)", width: 640, height: 800 },
  { nombre: "767x1024 (justo bajo md)", width: 767, height: 1024 },
  { nombre: "V5 768x1024", width: 768, height: 1024 },
];

async function bloquearEscrituras(page: Page) {
  const contador = { escrituras: 0 };
  await page.route(
    () => true,
    async (route) => {
      const req = route.request();
      const url = req.url();
      const metodo = req.method();
      const esApi = /\/v1\//.test(url) && !/\/auth\/v1\//.test(url);
      const esEscritura = ["POST", "PATCH", "PUT", "DELETE"].includes(metodo);
      if ((esApi && esEscritura) || metodo === "PUT") {
        contador.escrituras++;
        await route.abort();
        return;
      }
      await route.fallback();
    },
  );
  return contador;
}

const columnas = (loc: Locator) =>
  loc.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length);

async function sinScrollHorizontal(page: Page, donde: string) {
  const m = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: window.innerWidth }));
  expect(m.s, `scroll horizontal en ${donde}`).toBeLessThanOrEqual(m.i);
}

// Ningun input/select visible (salvo file/checkbox/hidden) por debajo de 80 px de ancho
async function anchoMinimoCampos(contenedor: Locator, donde: string) {
  const campos = await contenedor.locator("input:not([type=file]):not([type=checkbox]):not([type=hidden]), select").all();
  for (const c of campos) {
    if (!(await c.isVisible())) continue;
    const b = (await c.boundingBox())!;
    expect(b.width, `ancho de campo en ${donde}`).toBeGreaterThanOrEqual(80);
  }
}

test.describe("Cuenta (SESION, solo lectura)", () => {
  for (const vp of VIEWPORTS) {
    test(`U2 Formularios de cuenta (sin guardar) en ${vp.nombre}`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const bloqueo = await bloquearEscrituras(page);
      const main = page.locator("main");
      const anchoSm = vp.width >= 640;
      const anchoMd = vp.width >= 768;

      // 1. Precondicion: SESION. Abrir /cuenta/perfil
      await page.goto("/cuenta/perfil");
      const nombre = main.getByLabel("Nombre completo");
      await expect(nombre).toBeVisible();
      await sinScrollHorizontal(page, "perfil");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(
        nombre.locator("xpath=ancestor-or-self::*[contains(concat(' ', normalize-space(@class), ' '), ' ph-no-capture ')]"),
        "perfil dentro de ph-no-capture",
      ).toHaveCount(1);

      // Perfil: telefono y correo pasan de 1 a 2 columnas en 640; el nombre ocupa todo el ancho
      const telefono = main.getByLabel("Teléfono (opcional, 10 dígitos)");
      const correo = main.getByLabel("Correo electrónico");
      const bTel = (await telefono.boundingBox())!;
      const bCor = (await correo.boundingBox())!;
      if (anchoSm) {
        expect(Math.abs(bTel.y - bCor.y), "telefono y correo en la misma fila").toBeLessThan(4);
        expect(bCor.x).toBeGreaterThan(bTel.x + bTel.width - 1);
      } else {
        expect(bCor.y, "telefono y correo apilados").toBeGreaterThan(bTel.y + bTel.height - 1);
        expect(Math.abs(bCor.x - bTel.x)).toBeLessThan(2);
      }
      if (vp.width >= 640 && vp.width < 768) await anchoMinimoCampos(main.locator("form"), "perfil");

      // Vaciar el nombre y telefono invalido, validar (escritura abortada) y descartar recargando
      await nombre.fill("");
      await telefono.fill("123");
      await main.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(nombre).toHaveAttribute("aria-invalid", "true");
      await expect(main.getByText("Entre 2 y 120 caracteres")).toBeVisible();
      await expect(main.getByText("10 dígitos", { exact: true })).toBeVisible();
      for (const err of await main.locator("form p.text-destructive").all()) {
        const b = (await err.boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
      }
      await sinScrollHorizontal(page, "perfil con errores");

      // 2. Direcciones
      await page.goto("/cuenta/direcciones");
      await expect(main.getByRole("heading", { level: 1, name: "Direcciones" })).toBeVisible();
      await sinScrollHorizontal(page, "direcciones");
      const lista = main.locator("ul.grid").first();
      if (await lista.count()) {
        // Direcciones en 2 columnas desde 768 (md:grid-cols-2)
        expect(await columnas(lista)).toBe(anchoMd ? 2 : 1);
      } else {
        test.info().annotations.push({ type: "hallazgo", description: "La cuenta no tiene direcciones: no se midio la rejilla de tarjetas" });
      }

      await main.getByRole("button", { name: "Agregar dirección" }).first().click();
      const hoja = page.getByRole("dialog");
      await expect(hoja.getByRole("heading", { name: "Nueva dirección" })).toBeVisible();
      await expect(
        hoja.locator("xpath=ancestor-or-self::*[contains(concat(' ', normalize-space(@class), ' '), ' ph-no-capture ')]"),
        "hoja de direccion dentro de ph-no-capture",
      ).toHaveCount(1);

      // El panel cabe en la pantalla: ancho <= viewport y alto <= viewport
      await page.waitForTimeout(500); // fin de la animacion de entrada
      const bh = (await hoja.boundingBox())!;
      expect(bh.x).toBeGreaterThanOrEqual(-1);
      expect(bh.x + bh.width).toBeLessThanOrEqual(vp.width + 1);
      expect(bh.height).toBeLessThanOrEqual(vp.height + 1);
      if (anchoSm) expect(bh.width, "sm:max-w-lg = 512").toBeLessThanOrEqual(513);

      // Campos del formulario: 1 columna bajo 640 y 2 desde 640
      const form = hoja.locator("form");
      expect(await columnas(form)).toBe(anchoSm ? 2 : 1);
      if (vp.width >= 640 && vp.width < 768) await anchoMinimoCampos(form, "direccion");

      // Validar con obligatorios vacios: el boton Guardar es alcanzable con scroll interno
      const guardarDir = hoja.getByRole("button", { name: "Guardar dirección" });
      await guardarDir.scrollIntoViewIfNeeded();
      const bg = (await guardarDir.boundingBox())!;
      expect(bg.y).toBeGreaterThanOrEqual(0);
      expect(bg.y + bg.height).toBeLessThanOrEqual(vp.height + 1);
      await guardarDir.click();
      await expect(hoja.getByText("Requerido").first()).toBeVisible();
      await expect(hoja.getByLabel("Calle")).toHaveAttribute("aria-invalid", "true");

      // Errores legibles: dentro del ancho, sin recorte horizontal en el panel
      for (const err of await hoja.locator("p.text-destructive").all()) {
        const b = (await err.boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
        const fuente = await err.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect(fuente).toBeGreaterThanOrEqual(12);
      }
      const recorte = await hoja.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(recorte, "scroll horizontal dentro del panel").toBeLessThanOrEqual(1);

      // Cancelar queda alcanzable (scroll interno) y cierra el panel
      const cancelar = hoja.getByRole("button", { name: "Cancelar" });
      await cancelar.scrollIntoViewIfNeeded();
      const bc = (await cancelar.boundingBox())!;
      expect(bc.y + bc.height).toBeLessThanOrEqual(vp.height + 1);
      await cancelar.click();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      // 3. Recetas
      await page.goto("/cuenta/recetas");
      await expect(main.getByRole("heading", { level: 2, name: "Subir una receta" })).toBeVisible();
      await sinScrollHorizontal(page, "recetas");
      const formulario = main.locator("form").filter({ has: page.locator("input[type=file]") });
      await expect(
        formulario.locator("xpath=ancestor-or-self::*[contains(concat(' ', normalize-space(@class), ' '), ' ph-no-capture ')]"),
        "recetas dentro de ph-no-capture",
      ).toHaveCount(1);

      // Filas de esfera/cilindro/eje/adicion: 2 columnas bajo 640 y 4 desde 640; fechas/medico 1 -> 2
      for (const fs of await formulario.locator("fieldset").all()) {
        expect(await columnas(fs.locator("div.grid").first())).toBe(anchoSm ? 4 : 2);
      }
      expect(await columnas(formulario.locator(":scope > div.grid").last())).toBe(anchoSm ? 2 : 1);
      if (vp.width >= 640 && vp.width < 768) await anchoMinimoCampos(formulario, "receta");

      // Validar vacio: sin foto ni esferas no se envia (SPEC 29) y toda escritura esta abortada
      await formulario.getByRole("button", { name: "Enviar receta" }).click();
      await expect(formulario.getByRole("alert")).toHaveText("Agrega la foto de tu receta o la esfera de cada ojo.");
      // Esfera fuera de paso: error de campo con aria-invalid
      const esferaOd = formulario.getByRole("group", { name: "Ojo derecho (OD)" }).getByRole("textbox", { name: "Poder (esfera)" });
      await esferaOd.fill("-2.30");
      await formulario.getByRole("button", { name: "Enviar receta" }).click();
      await expect(esferaOd).toHaveAttribute("aria-invalid", "true");
      await expect(formulario.getByText("Número en pasos de 0.25").first()).toBeVisible();
      for (const err of await formulario.locator("p.text-destructive, p.text-xs.text-destructive").all()) {
        const b = (await err.boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
      }
      await sinScrollHorizontal(page, "recetas con errores");

      // Ninguna escritura salio
      expect(bloqueo.escrituras, "escrituras abortadas").toBe(0);
    });
  }

  test("U2 Hoja de direccion con teclado virtual simulado (390x450)", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 450 });
    const bloqueo = await bloquearEscrituras(page);

    // Abrir la hoja Nueva direccion con el viewport reducido por el teclado
    await page.goto("/cuenta/direcciones");
    await page.getByRole("main").getByRole("button", { name: "Agregar dirección" }).first().click();
    const hoja = page.getByRole("dialog");
    await expect(hoja.getByRole("heading", { name: "Nueva dirección" })).toBeVisible();
    await page.waitForTimeout(500);

    const bh = (await hoja.boundingBox())!;
    expect(bh.height).toBeLessThanOrEqual(451);

    // Con el foco en el ultimo campo, Guardar y Cancelar siguen alcanzables por scroll interno
    await hoja.getByLabel("Teléfono (10 dígitos)").focus();
    for (const nombre of ["Guardar dirección", "Cancelar"]) {
      const boton = hoja.getByRole("button", { name: nombre });
      await boton.scrollIntoViewIfNeeded();
      const b = (await boton.boundingBox())!;
      expect(b.y, `${nombre} bajo el borde superior`).toBeGreaterThanOrEqual(0);
      expect(b.y + b.height, `${nombre} dentro de 450 px`).toBeLessThanOrEqual(451);
    }

    // Validar vacio y cancelar
    await hoja.getByRole("button", { name: "Guardar dirección" }).click();
    await expect(hoja.getByText("Requerido").first()).toBeVisible();
    await hoja.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    expect(bloqueo.escrituras, "escrituras abortadas").toBe(0);
  });
});
