// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

// Precondición: ANÓNIMO.
test.use({ storageState: { cookies: [], origins: [] } });

// Bloquea y cuenta las llamadas a Supabase auth; nunca debe salir ninguna (no se envía el formulario).
async function bloquearAuth(page: Page) {
  const bloqueadas: string[] = [];
  await page.route("**/auth/v1/**", (r) => {
    bloqueadas.push(`${r.request().method()} ${r.request().url()}`);
    return r.abort();
  });
  return bloqueadas;
}

test.describe("Autenticacion", () => {
  test.describe("escritorio 1440x900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("A3 Login en popover del header", async ({ page }) => {
      const bloqueadas = await bloquearAuth(page);
      await page.goto("/");
      // Acotado al header: dentro del popover hay otro botón "Iniciar sesión" (submit).
      const boton = page.getByRole("banner").getByRole("button", { name: "Iniciar sesión" });
      await expect(boton).toBeVisible();

      // 1. Pulsar Iniciar sesión en el header.
      await boton.click();
      const popover = page.getByRole("dialog");
      await expect(popover).toBeVisible();
      await expect(popover.getByLabel(/correo/i)).toBeVisible();
      await expect(popover.locator('input[type="password"]')).toBeVisible();

      // Popover anclado al botón, sin cortarse en el borde derecho.
      const medir = async () => {
        const p = (await popover.boundingBox())!;
        const b = (await boton.boundingBox())!;
        const ancho = await page.evaluate(() => window.innerWidth);
        return { p, b, ancho };
      };
      const { p, b, ancho } = await medir();
      expect.soft(p.y, "el popover queda bajo el botón").toBeGreaterThanOrEqual(b.y + b.height - 4);
      expect.soft(p.x < b.x + b.width && p.x + p.width > b.x, "se solapa en x con el botón").toBe(true);
      expect.soft(p.x + p.width, "sin cortarse a la derecha").toBeLessThanOrEqual(ancho);
      expect.soft(p.x).toBeGreaterThanOrEqual(0);

      // Foco dentro del popover al abrir y atrapado con Tab (SPEC 08: modal="trap-focus").
      const dentro = () => popover.evaluate((el) => el.contains(document.activeElement));
      await expect.poll(dentro).toBe(true);
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press("Tab");
        // Poll: al dar la vuelta, la trampa de foco reubica el foco de forma asíncrona.
        await expect.soft.poll(dentro, { message: `Tab ${i + 1} no sale del popover`, timeout: 2000 }).toBe(true);
      }

      // 2. Cerrar con Esc: el foco vuelve al botón.
      await page.keyboard.press("Escape");
      await expect(popover).toBeHidden();
      await expect.soft(boton).toBeFocused();

      // 3. Reabrir y cerrar con clic fuera.
      await boton.click();
      await expect(popover).toBeVisible();
      await page.mouse.click(100, 600);
      await expect(popover).toBeHidden();

      // 4. Reabrir de nuevo.
      await boton.click();
      await expect(popover).toBeVisible();
      await expect.poll(dentro).toBe(true);

      // No se envió ningún formulario: 0 llamadas a auth.
      expect(bloqueadas).toHaveLength(0);
    });
  });

  test.describe("móvil 390x844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("A3 Login en popover del header (móvil)", async ({ page }) => {
      const bloqueadas = await bloquearAuth(page);
      await page.goto("/");

      // 1. El icono de cuenta abre una vista usable (SPEC 08: en móvil lleva a /login).
      const cuenta = page.getByRole("link", { name: "Iniciar sesión" }).first();
      await expect(cuenta).toBeVisible();
      await cuenta.click();
      await expect(page).toHaveURL(/\/login/);

      const correo = page.getByLabel(/correo/i).first();
      const clave = page.locator('input[type="password"]').first();
      await expect(correo).toBeVisible();
      await expect(clave).toBeVisible();
      const ancho = await page.evaluate(() => window.innerWidth);
      for (const campo of [correo, clave]) {
        const box = (await campo.boundingBox())!;
        expect.soft(box.x).toBeGreaterThanOrEqual(0);
        expect.soft(box.x + box.width, "campo dentro del viewport").toBeLessThanOrEqual(ancho);
      }

      expect(bloqueadas).toHaveLength(0);
    });
  });
});
