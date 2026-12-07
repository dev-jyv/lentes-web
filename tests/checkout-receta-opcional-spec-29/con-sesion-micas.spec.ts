import { expect, test, type Page } from "@playwright/test";
import {
  cartOf, enabledContinue, FRAME_HREF, fillSpheres, keepRxOpen, lensItem, micasItem, mockSessionApi, payAndLeave, rx, rxHeader,
  rxPanel, stepHeader,
} from "./mocks";

// SPEC 29 con sesión y micas graduadas (lens_package.requires_prescription). Producción no tiene paquetes de micas que
// pidan receta, así que el carrito y la API se simulan (ver mocks.ts).

const continuar = (page: Page) => page.getByRole("button", { name: "Continuar", exact: true });
const glassesRx = (over: Parameters<typeof rx>[0]) => rx({ kind: "glasses", pd_mm: 63.5, ...over });

test.describe("SPEC 29: checkout con sesión y micas", () => {
  test("sin receta de armazones válida no se puede continuar; el formulario exige esferas y DP, no la foto", async ({ page }) => {
    const { sent } = await mockSessionApi(page, {
      cart: cartOf(micasItem),
      prescriptions: [
        // Sin DP no sirve para micas; la de lentes de contacto tampoco.
        glassesRx({ id: "e2e-rx-sin-dp", pd_mm: null, doctor_name: "Dr. E2E Sin DP" }),
        rx({ id: "e2e-rx-lc", doctor_name: "Dra. E2E Lentes" }),
      ],
      checkout: [{ status: 422, detail: "E2E: tus micas requieren la graduación de cada ojo y la distancia pupilar." }],
    });
    await page.goto("/checkout");

    // Con micas el paso no es opcional.
    await expect(stepHeader(page, "Receta")).toHaveAttribute("aria-expanded", "true");
    await expect(rxHeader(page)).not.toContainText("opcional");
    const panel = rxPanel(page);
    await expect(panel.getByRole("group", { name: "Receta de armazones" })).toBeVisible();
    await expect(panel.getByRole("radio")).toHaveCount(0);
    await expect(panel.getByText(/Tus micas necesitan la graduación de cada ojo y la distancia pupilar/)).toBeVisible();
    await expect(panel.getByRole("link", { name: "vuelve a configurar tus micas" })).toHaveAttribute("href", FRAME_HREF);
    // Solo micas: no hay "Continuar sin receta" y Continuar queda deshabilitado.
    await expect(page.getByRole("button", { name: "Continuar sin receta" })).toHaveCount(0);
    await expect(continuar(page)).toBeDisabled();

    // El formulario ya está abierto, con DP obligatoria y foto opcional.
    const form = panel.locator("form");
    await expect(form.getByLabel("Distancia pupilar en mm", { exact: true })).toBeVisible();
    await expect(form.getByLabel("Foto o PDF de tu receta (opcional, máx. 10 MB)")).toBeVisible();
    const enviar = form.getByRole("button", { name: "Enviar receta" });
    await enviar.click();
    for (const eye of ["Ojo derecho (OD)", "Ojo izquierdo (OI)"]) {
      await expect(form.getByRole("group", { name: eye }).getByRole("textbox", { name: "Poder (esfera)" }))
        .toHaveAttribute("aria-invalid", "true");
    }
    await expect(form.getByLabel("Distancia pupilar en mm", { exact: true })).toHaveAttribute("aria-invalid", "true");

    // Esferas sin DP: sigue faltando la DP.
    await fillSpheres(form, "-2.00", "-2.25");
    await enviar.click();
    await expect(form.getByLabel("Distancia pupilar en mm", { exact: true })).toHaveAttribute("aria-invalid", "true");
    expect(sent.prescriptions).toHaveLength(0);

    // Con DP (sin foto) se guarda y queda seleccionada.
    await form.getByLabel("Distancia pupilar en mm", { exact: true }).fill("63.5");
    await enviar.click();
    await expect.poll(() => sent.prescriptions.length).toBe(1);
    expect(sent.prescriptions[0]).toMatchObject({ kind: "glasses", od_sphere: -2, os_sphere: -2.25, pd_mm: 63.5, r2_key: null });
    await keepRxOpen(page, enabledContinue(page));
    await expect(panel.getByRole("radio", { checked: true })).toHaveCount(1);
    await expect(panel.getByRole("radio", { checked: true })).toHaveAccessibleName(/DP 63\.5 mm/);
    await expect(continuar(page)).toBeEnabled();
    await continuar(page).click();
    await expect(stepHeader(page, "Pago")).toHaveAttribute("aria-expanded", "true");

    // Un 422 al pagar vuelve al paso de receta con el detail en una alerta.
    await page.getByRole("button", { name: "Pagar con Mercado Pago" }).click();
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    await expect(panel.getByRole("alert")).toHaveText("E2E: tus micas requieren la graduación de cada ojo y la distancia pupilar.");
    expect(sent.checkout[0]).toMatchObject({ prescription_id: null, glasses_prescription_id: "e2e-rx-nueva-1" });
  });

  test("carrito mixto: Continuar sin receta se habilita solo con la receta de micas y preselecciona la más reciente", async ({ page }) => {
    const { sent } = await mockSessionApi(page, {
      cart: cartOf(micasItem, lensItem("right", -1.5)),
      prescriptions: [
        glassesRx({ id: "e2e-rx-vieja", doctor_name: "Dr. E2E Vieja", created_at: "2026-08-01T10:00:00Z" }),
        glassesRx({ id: "e2e-rx-reciente", doctor_name: "Dra. E2E Reciente", status: "pending", created_at: "2026-11-01T10:00:00Z" }),
      ],
    });
    await page.goto("/checkout");
    const panel = rxPanel(page);
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    const micas = panel.getByRole("group", { name: "Receta de armazones" });
    const lentes = panel.getByRole("group", { name: "Receta de lentes de contacto (opcional)" });

    // Micas: la receta de armazones más reciente con esferas y DP, aunque siga en revisión.
    await expect(micas.getByRole("radio", { name: /Dra\. E2E Reciente/ })).toBeChecked();
    // Lentes: ninguna preseleccionada (no hay de lentes de contacto en la cuenta).
    await expect(lentes.getByRole("radio")).toHaveCount(0);
    await expect(continuar(page)).toBeDisabled();
    await expect(page.getByRole("button", { name: "Continuar sin receta" })).toBeEnabled();

    await page.getByRole("button", { name: "Continuar sin receta" }).click();
    await expect(stepHeader(page, "Pago")).toHaveAttribute("aria-expanded", "true");
    await payAndLeave(page);
    expect(sent.checkout[0]).toEqual({ address_id: "e2e-addr-1", prescription_id: null, glasses_prescription_id: "e2e-rx-reciente" });
  });

  test("carrito mixto sin receta de micas: Continuar sin receta queda deshabilitado", async ({ page }) => {
    await mockSessionApi(page, { cart: cartOf(micasItem, lensItem("right", -1.5)), prescriptions: [] });
    await page.goto("/checkout");
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("button", { name: "Continuar sin receta" })).toBeDisabled();
    await expect(continuar(page)).toBeDisabled();
    await expect(stepHeader(page, "Pago")).toHaveAttribute("aria-disabled", "true");
  });
});
