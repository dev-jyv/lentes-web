import { expect, test, type Page } from "@playwright/test";
import {
  cartOf, FRAME_HREF, fillSpheres, guestToRx, insidePhNoCapture, keepRxOpen, lensCart, micasItem, mockGuestApi, payAndLeave,
  PNG_1X1, R2_KEY, rxHeader, rxPanel,
} from "./mocks";

// SPEC 29 como invitado. Carrito, subida de la foto y POST /v1/checkout/guest simulados (ver mocks.ts); Identificación y
// Envío se siembran en el borrador de la pestaña para abrir directo en el paso de receta.
test.use({ storageState: { cookies: [], origins: [] } });

const continuar = (page: Page) => page.getByRole("button", { name: "Continuar", exact: true });
const usar = (page: Page) => rxPanel(page).getByRole("button", { name: "Usar esta receta" });
// Con el borrador sembrado el paso abre por defecto y, al usar la receta, salta a Pago (BUG reportado): se reabre.
const ready = (page: Page) => keepRxOpen(page, rxPanel(page).getByText(/^Receta lista:/));

test.describe("SPEC 29: checkout de invitado con lentes de contacto", () => {
  test("se paga eligiendo Continuar sin receta y el POST lleva prescription_upload null", async ({ page }) => {
    const { sent, upload } = await mockGuestApi(page, { cart: lensCart() });
    await page.goto("/checkout");
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    await expect(rxHeader(page)).toContainText("Receta (opcional)");
    const panel = rxPanel(page);
    await expect(panel.getByRole("group", { name: "Receta de lentes de contacto (opcional)" })).toBeVisible();
    await expect(panel.getByText("Si quieres, adjunta tu receta: la foto, los valores o ambos.", { exact: false })).toBeVisible();
    await expect(continuar(page)).toBeDisabled();
    // Privacidad: el paso de receta está dentro de ph-no-capture.
    await expect(insidePhNoCapture(panel)).not.toHaveCount(0);

    await page.getByRole("button", { name: "Continuar sin receta" }).click();
    await expect(page.locator("#step-payment-header")).toHaveAttribute("aria-expanded", "true");
    await expect(rxHeader(page)).toContainText("Cambiar");
    await payAndLeave(page);
    expect(sent.checkout).toHaveLength(1);
    expect(sent.checkout[0]).toMatchObject({ prescription_upload: null, glasses_prescription_upload: null });
    expect(upload.url).toBe(0);
  });

  test("adjunta una receta solo con valores y el POST la lleva sin foto", async ({ page }) => {
    const { sent, upload } = await mockGuestApi(page, { cart: lensCart() });
    await page.goto("/checkout");
    const panel = rxPanel(page);
    await fillSpheres(panel, "-2.00", "-2.25");
    await usar(page).click();
    await ready(page);
    await expect(panel.getByText("Receta lista: OD -2.00 · OI -2.25", { exact: true })).toBeVisible();
    expect(upload.url).toBe(0);

    // Privacidad: los valores nunca van a sessionStorage (se revisan todas las claves).
    await expectNoRxInSessionStorage(page, ["-2.25", "od_sphere", "os_sphere", "prescription"]);

    await continuar(page).click();
    await payAndLeave(page);
    const body = sent.checkout[0];
    expect(body).toMatchObject({ prescription_upload: { od_sphere: -2, os_sphere: -2.25, r2_key: null }, glasses_prescription_upload: null });
    expect(body.prescription_upload).not.toHaveProperty("doctor_name");
  });

  test("adjunta una receta solo con foto: sube con la URL de invitado y el POST lleva r2_key sin valores", async ({ page }) => {
    const { sent, upload } = await mockGuestApi(page, { cart: lensCart() });
    await page.goto("/checkout");
    const panel = rxPanel(page);
    await panel.getByLabel("Foto o PDF de tu receta").setInputFiles(PNG_1X1);
    await usar(page).click();
    await ready(page);
    await expect(panel.getByText("Receta lista: con foto", { exact: true })).toBeVisible();
    expect(upload).toEqual({ url: 1, put: 1 });
    await expectNoRxInSessionStorage(page, [R2_KEY, "receta.png", "r2_key"]);

    await continuar(page).click();
    await payAndLeave(page);
    const lens = sent.checkout[0].prescription_upload as Record<string, unknown>;
    expect(lens).toMatchObject({ r2_key: R2_KEY });
    expect(lens).not.toHaveProperty("od_sphere");
    expect(lens).not.toHaveProperty("os_sphere");
  });

  test("adjunta una receta con valores y foto; Cambiar vuelve al formulario", async ({ page }) => {
    // Recorrido completo de un invitado nuevo: el paso de receta se abre al continuar desde Envío y no se colapsa solo.
    const { sent, upload } = await mockGuestApi(page, { cart: lensCart(), seedDraft: false });
    await page.goto("/checkout");
    await guestToRx(page);
    const panel = rxPanel(page);
    await fillSpheres(panel, "-1.00", "-1.50");
    await panel.getByLabel("Foto o PDF de tu receta").setInputFiles(PNG_1X1);
    await usar(page).click();
    const lista = panel.getByText("Receta lista: OD -1.00 · OI -1.50 · con foto", { exact: true });
    await expect(lista).toBeVisible();
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    await expect(panel.getByRole("button", { name: "Cambiar" })).toBeVisible();
    expect(upload.put).toBe(1);

    // Cambiar regresa al formulario con los valores capturados; usarla de nuevo (sin foto) actualiza el resumen.
    await panel.getByRole("button", { name: "Cambiar" }).click();
    await expect(continuar(page)).toBeDisabled();
    await expect(panel.getByRole("group", { name: "Ojo izquierdo (OI)" }).getByRole("textbox", { name: "Poder (esfera)" }))
      .toHaveValue("-1.5");
    await panel.getByLabel("Foto o PDF de tu receta").setInputFiles(PNG_1X1);
    await usar(page).click();
    await expect(lista).toBeVisible();
    await expectNoRxInSessionStorage(page, [R2_KEY, "-1.5", "od_sphere"]);

    await continuar(page).click();
    await payAndLeave(page);
    expect(sent.checkout[0]).toMatchObject({ prescription_upload: { od_sphere: -1, os_sphere: -1.5, r2_key: R2_KEY } });
  });

  test("sin foto ni esferas no se usa la receta y un 422 al pagar vuelve al paso con su detail", async ({ page }) => {
    const detail = "E2E: la receta necesita la foto o la esfera de cada ojo.";
    const { sent, upload } = await mockGuestApi(page, { cart: lensCart(), checkout: [{ status: 422, detail }] });
    await page.goto("/checkout");
    const panel = rxPanel(page);

    // Cliente: ni foto ni esferas (ni una sola esfera) no se usa.
    await usar(page).click();
    await expect(panel.getByRole("alert")).toHaveText("Agrega la foto de tu receta o la esfera de cada ojo.");
    await panel.getByRole("group", { name: "Ojo derecho (OD)" }).getByRole("textbox", { name: "Poder (esfera)" }).fill("-3.00");
    await usar(page).click();
    await expect(panel.getByRole("alert")).toHaveText("Agrega la foto de tu receta o la esfera de cada ojo.");
    await expect(continuar(page)).toBeDisabled();
    expect(upload.url).toBe(0);

    // API: un 422 al pagar regresa al paso de receta con el detail y la receta por capturar de nuevo.
    await fillSpheres(panel, "-3.00", "-3.25");
    await usar(page).click();
    await ready(page);
    await continuar(page).click();
    await page.getByRole("button", { name: "Pagar con Mercado Pago" }).click();
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    await expect(panel.getByRole("alert").filter({ hasText: detail })).toBeVisible();
    await expect(usar(page)).toBeVisible();
    expect(sent.checkout).toHaveLength(1);
    expect(sent.checkout[0]).toMatchObject({ prescription_upload: { od_sphere: -3, os_sphere: -3.25 } });
  });
});

