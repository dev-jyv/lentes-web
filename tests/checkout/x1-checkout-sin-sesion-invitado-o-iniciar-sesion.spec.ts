// spec: tests/checkout (plan X1)
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";
import { addFrameAnonymous } from "../support/api";

// ANÓNIMO con carrito anónimo real (API). Nunca se completan datos válidos ni se paga.
test.use({ storageState: { cookies: [], origins: [] } });

async function preparar(page: Page, baseURL: string) {
  test.skip(!process.env.E2E_FRAME_SLUG, "Define E2E_FRAME_SLUG");
  const token = await addFrameAnonymous(process.env.E2E_FRAME_SLUG!);
  await page.context().addCookies([{ name: "cart_token", value: token, url: baseURL }]);
  // Se aborta y cuenta cualquier POST a /checkout (cuenta o invitado): debe haber 0.
  const posts = { n: 0 };
  await page.route(/\/v1\/checkout(\/guest)?(\?.*)?$/, async (r) => {
    if (r.request().method() === "POST") {
      posts.n++;
      return r.abort();
    }
    return r.fallback();
  });
  return posts;
}

async function ejecutar(page: Page, baseURL: string) {
  const posts = await preparar(page, baseURL);

  // 1. Precondición: ANÓNIMO con carrito anónimo. Abrir /checkout.
  await page.goto("/checkout");
  const invitado = page.getByRole("button", { name: "Continuar como invitado" });
  // Acotado a main: el header también tiene un botón "Iniciar sesión" (popover).
  const login = page.getByRole("main").getByRole("button", { name: "Iniciar sesión" });
  await expect.soft(page.getByRole("heading", { name: "Compra como invitado" })).toBeVisible();
  await expect.soft(page.getByRole("heading", { name: "Ya tengo cuenta" })).toBeVisible();
  await expect.soft(invitado).toBeVisible();
  await expect.soft(login).toBeVisible();
  await expect.soft(page.getByText("Puedes crear tu cuenta después de pagar.")).toBeVisible();
  await expect.soft(page.getByText("Usa tus direcciones y recetas guardadas.")).toBeVisible();

  // Jerarquía visual distinta: estilos (fondo y borde) diferentes entre las dos opciones.
  const estilo = (b: ReturnType<Page["locator"]>) =>
    b.evaluate((el) => {
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, color: s.color, border: s.borderTopColor };
    });
  const a = await estilo(invitado);
  const b = await estilo(login);
  expect.soft(a.bg, "El fondo de los dos botones debe diferir").not.toBe(b.bg);
  expect.soft(a.color, "El color de texto de los botones debe diferir").not.toBe(b.color);

  // 2. Continuar como invitado y enviar el formulario vacío.
  await invitado.click();
  const email = page.getByLabel("Correo electrónico");
  const nombre = page.getByLabel("Nombre", { exact: true });
  const apellidos = page.getByLabel("Apellidos");
  const tel = page.getByLabel("Teléfono celular (10 dígitos)");
  const enviar = page.getByRole("button", { name: "Continuar al envío" });

  // Teclado apropiado en móvil para correo y teléfono.
  await expect.soft(email).toHaveAttribute("type", "email");
  expect.soft(await email.evaluate((el: HTMLInputElement) => el.type === "email" || el.inputMode === "email")).toBe(true);
  await expect.soft(tel).toHaveAttribute("type", "tel");
  // type="tel" ya abre el teclado numérico; se acepta también inputmode tel/numeric.
  await expect.soft(tel).toHaveAttribute("inputmode", /^(tel|numeric)$/);

  // Verifica que un campo tenga error en español, aria-invalid y aria-describedby al texto del error.
  const verificarError = async (campo: ReturnType<Page["locator"]>, texto: string | RegExp) => {
    await expect.soft(campo).toHaveAttribute("aria-invalid", "true");
    const ids = (await campo.getAttribute("aria-describedby")) ?? "";
    expect.soft(ids, "aria-describedby presente").not.toBe("");
    const desc = page.locator(`[id="${ids.split(" ")[0]}"]`);
    await expect.soft(desc).toBeVisible();
    await expect.soft(desc).toHaveText(texto);
  };

  await enviar.click();
  await verificarError(email, "Correo no válido");
  await verificarError(nombre, "Requerido");
  await verificarError(apellidos, "Requerido");
  await verificarError(tel, "10 dígitos");
  // Foco en el primer campo inválido.
  await expect.soft(email).toBeFocused();

  // Correo y teléfono inválidos (nombres con datos): solo errores en esos dos campos.
  await email.fill("no-es-un-correo");
  await nombre.fill("Ana");
  await apellidos.fill("López");
  await tel.fill("12345");
  await enviar.click();
  await verificarError(email, "Correo no válido");
  await verificarError(tel, "10 dígitos");
  await expect.soft(nombre).not.toHaveAttribute("aria-invalid", "true");
  await expect.soft(apellidos).not.toHaveAttribute("aria-invalid", "true");
  await expect.soft(email).toBeFocused();

  // Con solo el teléfono inválido, el foco va al teléfono.
  await email.fill("invalido@correo");
  await email.fill("");
  await email.fill("x@y.mx");
  await tel.fill("abc");
  await enviar.click();
  await verificarError(tel, "10 dígitos");
  await expect.soft(tel).toBeFocused();

  // Seguimos en Identificación y no se envió ningún checkout.
  await expect.soft(enviar).toBeVisible();
  expect.soft(posts.n, "No debe haberse enviado POST a /checkout").toBe(0);
}

test.describe("X1 Checkout sin sesion: invitado o iniciar sesion", () => {
  test.describe("escritorio 1440x900", () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test("X1 Checkout sin sesion: invitado o iniciar sesion", async ({ page, baseURL }) => {
      await ejecutar(page, baseURL!);
    });
  });

  test.describe("movil 390x844", () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    test("X1 Checkout sin sesion: invitado o iniciar sesion", async ({ page, baseURL }) => {
      await ejecutar(page, baseURL!);
      // En móvil las dos opciones siguen visibles sin desbordar horizontalmente.
      const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect.soft(desborda, "Sin scroll horizontal en móvil").toBe(false);
    });
  });
});
