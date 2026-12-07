import { expect, test } from "@playwright/test";
import {
  enabledContinue, fillSpheres, insidePhNoCapture, keepRxOpen, lensCart, mockSessionApi, payAndLeave, rx, rxHeader, rxPanel,
  stepHeader,
} from "./mocks";

// SPEC 29 con sesión y carrito de lentes de contacto. La API está simulada (ver mocks.ts): producción aún no aplica la
// receta opcional, y así no se escribe en el carrito ni en las recetas reales ni se crean pedidos.

const continuar = (page: import("@playwright/test").Page) => page.getByRole("button", { name: "Continuar", exact: true });

test.describe("SPEC 29: checkout con sesión y lentes de contacto", () => {
  test("se paga eligiendo Continuar sin receta y el POST lleva prescription_id null", async ({ page }) => {
    const { sent } = await mockSessionApi(page, {
      cart: lensCart(),
      prescriptions: [rx({ id: "e2e-rx-1" })],
    });
    await page.goto("/checkout");

    // El paso es opcional, explica que se surte la graduación elegida y no preselecciona la receta de la cuenta.
    await expect(stepHeader(page, "Receta \\(opcional\\)")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("list", { name: "Pasos" })).toContainText("Receta (opcional)");
    const panel = rxPanel(page);
    await expect(panel.getByRole("group", { name: "Receta de lentes de contacto (opcional)" })).toBeVisible();
    await expect(panel.getByText(
      "Surtiremos la graduación que elegiste en cada lente. Si quieres, adjunta tu receta para que un optometrista la revise.",
    )).toBeVisible();
    await expect(panel.getByRole("radio")).toHaveCount(1);
    await expect(panel.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(continuar(page)).toBeDisabled();

    // Privacidad: el paso de receta está dentro de ph-no-capture.
    await expect(insidePhNoCapture(panel)).not.toHaveCount(0);
    await expect(insidePhNoCapture(rxHeader(page))).not.toHaveCount(0);

    await page.getByRole("button", { name: "Continuar sin receta" }).click();
    await expect(stepHeader(page, "Pago")).toHaveAttribute("aria-expanded", "true");
    await expect(rxHeader(page)).toContainText("Cambiar");
    await expect(page.locator("#step-payment-panel")).toContainText("Sin receta");

    await payAndLeave(page);
    expect(sent.checkout).toHaveLength(1);
    expect(sent.checkout[0]).toEqual({ address_id: "e2e-addr-1", prescription_id: null, glasses_prescription_id: null });
  });

  test("Agregar una receta nueva la guarda y la selecciona sin salir de /checkout", async ({ page }) => {
    // Cuenta sin recetas utilizables: una vencida y una rechazada no se ofrecen.
    const { sent } = await mockSessionApi(page, {
      cart: lensCart(),
      prescriptions: [
        rx({ id: "e2e-rx-vencida", expires_at: "2020-01-01", doctor_name: "Dr. E2E Vencido" }),
        rx({ id: "e2e-rx-rechazada", status: "rejected", doctor_name: "Dra. E2E Rechazada" }),
      ],
    });
    await page.goto("/checkout");
    const panel = rxPanel(page);
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    await expect(panel.getByRole("radio")).toHaveCount(0);
    // Ya no hay enlace que saque al cliente a /cuenta/recetas.
    await expect(panel.locator('a[href="/cuenta/recetas"]')).toHaveCount(0);
    await expect(panel.getByRole("link", { name: "Sube tu receta" })).toHaveCount(0);

    await panel.getByRole("button", { name: "Agregar una receta nueva" }).click();
    const form = panel.locator("form");
    await expect(form).toBeVisible();
    // Tipo fijo (lentes de contacto): sin selector de tipo ni distancia pupilar.
    await expect(form.getByLabel("Tipo de receta")).toHaveCount(0);
    await expect(form.getByLabel(/Distancia pupilar/)).toHaveCount(0);

    await fillSpheres(form, "-2.00", "-2.25");
    await form.getByRole("button", { name: "Enviar receta" }).click();

    // Guardada en la cuenta (POST simulado, 201) y seleccionada; el formulario se cierra.
    await expect.poll(() => sent.prescriptions.length).toBe(1);
    expect(sent.prescriptions[0]).toMatchObject({ kind: "contact_lens", od_sphere: -2, os_sphere: -2.25, r2_key: null });
    expect(sent.prescriptions[0]).not.toHaveProperty("doctor_name");
    expect(sent.prescriptions[0]).not.toHaveProperty("issued_at");
    await keepRxOpen(page, enabledContinue(page));
    await expect(form).toHaveCount(0);
    await expect(panel.getByRole("radio", { checked: true })).toHaveCount(1);
    await expect(panel.getByRole("radio", { checked: true })).toHaveAccessibleName(/OD -2 · OI -2\.25/);
    await expect(page).toHaveURL(/\/checkout$/);

    await continuar(page).click();
    await expect(stepHeader(page, "Pago")).toHaveAttribute("aria-expanded", "true");
    await payAndLeave(page);
    expect(sent.checkout[0]).toMatchObject({ prescription_id: "e2e-rx-nueva-1", glasses_prescription_id: null });
  });

  test("una receta nueva sin foto ni esferas no se envía y un 422 de la API muestra su detail", async ({ page }) => {
    const detail = "E2E: agrega la foto de tu receta o la esfera de cada ojo.";
    const { sent } = await mockSessionApi(page, { cart: lensCart(), createRx: { status: 422, detail } });
    await page.goto("/checkout");
    const panel = rxPanel(page);
    await panel.getByRole("button", { name: "Agregar una receta nueva" }).click();
    const form = panel.locator("form");
    const enviar = form.getByRole("button", { name: "Enviar receta" });

    // Cliente: ni foto ni esferas, no sale ninguna petición.
    await enviar.click();
    await expect(form.getByRole("alert")).toHaveText("Agrega la foto de tu receta o la esfera de cada ojo.");
    // Una sola esfera tampoco basta.
    await form.getByRole("group", { name: "Ojo derecho (OD)" }).getByRole("textbox", { name: "Poder (esfera)" }).fill("-1.00");
    await enviar.click();
    await expect(form.getByRole("alert")).toHaveText("Agrega la foto de tu receta o la esfera de cada ojo.");
    expect(sent.prescriptions).toHaveLength(0);

    // API: el 422 se muestra con su detail y lo capturado se conserva; se puede seguir sin receta.
    await fillSpheres(form, "-1.00", "-1.25");
    await enviar.click();
    await expect(form.getByRole("alert")).toHaveText(detail);
    expect(sent.prescriptions).toHaveLength(1);
    await expect(form.getByRole("group", { name: "Ojo izquierdo (OI)" }).getByRole("textbox", { name: "Poder (esfera)" }))
      .toHaveValue("-1.25");
    await expect(page.getByRole("button", { name: "Continuar sin receta" })).toBeEnabled();
  });

  // Regresión: con la dirección guardada el paso se abre por ser el primero incompleto; elegir una tarjeta lo completa,
  // pero no debe cerrarse solo ni saltar a Pago (detectado el 2026-12-07 al escribir las pruebas de SPEC 29).
  test("elegir una receta guardada mantiene abierto el paso y habilita Continuar", async ({ page }) => {
    await mockSessionApi(page, { cart: lensCart(), prescriptions: [rx({ id: "e2e-rx-1" }), rx({ id: "e2e-rx-2", doctor_name: "Dr. E2E Dos" })] });
    await page.goto("/checkout");
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    // Clic en la tarjeta, como el cliente: el radio nativo está oculto a la vista.
    await rxPanel(page).locator("label").filter({ hasText: "Dra. E2E Uno" }).click();
    await expect(rxHeader(page)).toHaveAttribute("aria-expanded", "true");
    await expect(continuar(page)).toBeEnabled();
    await rxPanel(page).locator("label").filter({ hasText: "Dr. E2E Dos" }).click();
    await expect(rxPanel(page).getByRole("radio", { name: /Dr\. E2E Dos/ })).toBeChecked();
  });
});
