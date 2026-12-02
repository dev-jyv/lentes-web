import { expect, test } from "@playwright/test";
import { signInTestUser } from "../support/api";

// Recuperar contraseña manda el token de Turnstile (Supabase lo exige). La respuesta de Supabase se simula.
test.use({ storageState: { cookies: [], origins: [] } });

// Turnstile no se resuelve en un navegador automatizado y, sin token, el formulario no llega a Supabase.
// Se simula el script de Cloudflare para que entregue un token falso de inmediato, y se espera a tenerlo antes de enviar.
async function submit(page: import("@playwright/test").Page) {
  await page.route("https://challenges.cloudflare.com/**", (r) => r.fulfill({
    status: 200, contentType: "application/javascript",
    body: `window.turnstile = {
      render: function (_el, opts) { setTimeout(function () { opts.callback("e2e-fake-token"); window.__e2eTurnstile = true; }, 0); return "e2e-widget"; },
      reset: function () {}, remove: function () {}
    };`,
  }));
  await page.goto("/recuperar");
  await page.waitForFunction(() => (window as unknown as { __e2eTurnstile?: boolean }).__e2eTurnstile === true);
  await page.getByRole("main").getByLabel("Correo").fill("alguien@correo.mx");
  await page.getByRole("main").getByRole("button", { name: "Enviar enlace" }).click();
}

test("muestra la respuesta neutra al enviar el enlace", async ({ page }) => {
  // Supabase simulado: no se envía ningún correo real.
  await page.route("**/auth/v1/recover**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
  await submit(page);
  await expect(page.getByRole("main").getByRole("status")).toHaveText("Si el correo existe, te enviamos un enlace para restablecer tu contraseña.");
});

test("si Supabase rechaza el captcha, pide completar la verificación", async ({ page }) => {
  let enviado = false;
  await page.route("**/auth/v1/recover**", (r) => {
    enviado = true;
    return r.fulfill({ status: 400, contentType: "application/json",
      body: JSON.stringify({ code: 400, error_code: "captcha_failed", msg: "captcha protection: request disallowed" }) });
  });
  await submit(page);
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Completa la verificación.");
  // El aviso debe venir del rechazo de Supabase, no de que faltara el token local.
  expect(enviado).toBe(true);
});

// El enlace del correo abre sesión y lleva a /cuenta/contrasena. La sesión sale de un enlace de recuperación real
// (API de administración); el envío del correo no se automatiza porque el formulario exige Turnstile.
// Guardar la contraseña se simula: la cuenta de prueba es real y su contraseña no debe cambiar.
test("con el enlace de recuperación se guarda una contraseña nueva", async ({ page, baseURL }) => {
  test.skip(!process.env.SUPABASE_SECRET_KEY, "Define SUPABASE_SECRET_KEY");
  const { session, cookies } = await signInTestUser("recovery");
  await page.context().addCookies(cookies.map((c) => ({ ...c, url: baseURL! })));
  let sent: { password?: string } | undefined;
  await page.route("**/auth/v1/user**", (r) => {
    if (r.request().method() !== "PUT") return r.continue();
    sent = r.request().postDataJSON();
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session.user) });
  });

  await page.goto("/cuenta/contrasena");
  await expect(page.getByRole("heading", { name: "Nueva contraseña" })).toBeVisible();
  await page.getByRole("main").getByLabel("Nueva contraseña").fill("Lentes-Prueba-2026!");
  await page.getByRole("main").getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page).toHaveURL(/\/cuenta$/);
  expect(sent?.password).toBe("Lentes-Prueba-2026!");
});

test("sin sesión, /cuenta/contrasena pide iniciar sesión", async ({ page }) => {
  await page.goto("/cuenta/contrasena");
  await expect(page).toHaveURL(/\/login\?next=%2Fcuenta%2Fcontrasena$/);
});
