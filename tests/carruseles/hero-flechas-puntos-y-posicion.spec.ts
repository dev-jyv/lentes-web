// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO, escritorio (las flechas se ocultan en móvil).
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

test.describe("Carruseles", () => {
  test("Hero: flechas, puntos y posicion", async ({ page }) => {
    // 1. Anónimo, escritorio. Abrir / y usar Siguiente, Anterior y puntos.
    await page.goto("/");
    const hero = page.getByRole("region", { name: "Promociones destacadas" });
    await expect(hero).toBeVisible();

    // Detener el autoplay de forma determinista con el botón de pausa.
    await hero.getByRole("button", { name: "Pausar carrusel" }).click();
    await expect(hero.getByRole("button", { name: "Reanudar carrusel" })).toBeVisible();

    const slides = hero.getByRole("group");
    const total = await slides.count();
    expect(total).toBeGreaterThan(1);

    const siguiente = hero.getByRole("button", { name: "Diapositiva siguiente" });
    const anterior = hero.getByRole("button", { name: "Diapositiva anterior" });
    const punto = (n: number) => hero.getByRole("button", { name: `Ir a la diapositiva ${n}` });

    // Las etiquetas de posición "X de N" coinciden con el orden.
    for (let i = 0; i < total; i++) {
      await expect(slides.nth(i)).toHaveAttribute("aria-label", `${i + 1} de ${total}`);
      await expect(punto(i + 1)).toBeVisible();
    }

    // Cada slide tiene un CTA con href interno válido.
    for (let i = 0; i < total; i++) {
      const cta = slides.nth(i).getByRole("link").first();
      await expect(cta).toBeAttached();
      const href = await cta.getAttribute("href");
      expect(href, `CTA de la diapositiva ${i + 1}`).toMatch(/^\/(?!\/)/);
    }

    // Estado inicial: activa la primera.
    await expect(punto(1)).toHaveAttribute("aria-current", "true");

    // Siguiente avanza.
    await siguiente.click();
    await expect(punto(2)).toHaveAttribute("aria-current", "true");
    await expect(punto(1)).not.toHaveAttribute("aria-current", "true");

    // Siguiente en la última vuelve a la primera.
    for (let i = 2; i < total; i++) await siguiente.click();
    await expect(punto(total)).toHaveAttribute("aria-current", "true");
    await siguiente.click();
    await expect(punto(1)).toHaveAttribute("aria-current", "true");

    // Anterior en la primera salta a la última.
    await anterior.click();
    await expect(punto(total)).toHaveAttribute("aria-current", "true");

    // Anterior retrocede.
    await anterior.click();
    await expect(punto(total - 1)).toHaveAttribute("aria-current", "true");

    // Los puntos saltan a la diapositiva indicada.
    await punto(1).click();
    await expect(punto(1)).toHaveAttribute("aria-current", "true");
    await punto(total).click();
    await expect(punto(total)).toHaveAttribute("aria-current", "true");
  });
});
