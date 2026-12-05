// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

// Precondición: ANÓNIMO.
test.use({ storageState: { cookies: [], origins: [] } });

const VIEWPORTS = [
  { name: "escritorio", width: 1440, height: 900 },
  { name: "móvil", width: 390, height: 844 },
];

// Bloquea y cuenta Supabase auth y cualquier POST a la API; nunca debe salir ninguno.
async function bloquearRed(page: Page) {
  const bloqueadas: string[] = [];
  await page.route("**/auth/v1/**", (r) => {
    bloqueadas.push(`${r.request().method()} ${r.request().url()}`);
    return r.abort();
  });
  await page.route(/\/v1\//, (r) => {
    if (r.request().method() === "POST") {
      bloqueadas.push(`${r.request().method()} ${r.request().url()}`);
      return r.abort();
    }
    return r.continue();
  });
  return bloqueadas;
}

test.describe("Autenticacion", () => {
  for (const vp of VIEWPORTS) {
    test(`A2 Recuperar contrasena (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const bloqueadas = await bloquearRed(page);

      // 1. Abrir /recuperar; enviar vacío y con correo inválido (sin enviar uno válido).
      // HAL-04 (hallazgo conocido): la página no alcanza networkidle en 30s; probablemente
      // es Turnstile o el HMR del dev server, no la app. Se mide con 15s y expect.soft.
      let alcanzoNetworkIdle = true;
      try {
        await page.goto("/recuperar", { waitUntil: "networkidle", timeout: 15000 });
      } catch {
        alcanzoNetworkIdle = false;
        await page.goto("/recuperar", { waitUntil: "domcontentloaded" });
      }
      expect.soft(alcanzoNetworkIdle, "HAL-04: /recuperar no alcanza networkidle en 15s").toBe(true);

      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { name: "Recuperar contraseña" })).toBeVisible();
      const correo = main.getByLabel("Correo");
      const enviar = main.getByRole("button", { name: "Enviar enlace" });
      const errorCorreo = page.locator("#email-error");

      // Envío vacío: error de zod en español.
      await enviar.click();
      await expect.soft(errorCorreo).toHaveText("Correo no válido");
      await expect.soft(correo).toHaveAttribute("aria-invalid", "true");

      // Correo con @ pero sin dominio válido: pasa la validación nativa, falla zod.
      await correo.fill("a@b");
      await enviar.click();
      await expect.soft(errorCorreo).toHaveText("Correo no válido");

      // Correo sin @: la validación nativa del navegador lo bloquea (typeMismatch).
      await correo.fill("correo-mal");
      await enviar.click();
      expect.soft(await correo.evaluate((el: HTMLInputElement) => el.validity.typeMismatch)).toBe(true);
      expect.soft(await correo.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);

      // Nunca se mostró la respuesta neutra de éxito ni hubo estado de red ocupada.
      await expect.soft(main.getByRole("status")).toHaveCount(0);
      await expect.soft(enviar).toBeEnabled();

      // 0 llamadas a Supabase auth o POST a la API.
      expect.soft(bloqueadas, `Llamadas bloqueadas: ${bloqueadas.join(", ")}`).toHaveLength(0);
    });
  }
});
