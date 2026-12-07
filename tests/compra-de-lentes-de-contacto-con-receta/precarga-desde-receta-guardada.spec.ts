// spec: specs/SPEC-30-precarga-y-ayudas-de-graduacion.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Precarga de la graduación desde la receta guardada (SPEC 30). GET /me/prescriptions se simula con page.route:
// no se leen ni se escriben las recetas reales. No se agrega nada al carrito.
const LENS = process.env.E2E_LENS_SLUG;
const apiUrl = () => (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080/v1").replace(/\/$/, "");
const PRESCRIPTIONS = /\/v1\/me\/prescriptions(\?.*)?$/;

const fmtSigned = (n: number) => (n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));

const rx = (id: string, doctor: string, od: number, os: number, createdAt: string) => ({
  id,
  kind: "contact_lens",
  status: "approved",
  created_at: createdAt,
  reject_reason: null,
  file_url: null,
  od_sphere: od,
  od_cylinder: null,
  od_axis: null,
  od_addition: null,
  os_sphere: os,
  os_cylinder: null,
  os_axis: null,
  os_addition: null,
  issued_at: createdAt.slice(0, 10),
  expires_at: "2099-01-01",
  doctor_name: doctor,
  doctor_license: null,
  pd_mm: null,
});

async function mockPrescriptions(page: Page, items: object[], delayMs = 0) {
  const origin = new URL(process.env.BASE_URL ?? "http://localhost:3000").origin;
  const cors = {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "authorization, content-type, x-cart-token",
    "access-control-allow-methods": "GET, POST, OPTIONS",
  };
  await page.route(PRESCRIPTIONS, async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    await route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ items }) });
  });
}

