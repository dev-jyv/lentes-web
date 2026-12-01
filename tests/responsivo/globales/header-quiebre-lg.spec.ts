// spec: specs/pruebas-responsivas-tabletas-y-celulares.md
// seed: tests/seed.spec.ts

import { expect, test, type Page } from "@playwright/test";

// Escenario ANONIMO
test.use({ storageState: { cookies: [], origins: [] }, hasTouch: true });

const sinScrollHorizontal = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );

test.describe("Componentes globales (header, menu movil, mega menu, footer)", () => {
  for (const width of [767, 768, 1023, 1024]) {
    test(`G1 Cambio de header en los quiebres 1023/1024 - ancho ${width}`, async ({
      page,
    }) => {
      // 1. Para cada ancho (alto 900, hasTouch) abrir /lentes
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/lentes");

      const menuBtn = page.getByRole("button", { name: /Abrir men/i });
      const categorias = ["Armazones", "Lentes de contacto", "Marcas"];
      const barra = page.getByRole("list", { name: "Categorías" });

      if (width < 1024) {
        await expect(menuBtn).toBeVisible();
        for (const c of categorias) {
          await expect(
            barra.getByRole("button", { name: c, exact: true }),
          ).toBeHidden();
        }
      } else {
        await expect(menuBtn).toBeHidden();
        for (const c of categorias) {
          await expect(
            barra.getByRole("button", { name: c, exact: true }),
          ).toBeVisible();
        }
      }

      // Sin scroll horizontal
      expect(await sinScrollHorizontal(page)).toBe(true);

      // Logo, buscador y acciones sin encimarse.
      // El header tiene dos buscadores (escritorio y móvil) y, sin sesión, la cuenta es un
      // enlace "Iniciar sesión" debajo de lg y un botón con popover desde lg: se toma el visible.
      const header = page.getByRole("banner");
      const cajas = [
        header.getByRole("link", { name: /inicio/i }),
        header.getByRole("search"),
        header
          .getByRole("link", { name: "Iniciar sesión" })
          .or(header.getByRole("button", { name: "Iniciar sesión" })),
        header.getByRole("button", { name: /Favoritos/ }),
        header.getByRole("button", { name: /Carrito/ }),
      ].map((c) => c.filter({ visible: true }).first());
      const boxes = [];
      for (const c of cajas) {
        await expect(c).toBeVisible();
        boxes.push((await c.boundingBox())!);
      }
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          const encima =
            a.x < b.x + b.width - 1 &&
            b.x < a.x + a.width - 1 &&
            a.y < b.y + b.height - 1 &&
            b.y < a.y + a.height - 1;
          expect(encima, `elementos ${i} y ${j} se encima`).toBe(false);
        }
      }
    });
  }

  test("G1 Mega menu con toque en 1024", async ({ page }) => {
    // 2. En 1024 (tableta horizontal, hasTouch) tocar 'Armazones'
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto("/lentes");

    const boton = page.getByRole("button", { name: "Armazones", exact: true });
    const mainTop = async () =>
      (await page.getByRole("main").boundingBox())!.y;
    const y0 = await mainTop();

    await boton.tap();
    await expect(boton).toHaveAttribute("aria-expanded", "true");

    // El panel del mega menu se renderiza en un portal (fuera del <li> del boton):
    // se localiza por el aria-controls del disparador.
    const panelId = await boton.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    const item = page.locator(`[id="${panelId}"]`);

    const panel = item.getByRole("heading", { level: 3 }).first();
    await expect(panel).toBeVisible();
    expect(await sinScrollHorizontal(page)).toBe(true);

    // Ancho completo (tolerancia de 1 px)
    const cb = (await item.boundingBox())!;
    const anchoPagina = await page.evaluate(
      () => document.documentElement.clientWidth,
    );
    test.info().annotations.push({
      type: "mega-menu-ancho",
      description: `ancho panel ${cb.width}px de ${anchoPagina}`,
    });
    expect(cb.x).toBeLessThanOrEqual(1);
    expect(cb.width).toBeGreaterThanOrEqual(anchoPagina - 1);

    // Tarjetas visuales
    await expect(
      item.getByRole("link", { name: /Ilustración/ }).first(),
    ).toBeVisible();

    // Enlaces >= 44 px de alto o hallazgo
    const links = item.getByRole("link");
    const n = await links.count();
    const bajos: string[] = [];
    for (let i = 0; i < n; i++) {
      const l = links.nth(i);
      if (!(await l.isVisible())) continue;
      const b = await l.boundingBox();
      if (b && b.height < 44) {
        bajos.push(`${(await l.innerText()).trim() || "tarjeta"}: ${Math.round(b.height)}px`);
      }
    }
    if (bajos.length) {
      test.info().annotations.push({
        type: "hallazgo",
        description: `Enlaces del mega menu < 44 px: ${bajos.join("; ")}`,
      });
    }

    // El contenido no salta
    expect(await mainTop()).toBe(y0);

    // Cierra con un toque fuera
    await page.touchscreen.tap(900, 800);
    await expect(boton).toHaveAttribute("aria-expanded", "false");

    // Cierra con Esc
    await boton.tap();
    await expect(boton).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(boton).toHaveAttribute("aria-expanded", "false");

    // Cierra al navegar
    await boton.tap();
    await expect(boton).toHaveAttribute("aria-expanded", "true");
    // Al reabrir, Base UI monta un panel nuevo con otro id: se vuelve a leer aria-controls.
    const panelNuevo = page.locator(
      `[id="${await boton.getAttribute("aria-controls")}"]`,
    );
    await panelNuevo.getByRole("link", { name: "Ver todos los armazones" }).tap();
    await expect(page).toHaveURL(/\/armazones/);
    await expect(
      page.getByRole("button", { name: "Armazones", exact: true }),
    ).toHaveAttribute("aria-expanded", "false");
  });
});
