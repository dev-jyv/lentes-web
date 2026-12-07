// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Precondición: SESIÓN (storageState por defecto del proyecto chromium). Cuenta real: NUNCA se guarda nada.

// Blindaje de solo lectura: toda escritura a la API y toda subida de archivos se aborta y se cuenta.
async function bloquearEscrituras(page: Page) {
  const contador = { escrituras: 0 };
  await page.route(
    () => true,
    async (route) => {
      const req = route.request();
      const url = req.url();
      const metodo = req.method();
      // El refresco de sesión de Supabase (/auth/v1/) no es una escritura de la tienda.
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

// El contenedor o un ancestro lleva la clase ph-no-capture (PostHog no graba datos sensibles).
const conPhNoCapture = (loc: ReturnType<Page["locator"]>) =>
  loc.locator("xpath=ancestor-or-self::*[contains(concat(' ', normalize-space(@class), ' '), ' ph-no-capture ')]");

test.describe("Cuenta (SESION, solo lectura)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("U2 Datos personales, direcciones y recetas (formularios sin guardar)", async ({ page }) => {
    const bloqueo = await bloquearEscrituras(page);

    // 1. Precondición: SESIÓN. Abrir /cuenta/perfil, /cuenta/direcciones y /cuenta/recetas;
    //    abrir formularios Nuevo/Editar, vaciar campos obligatorios y cancelar; NO guardar.

    // --- Datos personales ---
    await page.goto("/cuenta/perfil");
    const main = page.locator("main");
    const nombre = main.getByLabel("Nombre completo");
    const telefono = main.getByLabel("Teléfono (opcional, 10 dígitos)");
    const guardar = main.getByRole("button", { name: "Guardar cambios" });
    await expect(nombre).toBeVisible();
    await expect(main.getByLabel("Correo electrónico")).toBeVisible();
    await expect.soft(conPhNoCapture(nombre), "perfil dentro de ph-no-capture").toHaveCount(1);
    await expect(guardar).toBeDisabled();

    // Vaciar el nombre y poner un teléfono inválido (solo en el cliente: la escritura está abortada).
    await nombre.fill("");
    await telefono.fill("123");
    await guardar.click();
    await expect.soft(nombre).toHaveAttribute("aria-invalid", "true");
    await expect.soft(main.getByText("Entre 2 y 120 caracteres")).toBeVisible();
    await expect.soft(telefono).toHaveAttribute("aria-invalid", "true");
    await expect.soft(main.getByText("10 dígitos", { exact: true })).toBeVisible();
    // La asociación error-campo se expone por aria-describedby.
    await expect.soft(telefono).toHaveAttribute("aria-describedby", "profile-phone-error");

    // Cancelar = descartar: se recarga la página y los valores originales vuelven.
    await page.reload();
    await expect(main.getByLabel("Nombre completo")).toBeVisible();
    await expect(main.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();

    // --- Direcciones ---
    await page.goto("/cuenta/direcciones");
    await expect(main.getByRole("heading", { level: 1, name: "Direcciones" })).toBeVisible();
    const agregar = main.getByRole("button", { name: "Agregar dirección" }).first();
    await expect(agregar).toBeVisible();
    await expect.soft(conPhNoCapture(main.getByRole("heading", { level: 1, name: "Direcciones" })), "libreta dentro de ph-no-capture").toHaveCount(1);

    await agregar.click();
    const hoja = page.getByRole("dialog");
    await expect(hoja.getByRole("heading", { name: "Nueva dirección" })).toBeVisible();
    // HAL-xx: el panel (Sheet) se pinta en un portal fuera de .ph-no-capture, así que la captura de sesión
    // podría grabar los datos de dirección escritos en el formulario.
    await expect.soft(conPhNoCapture(hoja), "formulario de dirección dentro de ph-no-capture").toHaveCount(1);

    // Etiquetas visibles.
    for (const etiqueta of ["Código postal", "Colonia", "Calle", "No. exterior", "Referencias de entrega", "Nombre de quien recibe", "Teléfono (10 dígitos)"]) {
      await expect.soft(hoja.getByLabel(etiqueta).first(), `etiqueta ${etiqueta}`).toBeVisible();
    }

    // Campos vacíos: errores "Requerido" y aria-invalid.
    await hoja.getByRole("button", { name: "Guardar dirección" }).click();
    await expect.soft(hoja.getByText("Requerido").first()).toBeVisible();
    await expect.soft(hoja.getByLabel("Calle")).toHaveAttribute("aria-invalid", "true");
    await expect.soft(hoja.getByLabel("Nombre de quien recibe")).toHaveAttribute("aria-invalid", "true");
    await expect.soft(hoja.getByLabel("Referencias de entrega")).toHaveAttribute("aria-invalid", "true");
    await expect.soft(hoja.getByLabel("Código postal")).toHaveAttribute("aria-invalid", "true");

    // Formato: CP "12" y teléfono "123".
    await hoja.getByLabel("Código postal").fill("12");
    await hoja.getByLabel("Teléfono (10 dígitos)").fill("123");
    await hoja.getByRole("button", { name: "Guardar dirección" }).click();
    await expect.soft(hoja.getByText("5 dígitos", { exact: true })).toBeVisible();
    await expect.soft(hoja.getByText("10 dígitos", { exact: true })).toBeVisible();
    await expect.soft(hoja.getByLabel("Código postal")).toHaveAttribute("aria-invalid", "true");
    await expect.soft(hoja.getByLabel("Teléfono (10 dígitos)")).toHaveAttribute("aria-invalid", "true");

    // Cancelar cierra el panel sin guardar.
    await hoja.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Editar una dirección existente (si hay): vaciar calle y teléfono inválido, y cancelar.
    const editar = main.getByRole("button", { name: /^Editar: / }).first();
    if (await editar.isVisible()) {
      await editar.click();
      await expect(hoja.getByRole("heading", { name: "Editar dirección" })).toBeVisible();
      await expect(hoja.getByRole("button", { name: "Cancelar" })).toBeVisible();
      await hoja.getByLabel("Calle").fill("");
      await hoja.getByLabel("Teléfono (10 dígitos)").fill("123");
      await hoja.getByRole("button", { name: "Guardar dirección" }).click();
      await expect.soft(hoja.getByText("Requerido").first()).toBeVisible();
      await expect.soft(hoja.getByLabel("Calle")).toHaveAttribute("aria-invalid", "true");
      await expect.soft(hoja.getByText("10 dígitos", { exact: true })).toBeVisible();
      await expect.soft(hoja.getByLabel("Teléfono (10 dígitos)")).toHaveAttribute("aria-invalid", "true");
      await hoja.getByRole("button", { name: "Cancelar" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }

    // --- Recetas ---
    await page.goto("/cuenta/recetas");
    await expect(main.getByRole("heading", { level: 1, name: "Mis recetas" })).toBeVisible();
    await expect(main.getByRole("heading", { level: 2, name: "Subir una receta" })).toBeVisible();
    await expect.soft(conPhNoCapture(main.getByRole("heading", { level: 1, name: "Mis recetas" })), "recetas dentro de ph-no-capture").toHaveCount(1);

    const formulario = main.locator("form").filter({ has: page.locator("input[type=file]") });
    const enviar = formulario.getByRole("button", { name: "Enviar receta" });
    const ojoDerecho = formulario.getByRole("group", { name: "Ojo derecho (OD)" });
    const esferaOd = ojoDerecho.getByRole("textbox", { name: "Poder (esfera)" });

    // SPEC 29: médico, cédula y fechas son opcionales; una receta necesita la foto o la esfera de cada ojo.
    for (const etiqueta of ["Fecha de emisión (opcional)", "Vigente hasta (opcional)", "Nombre del optometrista (opcional)", "Cédula profesional (opcional)"]) {
      await expect.soft(formulario.getByLabel(etiqueta), `etiqueta ${etiqueta}`).toBeVisible();
    }

    // Vacío: no se envía y el mensaje del cliente pide foto o esferas (no "Requerido" en médico ni fechas).
    await enviar.click();
    await expect.soft(formulario.getByRole("alert")).toHaveText("Agrega la foto de tu receta o la esfera de cada ojo.");
    await expect.soft(formulario.getByText("Requerido")).toHaveCount(0);
    await expect.soft(formulario.getByLabel("Fecha de emisión (opcional)")).toHaveAttribute("aria-invalid", "false");
    await expect.soft(formulario.getByLabel("Nombre del optometrista (opcional)")).toHaveAttribute("aria-invalid", "false");

    // Validación de cliente en español, con aria-invalid en los campos: esfera fuera de paso y médico de una letra.
    await esferaOd.fill("-2.30");
    await formulario.getByLabel("Nombre del optometrista (opcional)").fill("A");
    await enviar.click();
    await expect.soft(formulario.getByText("Número en pasos de 0.25").first()).toBeVisible();
    await expect.soft(esferaOd).toHaveAttribute("aria-invalid", "true");
    await expect.soft(formulario.getByText("Mínimo 2 caracteres")).toBeVisible();
    await expect.soft(formulario.getByLabel("Nombre del optometrista (opcional)")).toHaveAttribute("aria-invalid", "true");

    // Formato de eje fuera de rango: el mensaje de eje en español.
    await ojoDerecho.getByRole("textbox", { name: "Eje (Axis)" }).fill("200");
    await enviar.click();
    await expect.soft(ojoDerecho.getByText("0 a 180")).toBeVisible();
    await expect.soft(ojoDerecho.getByRole("textbox", { name: "Eje (Axis)" })).toHaveAttribute("aria-invalid", "true");

    // 2. Revisar la subida de receta solo abriendo el selector y cancelando
    //    (no se abre el diálogo nativo: se comprueba el input y el texto de formatos y tamaño).
    const archivo = formulario.locator("input[type=file]");
    await expect(archivo).toHaveCount(1);
    await expect(archivo).toHaveAttribute("type", "file");
    const accept = (await archivo.getAttribute("accept")) ?? "";
    for (const tipo of ["image/jpeg", "image/png", "image/webp", "application/pdf"]) {
      expect.soft(accept, `accept incluye ${tipo}`).toContain(tipo);
    }
    // Texto de tamaño máximo y de formato visibles junto al selector.
    await expect.soft(formulario.getByText("Foto o PDF de tu receta (opcional, máx. 10 MB)")).toBeVisible();
    // HAL-xx: la lista completa de formatos (JPG, PNG, WebP, PDF) solo aparece como mensaje de error
    // al elegir un archivo inválido; junto al selector solo se lee "Foto o PDF".
    await expect.soft(formulario.getByText(/JPG.*PNG.*WebP/i), "texto de formatos aceptados visible").toBeVisible();
    // Sin archivo elegido: nada cambió.
    expect(await archivo.evaluate((el: HTMLInputElement) => el.files?.length ?? 0)).toBe(0);

    // Solo lectura: ninguna escritura ni subida salió.
    expect(bloqueo.escrituras, "escrituras/subidas abortadas").toBe(0);
  });
});
