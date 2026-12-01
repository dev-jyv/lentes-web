// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO, viewport móvil 390x844.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });

test.describe("Carruseles", () => {
  test("Hero movil: deslizar y CTA a compra", async ({ page }) => {
    // 1. Proyecto mobile. Desplazar horizontalmente el carrusel (scroll-snap); pulsar CTA de un slide.
    await page.goto("/");
    const hero = page.getByRole("region", { name: "Promociones destacadas" });
    await expect(hero).toBeVisible();

    // Detener el autoplay para que no interfiera con el desplazamiento.
    await hero.getByRole("button", { name: "Pausar carrusel" }).click();

    const slides = hero.getByRole("group");
    const total = await slides.count();
    test.skip(total < 2, "Se necesitan al menos 2 diapositivas para deslizar");

    // Las flechas están ocultas en móvil.
    await expect(hero.getByRole("button", { name: "Diapositiva siguiente" })).toBeHidden();
    await expect(hero.getByRole("button", { name: "Diapositiva anterior" })).toBeHidden();

    const punto = (n: number) => hero.getByRole("button", { name: `Ir a la diapositiva ${n}` });
    await expect(punto(1)).toHaveAttribute("aria-current", "true");

    // El scroll-snap cambia de slide: desplazar el contenedor a la segunda diapositiva.
    const track = hero.locator("div.snap-x").first();
    await track.evaluate((el) => el.scrollTo({ left: el.clientWidth, behavior: "instant" as ScrollBehavior }));

    // Los puntos se sincronizan con el scroll.
    await expect(punto(2)).toHaveAttribute("aria-current", "true");
    await expect(punto(1)).not.toHaveAttribute("aria-current", "true");
    const left = await track.evaluate((el) => el.scrollLeft);
    expect(left).toBeGreaterThan(0);

    // Volver a la primera también sincroniza.
    await track.evaluate((el) => el.scrollTo({ left: 0, behavior: "instant" as ScrollBehavior }));
    await expect(punto(1)).toHaveAttribute("aria-current", "true");

    // El CTA de cada slide lleva a una página existente (no 404). Rutas protegidas redirigen a /login.
    const hrefs: string[] = [];
    for (let i = 0; i < total; i++) {
      const href = await slides.nth(i).getByRole("link").first().getAttribute("href");
      expect(href, `CTA de la diapositiva ${i + 1}`).toMatch(/^\/(?!\/)/);
      hrefs.push(href as string);
    }

    // Pulsar el CTA de la primera diapositiva visible.
    await slides.nth(0).getByRole("link").first().click();
    await expect(page).toHaveURL((url) => url.pathname !== "/" || url.search !== "" || hrefs[0] === "/");
    await expect(page.getByText("Página no encontrada")).toHaveCount(0);

    // Verificar que todos los destinos responden sin 404.
    for (const href of new Set(hrefs)) {
      const res = await page.goto(href);
      expect(res?.status(), `Estado de ${href}`).toBeLessThan(400);
    }
  });
});
