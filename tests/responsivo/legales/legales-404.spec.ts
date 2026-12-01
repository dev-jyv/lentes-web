// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] } });

const viewports = [
  { nombre: "V1", width: 320, height: 640 },
  { nombre: "V3", width: 390, height: 844 },
  { nombre: "V4", width: 844, height: 390 },
  { nombre: "V5", width: 768, height: 1024 },
  { nombre: "V6", width: 1024, height: 768 },
];

const legales = [
  { ruta: "/cambios-y-devoluciones", titulo: "Cambios y devoluciones" },
  { ruta: "/terminos", titulo: "Términos y condiciones" },
  { ruta: "/privacidad", titulo: "Aviso de privacidad" },
];

const botones404 = ["Ir al inicio", "Ver armazones", "Ver lentes de contacto"];

async function sinScrollHorizontal(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
}

// Aproximacion de caracteres por linea: ancho del parrafo / ancho de "1ch" (fuente real).
async function caracteresPorLinea(page: Page) {
  return page.evaluate(() => {
    const p = document.querySelector("main p:not([role=note])") as HTMLElement | null;
    if (!p) return 0;
    const sonda = document.createElement("span");
    sonda.style.cssText = "position:absolute;visibility:hidden;width:1ch;height:1px";
    p.appendChild(sonda);
    const ch = sonda.getBoundingClientRect().width;
    sonda.remove();
    return p.getBoundingClientRect().width / ch;
  });
}

test.describe("Legales y errores", () => {
  for (const vp of viewports) {
    test(`L1 Paginas legales y 404 global (${vp.nombre} ${vp.width}x${vp.height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. Precondicion: ANONIMO. Abrir /cambios-y-devoluciones, /terminos, /privacidad y /ruta-inexistente.
      for (const { ruta, titulo } of legales) {
        const resp = await page.goto(ruta);
        expect(resp?.status(), `${ruta}: status`).toBe(200);

        // Un solo h1 con el titulo esperado
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        await expect(
          page.getByRole("heading", { level: 1, name: titulo }),
        ).toBeVisible();

        // Sin scroll horizontal
        expect(await sinScrollHorizontal(page), `${ruta}: scroll horizontal`).toBe(true);

        // Ancho de lectura limitado
        const chars = await caracteresPorLinea(page);
        expect(chars, `${ruta}: caracteres por linea`).toBeGreaterThan(0);
        if (chars >= 75) {
          test.info().annotations.push({
            type: "hallazgo",
            description: `${ruta} en ${vp.nombre}: ~${Math.round(chars)} ch por linea (>= 75)`,
          });
        }
        expect(chars, `${ruta}: caracteres por linea`).toBeLessThan(90);

        // Texto largo (enlaces, correos) sin desbordar su contenedor
        const desborda = await page.evaluate(() =>
          Array.from(document.querySelectorAll("main a, main p, main li, main td")).some(
            (el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline",
          ),
        );
        expect(desborda, `${ruta}: elementos con overflow de texto`).toBe(false);
      }

      const resp404 = await page.goto("/ruta-inexistente");
      expect(resp404?.status(), "404: status").toBe(404);

      // El 404 esta en espanol, con un solo h1
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(
        page.getByRole("heading", { level: 1, name: "No encontramos esta página" }),
      ).toBeVisible();
      await expect(page.getByText("Error 404")).toBeVisible();
      expect(await sinScrollHorizontal(page), "404: scroll horizontal").toBe(true);

      // Botones a inicio y catalogo visibles (su tamano tactil se verifica en su propio test)
      for (const nombre of botones404) {
        await expect(page.getByRole("main").getByRole("link", { name: nombre })).toBeVisible();
      }

      // En V4 (altura 390) el contenido no se corta: h1 y botones quedan accesibles y centrados
      if (vp.nombre === "V4") {
        const h1 = page.getByRole("heading", { level: 1 });
        await h1.scrollIntoViewIfNeeded();
        const cajaH1 = await h1.boundingBox();
        expect(cajaH1?.y ?? -1, "404 V4: h1 no cortado arriba").toBeGreaterThanOrEqual(0);
        const cajaH1Centro = (cajaH1?.x ?? 0) + (cajaH1?.width ?? 0) / 2;
        const enlace = page.getByRole("main").getByRole("link", { name: "Ir al inicio" });
        await enlace.scrollIntoViewIfNeeded();
        const caja = await enlace.boundingBox();
        expect((caja?.y ?? 0) + (caja?.height ?? 0), "404 V4: boton dentro del viewport").toBeLessThanOrEqual(
          vp.height,
        );
        expect(cajaH1Centro, "404 V4: contenido centrado").toBeGreaterThan(vp.width * 0.2);
        expect(cajaH1Centro, "404 V4: contenido centrado").toBeLessThan(vp.width * 0.8);
      }
    });

    test(`L1 Botones del 404 tactiles >= 44 px (${vp.nombre} ${vp.width}x${vp.height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const resp404 = await page.goto("/ruta-inexistente");
      expect(resp404?.status(), "404: status").toBe(404);

      // Botones a inicio y catalogo tactiles (>= 44 px)
      for (const nombre of botones404) {
        const enlace = page.getByRole("main").getByRole("link", { name: nombre });
        await expect(enlace).toBeVisible();
        const caja = await enlace.boundingBox();
        expect(caja?.height ?? 0, `404: alto de "${nombre}"`).toBeGreaterThanOrEqual(44);
        expect(caja?.width ?? 0, `404: ancho de "${nombre}"`).toBeGreaterThanOrEqual(44);
      }
    });
  }
});
