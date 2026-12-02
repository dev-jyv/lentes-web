// spec: specs/pruebas-de-compras.md
// seed: tests/seed.spec.ts
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

// Sin page.route: la petición va a la API desplegada para que el navegador haga el preflight CORS real.
// Los demás tests de /pedido simulan la API en el navegador y no pueden detectar un header que la API no acepte.
// Solo lectura: un id inventado con un token inválido no crea ni expone ningún pedido.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Resultado de pago y pedido", () => {
  // BUG: la API debe aceptar X-Order-Token en el preflight CORS — solo acepta "Authorization, Content-Type, X-Cart-Token",
  // el navegador bloquea GET /v1/guest/orders/{id} y la página muestra "No pudimos cargar tu pedido.".
  // Corregido en lentes-api PR #30. test.fail() sigue ejecutándolo: cuando la corrección llegue a producción
  // el test pasará, Playwright lo marcará como inesperado y habrá que quitar esta línea.
  test.fail();
  test("Pedido de invitado contra la API real: el navegador puede mandar X-Order-Token", async ({ page }) => {
    const id = randomUUID();
    const ruta = `/guest/orders/${id}`;
    const fallidas: string[] = [];
    const estados: number[] = [];
    page.on("requestfailed", (r) => {
      if (r.url().includes(ruta)) fallidas.push(`${r.method()} ${r.failure()?.errorText ?? ""}`);
    });
    page.on("response", (r) => {
      if (r.url().includes(ruta) && r.request().method() === "GET") estados.push(r.status());
    });

    // 1. Anónimo. Abrir /pedido/<id inexistente>?t=<token inválido>.
    await page.goto(`/pedido/${id}?t=e2e-token-invalido`);
    const main = page.getByRole("main");
    await expect(main).toContainText(/No encontramos este pedido|No pudimos cargar tu pedido/);

    // Expect: la petición no se bloquea (un error de CORS aparece como petición fallida, sin respuesta).
    expect(fallidas, "GET /v1/guest/orders bloqueado por el navegador (¿CORS sin X-Order-Token?)").toEqual([]);
    // Expect: la API responde 404 y la página muestra "No encontramos este pedido", no el error de carga.
    expect(estados).toEqual([404]);
    await expect(main.getByRole("heading", { level: 1, name: "No encontramos este pedido" })).toBeVisible();
    await expect(main).not.toContainText("No pudimos cargar tu pedido");
  });
});
