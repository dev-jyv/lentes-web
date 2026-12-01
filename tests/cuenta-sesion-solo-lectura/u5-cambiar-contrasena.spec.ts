// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

test.describe("Cuenta (SESION, solo lectura)", () => {
  test("U5 Cambiar contrasena", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // PELIGRO: la cuenta es real. Se aborta y cuenta toda escritura (updateUser de Supabase y mutaciones a /v1/).
    let bloqueadas = 0;
    const escritura = ["POST", "PATCH", "PUT", "DELETE"];
    await page.route("**/auth/v1/user**", (route) => {
      if (!escritura.includes(route.request().method())) return route.continue();
      bloqueadas++;
      return route.abort();
    });
    await page.route(/\/v1\//, (route) => {
      const req = route.request();
      if (!escritura.includes(req.method()) || new URL(req.url()).pathname.includes("/auth/v1/user")) return route.fallback();
      bloqueadas++;
      return route.abort();
    });

    // 1. Precondicion: SESION. Abrir /cuenta/contrasena
    await page.goto("/cuenta/contrasena");
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1, name: "Nueva contraseña" })).toBeVisible();
    const campo = main.getByLabel("Nueva contraseña");
    const guardar = main.getByRole("button", { name: "Guardar", exact: true });

    // Requisitos de contraseña visibles ANTES de escribir (longitud mínima)
    await expect.soft(main.getByText(/m[ií]nimo\s+8|8\s+caracteres/i), "requisito de longitud visible antes de escribir").toBeVisible();

    // Titulo de pestana especifico (no el generico del sitio)
    // HAL-10: el <title> es el generico "Pupila - Armazones y lentes de contacto"
    const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    expect.soft(sinAcentos(await page.title()), "el titulo debe mencionar contraseña").toContain("contrasena");

    // Validacion con campo vacio: error en espanol, sin enviar
    await guardar.click();
    await expect(main.getByText("Requerido").or(main.getByText("Mínimo 8 caracteres"))).toBeVisible();
    await expect(campo).toHaveAttribute("aria-invalid", "true");

    // Contraseña invalida (corta, nunca una valida): error de longitud minima en espanol
    await campo.fill("abc");
    await guardar.click();
    await expect(main.getByText("Mínimo 8 caracteres")).toBeVisible();
    await expect(campo).toHaveAttribute("aria-invalid", "true");

    // Sigue en la pagina y no se envio ningun cambio
    await expect(page).toHaveURL(/\/cuenta\/contrasena$/);
    expect(bloqueadas, "no debe haber escrituras a Supabase ni a /v1/").toBe(0);
  });
});
