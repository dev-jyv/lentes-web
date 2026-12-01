// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Anónimo: con sesión, /login y /registro redirigen a /cuenta.
test.use({ storageState: { cookies: [], origins: [] } });

const viewports = [
  { name: "escritorio 1440x900", size: { width: 1440, height: 900 }, desktop: true },
  { name: "móvil 390x844", size: { width: 390, height: 844 }, desktop: false },
];

// Bloquea y cuenta cualquier llamada a Supabase auth: el test solo prueba validación de cliente.
async function bloquearSupabase(page: Page) {
  const calls: string[] = [];
  await page.route("**/auth/v1/**", (route) => {
    calls.push(route.request().url());
    return route.abort();
  });
  return calls;
}

const sinScrollHorizontal = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// Descripción corta del elemento activo (id, nombre accesible o texto) y su indicador de foco.
const activo = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    const label = el.getAttribute("aria-label") ?? (el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : null) ?? el.textContent?.trim() ?? el.tagName;
    return {
      tag: el.tagName,
      label: label ?? "",
      outline: cs.outlineStyle !== "none" && cs.outlineWidth !== "0px",
      shadow: cs.boxShadow !== "none",
    };
  });

for (const vp of viewports) {
  test.describe(`Autenticacion - ${vp.name}`, () => {
    test.use({ viewport: vp.size });

    test(`A1 Login y registro (${vp.name})`, async ({ page }) => {
      const supabase = await bloquearSupabase(page);
      const main = page.getByRole("main");

      // 1. Abrir /login y /registro; alternar Iniciar sesión / Soy nuevo.
      await page.goto("/login");
      const tabs = main.getByRole("tablist", { name: "Acceso o registro" });
      await expect.soft(tabs).toBeVisible();
      await expect.soft(tabs.getByRole("tab", { name: "Iniciar sesión" })).toHaveAttribute("aria-selected", "true");
      await expect.soft(tabs.getByRole("tab", { name: "Soy nuevo" })).toBeVisible();
      await expect.soft(main.getByRole("button", { name: "Continuar con Google" })).toBeVisible();
      await expect.soft(main.getByLabel("Correo")).toBeVisible();
      await expect.soft(main.getByLabel("Contraseña", { exact: true })).toBeVisible();
      await expect.soft(main.getByRole("button", { name: "Mostrar contraseña" })).toBeVisible();
      await expect.soft(main.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toBeVisible();
      await expect.soft(main.getByRole("button", { name: "Iniciar sesión", exact: true }).last()).toBeVisible();
      // Turnstile: se comprueba su contenedor (hay site key), sin depender de que se resuelva.
      await expect.soft(main.locator("form div.min-h-\\[72px\\]")).toHaveCount(1);
      // Panel de beneficios: solo escritorio.
      const panel = page.getByText("Tu receta, tus pedidos y tu próxima compra en un solo lugar.");
      if (vp.desktop) await expect.soft(panel).toBeVisible();
      else await expect.soft(panel).toBeHidden();
      expect.soft(await sinScrollHorizontal(page), "login sin scroll horizontal").toBe(true);

      const tituloLogin = await page.title();
      const h1Login = await page.getByRole("heading", { level: 1 }).innerText();

      // Alternar a "Soy nuevo": cambia el formulario y la URL.
      await tabs.getByRole("tab", { name: "Soy nuevo" }).click();
      await expect.soft(page).toHaveURL(/\/registro$/);
      await expect.soft(main.getByLabel("Nombre completo*")).toBeVisible();
      await expect.soft(main.getByLabel("Correo*")).toBeVisible();
      await expect.soft(main.getByLabel("Contraseña*")).toBeVisible();
      await expect.soft(main.getByRole("button", { name: "Mostrar contraseña" })).toBeVisible();
      await expect.soft(main.getByRole("button", { name: "Continuar con Google" })).toBeVisible();
      await expect.soft(main.getByRole("button", { name: "Crear cuenta", exact: true })).toBeVisible();
      await expect.soft(main.locator("form div.min-h-\\[72px\\]")).toHaveCount(1);
      expect.soft(await sinScrollHorizontal(page), "registro sin scroll horizontal").toBe(true);

      // El título de la pestaña del navegador refleja la pestaña activa.
      await expect.soft(page).not.toHaveTitle(tituloLogin);
      await expect.soft(page).toHaveTitle(/Crear cuenta/);
      // HAL-05: /registro repite el h1 "Accede a tu cuenta"; debería distinguirse del de login.
      expect.soft(await page.getByRole("heading", { level: 1 }).innerText(), "h1 de registro distinto al de login").not.toBe(h1Login);

      // Cargar /registro directo y volver a Iniciar sesión.
      await page.goto("/registro");
      await expect.soft(page.getByRole("tab", { name: "Soy nuevo" })).toHaveAttribute("aria-selected", "true");
      await expect.soft(page).toHaveTitle(/Crear cuenta/);
      await page.getByRole("tab", { name: "Iniciar sesión" }).click();
      await expect.soft(page).toHaveURL(/\/login$/);
      await expect.soft(page).toHaveTitle(tituloLogin);

      // 2. Enviar el formulario de login vacío y con correo mal formado.
      await page.goto("/login");
      const enviar = main.getByRole("button", { name: "Iniciar sesión", exact: true }).last();
      await enviar.click();
      await expect.soft(main.getByText("Correo no válido")).toBeVisible();
      await expect.soft(main.getByText("Requerido")).toBeVisible();
      await expect.soft(enviar).toBeEnabled();

      // Correo mal formado que el navegador acepta (a@b) pero zod rechaza.
      await main.getByLabel("Correo").fill("a@b");
      await main.getByLabel("Contraseña", { exact: true }).fill("x");
      await enviar.click();
      await expect.soft(main.getByText("Correo no válido")).toBeVisible();
      await expect.soft(main.getByLabel("Correo")).toHaveAttribute("aria-invalid", "true");
      await expect.soft(enviar).toBeEnabled();

      // Correo sin arroba: validación nativa o mensaje de zod, pero nunca se envía.
      await main.getByLabel("Correo").fill("correo-mal");
      await enviar.click();
      const rechazado = await main.getByLabel("Correo").evaluate((el: HTMLInputElement) => el.validity.typeMismatch);
      const mensaje = await main.getByText("Correo no válido").isVisible();
      expect.soft(rechazado || mensaje, "correo mal formado rechazado en cliente").toBe(true);
      await expect.soft(enviar).toBeEnabled();

      // Registro vacío: errores por campo.
      await page.goto("/registro");
      const crear = main.getByRole("button", { name: "Crear cuenta", exact: true });
      await crear.click();
      await expect.soft(main.getByText("Requerido")).toBeVisible();
      await expect.soft(main.getByText("Correo no válido")).toBeVisible();
      await expect.soft(main.getByText("Mínimo 8 caracteres")).toBeVisible();
      await expect.soft(crear).toBeEnabled();

      // 3. Tab por todo el formulario: orden lógico y foco visible.
      await page.goto("/login");
      await main.getByRole("tab", { name: "Iniciar sesión" }).focus();
      const visitados: string[] = [];
      for (let i = 0; i < 12; i++) {
        await page.keyboard.press("Tab");
        const a = await activo(page);
        // Solo se evalúan controles: el widget de Turnstile (iframe) y su contenedor
        // (DIV/BODY que recibe el foco al salir del iframe) no son controles de la tienda.
        if (!["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA"].includes(a.tag)) continue;
        expect.soft(a.outline || a.shadow, `foco visible en <${a.tag}> "${a.label}"`).toBe(true);
        visitados.push(a.label);
        if (a.label === "Iniciar sesión" && a.tag === "BUTTON") break;
      }
      const pos = (n: string) => visitados.indexOf(n);
      expect.soft(visitados).toEqual(expect.arrayContaining(["Continuar con Google", "Correo", "Mostrar contraseña", "¿Olvidaste tu contraseña?"]));
      expect.soft(pos("Continuar con Google")).toBeLessThan(pos("Correo"));
      expect.soft(pos("Correo")).toBeLessThan(pos("Contraseña"));
      expect.soft(pos("Contraseña")).toBeLessThan(pos("Mostrar contraseña"));
      expect.soft(pos("Mostrar contraseña")).toBeLessThan(pos("¿Olvidaste tu contraseña?"));
      expect.soft(visitados[visitados.length - 1]).toBe("Iniciar sesión");

      // El ojo tiene nombre accesible y alterna el campo.
      const ojo = main.getByRole("button", { name: "Mostrar contraseña" });
      await ojo.focus();
      await page.keyboard.press("Enter");
      await expect.soft(ojo).toHaveAttribute("aria-pressed", "true");
      await expect.soft(main.getByLabel("Contraseña", { exact: true })).toHaveAttribute("type", "text");

      // Ninguna llamada a Supabase auth durante toda la prueba.
      expect(supabase, "llamadas a Supabase auth").toHaveLength(0);
    });
  });
}
