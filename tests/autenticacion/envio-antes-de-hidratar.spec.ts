// Los formularios con datos personales no deben ponerlos en la URL si se envían antes de que cargue el JavaScript.
import { expect, test, type Page } from "@playwright/test";

const casos: { ruta: string; campos: Record<string, string> }[] = [
  { ruta: "/login", campos: { email: "e2e@example.com", password: "Dummy-Pass-123" } },
  { ruta: "/registro", campos: { full_name: "E2E Prueba", email: "e2e@example.com", password: "Dummy-Pass-123", phone: "5500000000" } },
  { ruta: "/recuperar", campos: { email: "e2e@example.com" } },
  { ruta: "/pedido", campos: { number: "1", contact: "e2e@example.com" } },
];

async function enviarSinHidratar(page: Page, ruta: string, campos: Record<string, string>) {
  // Sin los scripts de Next la página se queda como llegó del servidor.
  await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
  await page.goto(ruta, { waitUntil: "domcontentloaded" });
  const form = page.locator("main form");
  for (const [name, value] of Object.entries(campos)) await form.locator(`[name="${name}"]`).fill(value);

  await expect(form.locator('button[type="submit"]')).toBeDisabled();
  // Aun si algo lo enviara, el método evita la URL. La petición se corta: solo importa cómo sale.
  const envio = page.waitForRequest((r) => r.isNavigationRequest());
  await page.route(`**${ruta}`, (route) => route.abort());
  await form.evaluate((el: HTMLFormElement) => el.submit());
  const peticion = await envio;
  expect(peticion.method()).toBe("POST");
  expect(new URL(peticion.url()).search).toBe("");
}

test.describe("Autenticacion", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const { ruta, campos } of casos) {
    test(`Enviar ${ruta} antes de hidratar no expone datos en la URL`, async ({ page }) => {
      await enviarSinHidratar(page, ruta, campos);
    });
  }
});

// Con la sesión de prueba; la petición nunca llega a la API, así que no crea recetas.
test("Enviar /cuenta/recetas antes de hidratar no expone la graduacion en la URL", async ({ page }) => {
  await enviarSinHidratar(page, "/cuenta/recetas", { od_sphere: "-2.50", os_sphere: "-2.25", doctor_name: "E2E Prueba" });
});
