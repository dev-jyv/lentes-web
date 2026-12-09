// spec: specs/SPEC-28-receta-y-estado-en-la-vista-del-pedido.md
// seed: tests/seed.spec.ts
import { expect, test, type Page } from "@playwright/test";

// Las dos vistas del pedido lo piden desde el navegador (OrderDetail con useGetOrder y GuestOrder con useQuery),
// así que page.route intercepta la respuesta y no hace falta un pedido real con receta.

const TOKEN = "tok-falso-spec28";

type Eye = { sphere: number | null; cylinder: number | null; axis: number | null; addition: string | null };
const noValues: Eye = { sphere: null, cylinder: null, axis: null, addition: null };

function rx(over: Record<string, unknown>) {
  return {
    kind: "contact_lens", status: "pending", reject_reason: null, pd_mm: null, doctor_name: null, issued_at: null,
    expires_at: null, has_file: false, od: noValues, os: noValues, ...over,
  };
}

function order(id: string, prescriptions: unknown[] | undefined) {
  const o: Record<string, unknown> = {
    id, number: 2828, status: "paid", subtotal_cents: 150000, shipping_cents: 0, discount_cents: 0, total_cents: 150000,
    created_at: "2026-11-18T12:00:00Z", paid_at: "2026-11-18T12:05:00Z", tracking_carrier: null, tracking_number: null,
    has_account: false,
    items: [{
      category: "frame", product_slug: "armazon-falso", product_name: "Armazón Falso", brand_name: "Marca Falsa", color: "Negro",
      quantity: 1, unit_price_cents: 150000, eye: null, lens_package_name: null, lens_treatment: null,
    }],
    shipping_address: { recipient: "Ana Prueba", street: "Calle Falsa", ext_number: "1", int_number: null, neighborhood: "Centro",
      city: "Ciudad de México", state: "Ciudad de México", postal_code: "06000", phone: "5500000000", references: null },
  };
  // undefined simula la API anterior a SPEC 28, que no manda el campo.
  if (prescriptions !== undefined) o.prescriptions = prescriptions;
  return o;
}

// Pendiente de lentes de contacto (sin adición) y aprobada de armazones con DP, médico y fechas (sin cilindro ni eje).
const pendingAndApproved = [
  rx({ od: { sphere: -2.5, cylinder: -0.75, axis: 90, addition: null }, os: { sphere: -3, cylinder: null, axis: null, addition: null } }),
  rx({
    kind: "glasses", status: "approved", pd_mm: 62.5, doctor_name: "Dra. Falsa Pérez", issued_at: "2026-01-15", expires_at: "2027-01-15",
    has_file: true, od: { sphere: 1.25, cylinder: null, axis: null, addition: "+2.00" }, os: { sphere: 1, cylinder: null, axis: null, addition: "+2.00" },
  }),
];
// Rechazada con motivo (lentes de contacto) y rechazada sin motivo, dato heredado (armazones).
const rejected = [
  rx({ status: "rejected", reject_reason: "La foto está borrosa", od: { sphere: -1, cylinder: null, axis: null, addition: null }, os: { sphere: -1.25, cylinder: null, axis: null, addition: null } }),
  rx({ kind: "glasses", status: "rejected", reject_reason: null, od: { sphere: 0, cylinder: null, axis: null, addition: null }, os: { sphere: 0.5, cylinder: null, axis: null, addition: null } }),
];
// Subida solo como foto: todos los valores null.
const photoOnly = [rx({ kind: "glasses", has_file: true })];

const views = [
  { name: "/pedido/[id]", guest: true },
  { name: "/cuenta/pedidos/[id]", guest: false },
] as const;

