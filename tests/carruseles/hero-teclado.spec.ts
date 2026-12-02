// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO, escritorio (las flechas se ocultan en móvil).
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

test.describe("Carruseles", () => {
  test("Hero: teclado", async ({ page }) => {
    // 1. Anónimo. Tabular a flechas, puntos y pausa; activar con Enter y Espacio.
    await page.goto("/");
    const hero = page.getByRole("region", { name: "Promociones destacadas" });
    await expect(hero).toBeVisible();

    const total = await hero.getByRole("group").count();
    test.skip(total < 2, "El carrusel necesita al menos 2 diapositivas");

    const anterior = hero.getByRole("button", { name: "Diapositiva anterior" });
    const siguiente = hero.getByRole("button", { name: "Diapositiva siguiente" });
    const punto = (n: number) => hero.getByRole("button", { name: `Ir a la diapositiva ${n}` });
    const pausar = hero.getByRole("button", { name: "Pausar carrusel" });
    const reanudar = hero.getByRole("button", { name: "Reanudar carrusel" });

    // Esperar a la hidratación (el botón de pausa solo responde tras hidratar).
    await expect(pausar).toBeVisible();

    // Enfocar el primer control del carrusel (enlace de la primera diapositiva); el foco detiene el autoplay.
    await hero.getByRole("link").first().focus();
    await expect(hero.getByRole("link").first()).toBeFocused();

    // Orden de tab lógico: enlaces de las diapositivas, flechas, puntos y pausa.
    const enfocadoDentro = () => hero.locator(":focus");
    let intentos = 0;
    while (intentos < 6 && !(await anterior.evaluate((el) => el === document.activeElement))) {
      await page.keyboard.press("Tab");
      intentos++;
    }
    await expect(anterior).toBeFocused();

    const verificarFoco = async (control: typeof anterior) => {
      await expect(control).toBeFocused();
      // Foco visible: el anillo de foco (box-shadow/outline) está presente.
      const visible = await control.evaluate((el) => {
        const s = getComputedStyle(el);
        return s.boxShadow !== "none" || (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0);
      });
      expect(visible, "el control enfocado muestra indicador de foco").toBe(true);
    };

    await verificarFoco(anterior);
    await page.keyboard.press("Tab");
    await verificarFoco(siguiente);
    for (let i = 1; i <= total; i++) {
      await page.keyboard.press("Tab");
      await verificarFoco(punto(i));
    }
    await page.keyboard.press("Tab");
    await verificarFoco(pausar);

    // Shift+Tab regresa por el mismo orden.
    await page.keyboard.press("Shift+Tab");
    await verificarFoco(punto(total));
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    for (let i = total - 2; i >= 1; i--) await page.keyboard.press("Shift+Tab");
    await expect(siguiente).toBeFocused();
    await expect(enfocadoDentro()).toHaveCount(1);

    // Enter en Siguiente avanza a la diapositiva 2.
    await page.keyboard.press("Enter");
    await expect(punto(2)).toHaveAttribute("aria-current", "true");

    // Espacio en Anterior regresa a la diapositiva 1.
    await page.keyboard.press("Shift+Tab");
    await expect(anterior).toBeFocused();
    await page.keyboard.press("Space");
    await expect(punto(1)).toHaveAttribute("aria-current", "true");

    // Enter en un punto salta a esa diapositiva.
    await punto(total).focus();
    await page.keyboard.press("Enter");
    await expect(punto(total)).toHaveAttribute("aria-current", "true");

    // Espacio en un punto salta a esa diapositiva.
    await punto(1).focus();
    await page.keyboard.press("Space");
    await expect(punto(1)).toHaveAttribute("aria-current", "true");

    // Enter en Pausar cambia a Reanudar; Espacio vuelve a Pausar.
    await pausar.focus();
    await page.keyboard.press("Enter");
    await expect(reanudar).toBeVisible();
    await expect(pausar).toHaveCount(0);
    await reanudar.focus();
    await page.keyboard.press("Space");
    await expect(pausar).toBeVisible();
    await expect(reanudar).toHaveCount(0);
  });
});
