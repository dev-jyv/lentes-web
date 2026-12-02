// spec: specs/pruebas-visuales-ui-ux.md
// seed: tests/seed.spec.ts
import { expect, test } from "@playwright/test";

// Precondición: ANÓNIMO, escritorio. El intervalo real de autoplay es 6000 ms; se acelera con page.clock.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });

const INTERVALO = 6000;

test.describe("Carruseles", () => {
  test("Hero: autoplay, pausa, hover y foco", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    const hero = page.getByRole("region", { name: "Promociones destacadas" });
    await expect(hero).toBeVisible();

    const pausar = hero.getByRole("button", { name: "Pausar carrusel" });
    const reanudar = hero.getByRole("button", { name: "Reanudar carrusel" });
    const punto = (n: number) => hero.getByRole("button", { name: `Ir a la diapositiva ${n}` });
    const pista = hero.locator("[aria-live]");
    const total = await hero.getByRole("group").count();
    test.skip(total < 2, "El carrusel necesita al menos 2 diapositivas para el autoplay");

    // Diapositiva activa (1..total) según aria-current.
    const activa = async () => {
      const label = await hero.locator('button[aria-current="true"]').getAttribute("aria-label");
      return Number(label?.match(/(\d+)$/)?.[1]);
    };
    const siguienteDe = (n: number) => (n % total) + 1;
    const alejarMouse = () => page.mouse.move(5, 5);

    // Esperar a la hidratación: con autoplay activo la pista no anuncia cambios.
    await expect(pausar).toBeVisible();
    await alejarMouse();
    await expect(pista).toHaveAttribute("aria-live", "off");
    await expect(punto(1)).toHaveAttribute("aria-current", "true");

    // 1. Esperar el intervalo de autoplay: avanza solo.
    await page.clock.runFor(INTERVALO + 100);
    await expect(punto(2)).toHaveAttribute("aria-current", "true");

    // 2. Pausar: se detiene y el aria-label cambia a Reanudar.
    await pausar.click();
    await alejarMouse();
    await expect(reanudar).toBeVisible();
    await expect(pausar).toHaveCount(0);
    await expect(pista).toHaveAttribute("aria-live", "polite");
    const enPausa = await activa();
    await page.clock.runFor(INTERVALO * 2 + 100);
    expect(await activa()).toBe(enPausa);

    // Reanudar: continúa el avance.
    await reanudar.click();
    // El clic deja el foco dentro del carrusel (y eso pausa el autoplay por diseño): se quita para medir solo la reanudación.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await alejarMouse();
    await expect(pausar).toBeVisible();
    await expect(pista).toHaveAttribute("aria-live", "off");
    const tras = await activa();
    await page.clock.runFor(INTERVALO + 100);
    await expect(punto(siguienteDe(tras))).toHaveAttribute("aria-current", "true");

    // 3. Hover: con el cursor encima no avanza; al salir continúa.
    await hero.hover();
    await expect(pista).toHaveAttribute("aria-live", "polite");
    const conHover = await activa();
    await page.clock.runFor(INTERVALO * 2 + 100);
    expect(await activa()).toBe(conHover);
    await alejarMouse();
    await expect(pista).toHaveAttribute("aria-live", "off");
    await page.clock.runFor(INTERVALO + 100);
    await expect(punto(siguienteDe(conHover))).toHaveAttribute("aria-current", "true");

    // 4. Foco en un enlace de la diapositiva: no avanza; al quitar el foco continúa.
    // Se enfoca un enlace de la diapositiva activa: enfocar uno de otra diapositiva haría que el navegador desplace la pista.
    const conFoco = await activa();
    const enlace = hero.getByRole("group").nth(conFoco - 1).getByRole("link").first();
    await enlace.focus();
    await expect(pista).toHaveAttribute("aria-live", "polite");
    await page.clock.runFor(INTERVALO * 2 + 100);
    expect(await activa()).toBe(conFoco);
    await enlace.blur();
    await expect(pista).toHaveAttribute("aria-live", "off");
    await page.clock.runFor(INTERVALO + 100);
    await expect(punto(siguienteDe(conFoco))).toHaveAttribute("aria-current", "true");

    // 5. prefers-reduced-motion: sin autoplay y aria-live pasa a polite.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(pista).toHaveAttribute("aria-live", "polite");
    const sinMovimiento = await activa();
    await page.clock.runFor(INTERVALO * 2 + 100);
    expect(await activa()).toBe(sinMovimiento);
    await expect(pausar).toBeVisible();
  });
});