test.describe("SPEC 29: checkout de invitado con micas", () => {
  test("exige esferas y DP (no la foto), el POST lleva la graduación y un 422 vuelve al paso", async ({ page }) => {
    const detail = "E2E: tus micas requieren la graduación de cada ojo y la distancia pupilar.";
    const { sent, upload } = await mockGuestApi(page, { cart: cartOf(micasItem), checkout: [{ status: 422, detail }, { status: 201 }] });
    await page.goto("/checkout");
    const panel = rxPanel(page);
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    await expect(rxHeader(page)).not.toContainText("opcional");
    await expect(panel.getByRole("group", { name: "Receta de armazones" })).toBeVisible();
    await expect(panel.getByRole("link", { name: "vuelve a configurar tus micas" })).toHaveAttribute("href", FRAME_HREF);
    await expect(page.getByRole("button", { name: "Continuar sin receta" })).toHaveCount(0);
    await expect(continuar(page)).toBeDisabled();

    // Sin esferas ni DP: errores de campo; con foto pero sin graduación tampoco basta.
    const dp = panel.getByLabel("Distancia pupilar en mm", { exact: true });
    await panel.getByLabel("Foto o PDF de tu receta").setInputFiles(PNG_1X1);
    await usar(page).click();
    await expect(panel.getByRole("group", { name: "Ojo derecho (OD)" }).getByRole("textbox", { name: "Poder (esfera)" }))
      .toHaveAttribute("aria-invalid", "true");
    await expect(dp).toHaveAttribute("aria-invalid", "true");
    expect(upload.url).toBe(0);

    // Esferas y DP sin foto: lista.
    await panel.getByLabel("Foto o PDF de tu receta").setInputFiles([]);
    await fillSpheres(panel, "-2.00", "-2.25");
    await dp.fill("63.5");
    await usar(page).click();
    await ready(page);
    await expect(panel.getByText("Receta lista: OD -2.00 · OI -2.25 · DP 63.5 mm", { exact: true })).toBeVisible();
    await expectNoRxInSessionStorage(page, ["63.5", "-2.25", "pd_mm"]);
    await continuar(page).click();

    // 422 al pagar: vuelve al paso de receta con el detail y pide capturarla de nuevo.
    await page.getByRole("button", { name: "Pagar con Mercado Pago" }).click();
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    await expect(panel.getByRole("alert").filter({ hasText: detail })).toBeVisible();
    await expect(continuar(page)).toBeDisabled();
    expect(sent.checkout[0]).toMatchObject({
      prescription_upload: null,
      glasses_prescription_upload: { od_sphere: -2, os_sphere: -2.25, pd_mm: 63.5, r2_key: null },
    });

    await fillSpheres(panel, "-2.00", "-2.25");
    await dp.fill("63.5");
    await usar(page).click();
    await continuar(page).click();
    await payAndLeave(page);
    expect(sent.checkout).toHaveLength(2);
  });
});

// Revisa todas las claves y valores de sessionStorage: la receta del invitado vive solo en el estado del componente.
async function expectNoRxInSessionStorage(page: Page, needles: string[]) {
  const dump = await page.evaluate(() => {
    const out: Record<string, string> = {};
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i)!;
      out[k] = sessionStorage.getItem(k) ?? "";
    }
    return out;
  });
  const text = JSON.stringify(dump);
  for (const n of needles) expect(text, `sessionStorage no debe contener ${n}`).not.toContain(n);
}