test.describe("Precarga de la graduación desde la receta guardada", () => {
  test("Precarga por ojo, ojos iguales, valor fuera de rango y cambio de receta", async ({ page, request }) => {
    test.skip(!LENS, "Falta E2E_LENS_SLUG");
    const product = await (await request.get(`${apiUrl()}/products/${LENS}`)).json() as { options: { spheres: number[] } };
    const spheres = product.options.spheres;
    test.skip(spheres.length < 3, "El lente tiene menos de tres esferas");
    const [s0, s1, s2] = spheres;
    const fuera = 30.25;
    test.skip(spheres.includes(fuera), "El lente maneja la esfera de prueba fuera de rango");

    // La más reciente (por ojo) se precarga sola; las otras se eligen en el selector.
    await mockPrescriptions(page, [
      rx("e2e-rx-iguales", "Dr. E2E Iguales", s2, s2, "2026-09-01T10:00:00Z"),
      rx("e2e-rx-por-ojo", "Dra. E2E Por ojo", s0, s1, "2026-11-01T10:00:00Z"),
      rx("e2e-rx-fuera", "Dr. E2E Fuera", fuera, s0, "2026-08-01T10:00:00Z"),
    ]);

    await page.goto(`/lentes/${LENS}`);
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const esferaOd = main.getByRole("group", { name: "Ojo derecho (OD)" }).getByRole("combobox").first();
    const esferaOi = main.getByRole("group", { name: "Ojo izquierdo (OI)" }).getByRole("combobox").first();
    test.skip(await esferaOd.isDisabled(), "El lente no tiene existencias");

    const selector = main.getByLabel("Receta para precargar");
    const aviso = main.getByRole("status").filter({ hasText: /^Usamos tu receta del / });

    // 1. Por ojo: la receta más reciente se aplica sin tocar nada.
    await expect(selector).toHaveValue("e2e-rx-por-ojo");
    await expect(aviso).toHaveText("Usamos tu receta del 1 de noviembre de 2026.");
    await expect(esferaOd).toContainText(fmtSigned(s0));
    await expect(esferaOi).toContainText(fmtSigned(s1));

    // 2. Receta con ambos ojos iguales: los dos bloques quedan con la misma esfera (no hay modo de un bloque).
    await selector.selectOption("e2e-rx-iguales");
    await expect(aviso).toHaveText("Usamos tu receta del 1 de septiembre de 2026.");
    await expect(esferaOd).toContainText(fmtSigned(s2));
    await expect(esferaOi).toContainText(fmtSigned(s2));
    await expect(main.getByRole("group", { name: "Ojo derecho (OD)" })).toBeVisible();
    await expect(main.getByRole("group", { name: "Ojo izquierdo (OI)" })).toBeVisible();

    // 3. Valor que el producto no ofrece: el campo queda vacío y se avisa; el otro ojo sí se precarga.
    await selector.selectOption("e2e-rx-fuera");
    await expect(main.getByText(`Tu receta tiene Poder (esfera) OD ${fmtSigned(fuera)}, que este producto no maneja.`)).toBeVisible();
    await expect(esferaOd).toContainText("Elige");
    await expect(esferaOi).toContainText(fmtSigned(s0));

    // 4. "No usar receta" vacía los campos y quita el aviso.
    await selector.selectOption("none");
    await expect(aviso).toHaveCount(0);
    await expect(main.getByText(/que este producto no maneja/)).toHaveCount(0);
    await expect(esferaOd).toContainText("Elige");
    await expect(esferaOi).toContainText("Elige");

    // 5. Lo precargado se puede cambiar: volver a una receta y elegir otra esfera a mano.
    await selector.selectOption("e2e-rx-por-ojo");
    await expect(esferaOd).toContainText(fmtSigned(s0));
    await esferaOd.click();
    await page.getByRole("option", { name: fmtSigned(s2), exact: true }).click();
    await expect(esferaOd).toContainText(fmtSigned(s2));
    await expect(esferaOi).toContainText(fmtSigned(s1));
  });

  test("Si la lista tarda y el cliente ya eligió, la precarga no pisa lo que eligió", async ({ page, request }) => {
    test.skip(!LENS, "Falta E2E_LENS_SLUG");
    const product = await (await request.get(`${apiUrl()}/products/${LENS}`)).json() as { options: { spheres: number[] } };
    const [s0, s1] = product.options.spheres;
    test.skip(s1 == null, "El lente tiene una sola esfera");
    const pedida = page.waitForRequest((r) => PRESCRIPTIONS.test(r.url()) && r.method() === "GET");
    const respondida = page.waitForResponse((r) => PRESCRIPTIONS.test(r.url()) && r.request().method() === "GET");
    await mockPrescriptions(page, [rx("e2e-rx-tarde", "Dra. E2E Tarde", s0, s0, "2026-11-01T10:00:00Z")], 4_000);

    await page.goto(`/lentes/${LENS}`);
    const main = page.getByRole("main");
    const esferaOd = main.getByRole("group", { name: "Ojo derecho (OD)" }).getByRole("combobox").first();
    const esferaOi = main.getByRole("group", { name: "Ojo izquierdo (OI)" }).getByRole("combobox").first();
    test.skip(await esferaOd.isDisabled(), "El lente no tiene existencias");

    // El cliente elige antes de que llegue la lista (mientras la API simulada sigue esperando).
    await pedida;
    await expect(async () => {
      await esferaOd.click();
      await page.getByRole("option", { name: fmtSigned(s1), exact: true }).click({ timeout: 1_000 });
    }).toPass();
    await expect(esferaOd).toContainText(fmtSigned(s1));

    // Llega la lista: aparece el selector en "No usar receta" y no se pisa nada.
    await respondida;
    const selector = main.getByLabel("Receta para precargar");
    await expect(selector).toHaveValue("none");
    await expect(main.getByText(/^Usamos tu receta del /)).toHaveCount(0);
    await expect(esferaOd).toContainText(fmtSigned(s1));
    await expect(esferaOi).toContainText("Elige");

    // Elegir la receta después sí reemplaza los valores (edge case del spec).
    await selector.selectOption("e2e-rx-tarde");
    await expect(esferaOd).toContainText(fmtSigned(s0));
    await expect(esferaOi).toContainText(fmtSigned(s0));
  });

  test("Sin recetas usables con valores no hay selector de precarga", async ({ page }) => {
    test.skip(!LENS, "Falta E2E_LENS_SLUG");
    const vencida = { ...rx("e2e-rx-vencida", "Dr. E2E Vencida", -1, -1, "2026-11-01T10:00:00Z"), expires_at: "2020-01-01" };
    const rechazada = { ...rx("e2e-rx-rechazada", "Dr. E2E Rechazada", -1, -1, "2026-11-02T10:00:00Z"), status: "rejected" };
    const micas = { ...rx("e2e-rx-micas", "Dr. E2E Micas", -1, -1, "2026-11-03T10:00:00Z"), kind: "glasses" };
    await mockPrescriptions(page, [vencida, rechazada, micas]);

    const pedida = page.waitForRequest((r) => PRESCRIPTIONS.test(r.url()) && r.method() === "GET");
    await page.goto(`/lentes/${LENS}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await pedida;
    await expect(page.getByLabel("Receta para precargar")).toHaveCount(0);
    await expect(page.getByText(/^Usamos tu receta del /)).toHaveCount(0);
  });
});

test.describe("Precarga de la graduación sin sesión", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("Sin sesión no se consultan las recetas ni hay precarga", async ({ page }) => {
    test.skip(!LENS, "Falta E2E_LENS_SLUG");
    const llamadas: string[] = [];
    page.on("request", (r) => {
      if (PRESCRIPTIONS.test(r.url())) llamadas.push(r.url());
    });

    await page.goto(`/lentes/${LENS}`);
    const main = page.getByRole("main");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(main.getByRole("group", { name: "Ojo derecho (OD)" })).toBeVisible();
    // Margen para que una consulta tardía, si la hubiera, alcance a salir.
    await page.waitForLoadState("networkidle");

    await expect(main.getByLabel("Receta para precargar")).toHaveCount(0);
    expect(llamadas).toEqual([]);
  });
});
