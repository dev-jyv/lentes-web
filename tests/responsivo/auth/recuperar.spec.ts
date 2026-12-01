// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] } });

const V1 = { width: 320, height: 640 };
const V5 = { width: 768, height: 1024 };

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// Aborta y cuenta toda peticion a Supabase auth (nunca se envia un correo real)
async function bloquearAuth(page: Page) {
  const peticiones: string[] = [];
  await page.route("**/auth/v1/**", (route) => {
    peticiones.push(route.request().url());
    return route.abort();
  });
  return peticiones;
}

test.describe("Autenticacion", () => {
  for (const { nombre, vp } of [
    { nombre: "V1 320", vp: V1 },
    { nombre: "V5 768", vp: V5 },
  ]) {
    test(`A2 Recuperar contrasena: validacion de vacio y correo invalido ${nombre}`, async ({ page }) => {
      const peticiones = await bloquearAuth(page);

      // 1. Abrir /recuperar (la ruta real es app/(auth)/recuperar)
      await page.setViewportSize(vp);
      await page.goto("/recuperar", { waitUntil: "domcontentloaded" });
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { level: 1, name: "Recuperar contraseña" })).toBeVisible();
      expect(await sinDesborde(page)).toBe(true);

      const correo = main.getByLabel("Correo");
      const enviar = main.getByRole("button", { name: "Enviar enlace" });
      const errorCorreo = page.locator("#email-error");

      // 2. Enviar vacio: error legible en espanol
      await enviar.click();
      await expect(errorCorreo).toBeVisible();
      await expect(errorCorreo).toHaveText("Correo no válido");
      await expect(correo).toHaveAttribute("aria-invalid", "true");
      await expect(enviar).toBeEnabled();
      expect(await sinDesborde(page)).toBe(true);

      // Correo con @ pero sin dominio valido: falla zod
      await correo.fill("a@b");
      await enviar.click();
      await expect(errorCorreo).toHaveText("Correo no válido");
      await expect(enviar).toBeEnabled();

      // Correo sin @: lo bloquea la validacion nativa del navegador
      await correo.fill("correo-mal");
      await enviar.click();
      expect(await correo.evaluate((el: HTMLInputElement) => el.validity.typeMismatch)).toBe(true);
      await expect(enviar).toBeEnabled();

      // Fuente >= 16 px (evita zoom de iOS) y boton tactil
      const fs = await correo.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      expect(fs).toBeGreaterThanOrEqual(16);
      expect((await enviar.boundingBox())!.height).toBeGreaterThanOrEqual(44);

      // Nunca aparece la respuesta neutra de exito y no hubo peticiones a Supabase
      await expect(main.getByRole("status")).toHaveCount(0);
      expect(await sinDesborde(page)).toBe(true);
      expect(peticiones.filter((u) => u.includes("/auth/v1/recover"))).toHaveLength(0);
      expect(peticiones).toHaveLength(0);
    });
  }

  for (const { nombre, vp } of [
    { nombre: "V1 320", vp: V1 },
    { nombre: "V5 768", vp: V5 },
  ]) {
    test(`A2 /cuenta sin sesion redirige a /login conservando next ${nombre}`, async ({ page }) => {
      // 3. Abrir /cuenta anonimo: redirige a /login?next=
      await page.setViewportSize(vp);
      await page.goto("/cuenta");
      await expect(page).toHaveURL(/\/login\?next=/);
      const url = new URL(page.url());
      expect(url.searchParams.get("next")).toBe("/cuenta");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      expect(await sinDesborde(page)).toBe(true);
    });
  }
});
