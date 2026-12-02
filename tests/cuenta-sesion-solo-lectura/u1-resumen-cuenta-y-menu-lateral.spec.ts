// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Precondición: SESIÓN (storageState por defecto del proyecto chromium). Solo lectura: no se pulsa nada que guarde datos.

async function ejecutarU1(page: Page, movil: boolean) {
  // Blindaje de solo lectura: toda escritura a la API se aborta y se cuenta.
  let escrituras = 0;
  await page.route(/\/v1\//, async (route) => {
    if (["POST", "PATCH", "PUT", "DELETE"].includes(route.request().method())) {
      escrituras++;
      await route.abort();
      return;
    }
    await route.continue();
  });

  // 1. Precondición: SESIÓN, ambos viewports. Abrir /cuenta.
  await page.goto("/cuenta");
  const main = page.locator("main");
  await expect(main.getByRole("heading", { level: 1, name: "Mi cuenta" })).toBeVisible();
  const menu = main.getByRole("navigation", { name: "Mi cuenta" });
  await expect(menu).toBeVisible();
  const activa = menu.locator("[aria-current=page]");
  await expect(activa).toHaveCount(1);
  await expect(activa).toHaveText("Resumen");

  if (!movil) {
    // Escritorio: el menú lateral queda a la izquierda del contenido.
    const cajaMenu = (await menu.boundingBox())!;
    const cajaTitulo = (await main.getByRole("heading", { level: 1, name: "Mi cuenta" }).boundingBox())!;
    expect.soft(cajaMenu.x + cajaMenu.width, "menú a la izquierda del contenido").toBeLessThanOrEqual(cajaTitulo.x + 1);
  } else {
    // Móvil: la pestaña activa está dentro del viewport.
    const caja = (await activa.boundingBox())!;
    expect.soft(caja.x, "pestaña activa: left >= 0").toBeGreaterThanOrEqual(0);
    expect.soft(caja.x + caja.width, "pestaña activa: right <= 390").toBeLessThanOrEqual(390);

    // La página no tiene scroll horizontal.
    const sinDesborde = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    expect.soft(sinDesborde, "sin scroll horizontal en la página").toBe(true);

    // HAL-11: las pestañas se extienden más allá de 390 sin indicio visual de scroll; debe existir máscara/degradado/pseudo-elemento.
    const indicio = await menu.evaluate((nav) => {
      const candidatos = [nav, nav.parentElement].filter(Boolean) as HTMLElement[];
      return candidatos.some((el) => {
        const cs = getComputedStyle(el);
        const mascara = `${cs.maskImage} ${cs.getPropertyValue("-webkit-mask-image")}`;
        const conMascara = /gradient|url/.test(mascara);
        const pseudo = (p: string) => {
          const c = getComputedStyle(el, p);
          return c.content !== "none" && c.content !== "normal";
        };
        return conMascara || pseudo("::before") || pseudo("::after");
      });
    });
    const desborda = await menu.evaluate((nav) => nav.scrollWidth > nav.clientWidth);
    if (desborda) expect.soft(indicio, "HAL-11: indicio visual de que las pestañas hacen scroll").toBe(true);
  }

  // Saludo sin texto crudo innecesario: ni claves i18n, ni undefined/null.
  // No se exige ocultar el correo: SPEC 21 define el correo como respaldo deliberado del saludo cuando el perfil no tiene nombre.
  // El saludo del aside solo existe en escritorio (en móvil el aside está oculto y se usan las pestañas).
  const saludos = [main.getByText("Hola de nuevo").locator("xpath=../..")];
  if (!movil) saludos.unshift(page.getByRole("complementary").locator("p").first());
  for (const saludo of saludos) {
    await expect.soft(saludo).toBeVisible();
    const texto = (await saludo.innerText()).trim();
    expect.soft(texto, "sin claves i18n").not.toMatch(/\w+\.\w+\.\w+/);
    expect.soft(texto, "sin undefined/null").not.toMatch(/undefined|null/);
  }

  // Tarjetas de resumen con enlaces Administrar claros.
  const tarjetas = main.getByRole("link", { name: /Administrar$/ });
  await expect(tarjetas.first()).toBeVisible();
  const total = await tarjetas.count();
  expect.soft(total, "al menos datos, direcciones y recetas").toBeGreaterThanOrEqual(3);
  const cajas = [];
  for (let i = 0; i < total; i++) {
    await expect.soft(tarjetas.nth(i).getByText("Administrar", { exact: true })).toBeVisible();
    const caja = (await tarjetas.nth(i).boundingBox())!;
    cajas.push(caja);
    expect.soft(caja.x, "tarjeta dentro del viewport (izq.)").toBeGreaterThanOrEqual(0);
    expect.soft(caja.x + caja.width, "tarjeta dentro del viewport (der.)").toBeLessThanOrEqual(movil ? 390 : 1440);
  }
  await expect.soft(main.getByRole("region", { name: "Último pedido" })).toBeVisible();

  if (!movil) {
    // Escritorio: las tarjetas de la misma fila comparten top.
    const filas = new Map<number, number[]>();
    for (const c of cajas) {
      const clave = [...filas.keys()].find((y) => Math.abs(y - c.y) <= 40) ?? c.y;
      filas.set(clave, [...(filas.get(clave) ?? []), c.y]);
    }
    for (const tops of filas.values()) {
      for (const y of tops) expect.soft(Math.abs(y - tops[0]), "tarjetas de la misma fila comparten top").toBeLessThanOrEqual(1);
    }
  }

  // Solo lectura: ninguna escritura salió hacia la API.
  expect(escrituras, "escrituras abortadas a /v1/").toBe(0);
}

test.describe("Cuenta (SESION, solo lectura)", () => {
  test.describe("escritorio 1440x900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("U1 Resumen /cuenta y menu lateral", async ({ page }) => {
      await ejecutarU1(page, false);
    });
  });

  test.describe("movil 390x844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("U1 Resumen /cuenta y menu lateral en movil", async ({ page }) => {
      await ejecutarU1(page, true);
    });
  });
});
