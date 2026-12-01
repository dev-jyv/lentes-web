// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO, escritorio.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

test.describe("Carruseles", () => {
  test("Hero con un solo slide o sin banners", async ({ page }) => {
    // La home se renderiza en el servidor: page.route no intercepta los banners, así que no se puede
    // forzar 1 o 0 slides. Se cubre lo verificable con los datos reales: los controles dependen de N.
    test.info().annotations.push({
      type: "skip-parcial",
      description: "Simular 1 y 0 banners no es posible desde el test (los banners se piden en el servidor).",
    });

    // 1. Anónimo. Abrir / y comprobar el comportamiento según el número real de slides.
    const errores: string[] = [];
    page.on("pageerror", (e) => errores.push(e.message));
    await page.goto("/");

    // La home renderiza sin error y tiene un encabezado principal (visible o sr-only).
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

    const hero = page.getByRole("region", { name: "Promociones destacadas" });
    const total = await hero.getByRole("group").count();

    const siguiente = page.getByRole("button", { name: "Diapositiva siguiente" });
    const anterior = page.getByRole("button", { name: "Diapositiva anterior" });
    const puntos = page.getByRole("button", { name: /^Ir a la diapositiva \d+$/ });
    const pausa = page.getByRole("button", { name: /^(Pausar|Reanudar) carrusel$/ });

    if (total > 1) {
      // Con N > 1 existen flechas, un punto por slide y el control de pausa.
      await expect(siguiente).toBeVisible();
      await expect(anterior).toBeVisible();
      await expect(puntos).toHaveCount(total);
      await expect(pausa).toBeVisible();
    } else {
      // Con 1 slide (o 0) no hay flechas, puntos ni autoplay/pausa.
      await expect(siguiente).toHaveCount(0);
      await expect(anterior).toHaveCount(0);
      await expect(puntos).toHaveCount(0);
      await expect(pausa).toHaveCount(0);
      if (total === 0) await expect(hero).toHaveCount(0);
    }

    // Con 0 slides la home sigue mostrando el resto de secciones.
    await expect(page.getByRole("region", { name: /./ }).first()).toBeAttached();
    expect(errores).toEqual([]);
  });
});