// Simula GET del pedido (con CORS y preflight: la vista con sesión manda Authorization) y abre la vista.
async function openOrder(page: Page, guest: boolean, id: string, prescriptions: unknown[] | undefined) {
  const origin = new URL(process.env.BASE_URL ?? "http://localhost:3000").origin;
  const cors = {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "authorization, content-type, x-cart-token, x-order-token",
    "access-control-allow-methods": "GET, OPTIONS",
  };
  const path = guest ? `**/v1/guest/orders/${id}` : `**/v1/me/orders/${id}`;
  await page.route(path, (r) =>
    r.request().method() === "OPTIONS"
      ? r.fulfill({ status: 204, headers: cors })
      : r.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(order(id, prescriptions)) }));
  await page.goto(guest ? `/pedido/${id}?t=${TOKEN}` : `/cuenta/pedidos/${id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Pedido LC-002828" })).toBeVisible();
}

const rxBlocks = (page: Page) => page.getByRole("region", { name: /^Receta · / });

for (const view of views) {
  test.describe(`Receta en la vista del pedido ${view.name}`, () => {
    if (view.guest) test.use({ storageState: { cookies: [], origins: [] } });

    test("Receta pendiente y aprobada con DP", async ({ page }) => {
      await openOrder(page, view.guest, "00000000-0000-4000-8000-000000002801", pendingAndApproved);

      // Dos bloques, lentes de contacto primero, dentro de ph-no-capture.
      await expect(rxBlocks(page)).toHaveCount(2);
      await expect(page.locator(".ph-no-capture").getByRole("region", { name: /^Receta · / })).toHaveCount(2);
      const lenses = rxBlocks(page).nth(0);
      const frames = rxBlocks(page).nth(1);
      await expect(lenses).toHaveAccessibleName("Receta · Lentes de contacto");
      await expect(frames).toHaveAccessibleName("Receta · Armazones");

      // Pendiente: estado en texto, tabla solo con las columnas con valor, signo explícito y dos decimales.
      await expect(lenses.getByText("En revisión", { exact: true })).toBeVisible();
      await expect(lenses.getByRole("columnheader")).toHaveText(["Ojo", "Esfera", "Cilindro", "Eje"]);
      await expect(lenses.getByRole("rowheader")).toHaveText(["OD", "OI"]);
      await expect(lenses.getByRole("cell")).toHaveText(["-2.50", "-0.75", "90°", "-3.00", "—", "—"]);
      await expect(lenses.getByText(/^Motivo:/)).toHaveCount(0);
      await expect(lenses.getByText(/Recibimos tu receta en foto/)).toHaveCount(0);
      await expect(lenses.getByText("Distancia pupilar")).toHaveCount(0);

      // Aprobada con DP, médico y fechas; sin cilindro ni eje.
      await expect(frames.getByText("Aprobada", { exact: true })).toBeVisible();
      await expect(frames.getByRole("columnheader")).toHaveText(["Ojo", "Esfera", "Adición"]);
      await expect(frames.getByRole("cell")).toHaveText(["+1.25", "+2.00", "+1.00", "+2.00"]);
      await expect(frames.getByRole("definition")).toHaveText(["62.5 mm", "Dra. Falsa Pérez", "15 de enero de 2026", "15 de enero de 2027"]);
      await expect(frames.getByRole("term")).toHaveText(["Distancia pupilar", "Médico", "Fecha de emisión", "Vigente hasta"]);
      // Tiene foto pero también valores: no sale el texto de solo foto, y el archivo nunca se enlaza.
      await expect(frames.getByText(/Recibimos tu receta en foto/)).toHaveCount(0);
      await expect(frames.getByRole("link")).toHaveCount(0);
    });

    test("Receta rechazada con motivo y sin motivo", async ({ page }) => {
      await openOrder(page, view.guest, "00000000-0000-4000-8000-000000002802", rejected);

      await expect(rxBlocks(page)).toHaveCount(2);
      const withReason = rxBlocks(page).nth(0);
      const noReason = rxBlocks(page).nth(1);
      await expect(withReason.getByText("Rechazada", { exact: true })).toBeVisible();
      await expect(withReason.getByText("Motivo: La foto está borrosa")).toBeVisible();
      await expect(withReason.getByRole("columnheader")).toHaveText(["Ojo", "Esfera"]);
      await expect(withReason.getByRole("cell")).toHaveText(["-1.00", "-1.25"]);

      // Dato heredado sin motivo: "Rechazada" sin línea de motivo.
      await expect(noReason.getByText("Rechazada", { exact: true })).toBeVisible();
      await expect(noReason.getByText(/^Motivo:/)).toHaveCount(0);
      await expect(noReason.getByRole("cell")).toHaveText(["0.00", "+0.50"]);
    });

    test("Receta solo con foto", async ({ page }) => {
      await openOrder(page, view.guest, "00000000-0000-4000-8000-000000002803", photoOnly);

      await expect(rxBlocks(page)).toHaveCount(1);
      const block = rxBlocks(page).first();
      await expect(block).toHaveAccessibleName("Receta · Armazones");
      await expect(block.getByText("En revisión", { exact: true })).toBeVisible();
      await expect(block.getByText("Recibimos tu receta en foto; el optometrista la revisa con la imagen")).toBeVisible();
      await expect(block.getByRole("table")).toHaveCount(0);
      await expect(block.getByRole("link")).toHaveCount(0);
    });

    test("Pedido sin receta no muestra el bloque", async ({ page }) => {
      await openOrder(page, view.guest, "00000000-0000-4000-8000-000000002804", []);
      await expect(page.getByRole("region", { name: "Artículos" })).toBeVisible();
      await expect(rxBlocks(page)).toHaveCount(0);
    });

    test("API sin el campo prescriptions se trata como lista vacía", async ({ page }) => {
      await openOrder(page, view.guest, "00000000-0000-4000-8000-000000002805", undefined);
      await expect(page.getByRole("region", { name: "Artículos" })).toBeVisible();
      await expect(rxBlocks(page)).toHaveCount(0);
    });
  });
}
