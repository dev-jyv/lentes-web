// Tras un envío con errores, react-hook-form enfoca el primer campo inválido, pero WebKit (Safari en iPhone) no siempre
// lo desplaza a la vista: en pantallas chicas queda arriba del header fijo. Este helper lo centra.
// react-hook-form llama a onInvalid, enfoca el campo justo después (en la misma tarea) y publica los errores, que React
// pinta en otra tarea. Así que en el siguiente cuadro el campo que react-hook-form enfocó ya es el bueno aunque
// aria-invalid todavía no esté: se usa ese. Solo cuenta si el foco cambió desde onInvalid; si no lo movió (campo
// desmontado o sin ref, o envío con Enter desde un campo válido), el foco sigue donde estaba el cliente y se espera un
// cuadro más para buscar el primero con aria-invalid.
const FIELD = 'input:not([type="submit"]):not([type="button"]), select, textarea, [role="combobox"]';

export function revealFirstInvalid(target?: EventTarget | null) {
  const form = target instanceof Element ? (target.closest("form") ?? target) : null;
  if (!form) return;
  const before = document.activeElement;
  requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active !== before && active instanceof HTMLElement && form.contains(active) && active.matches(FIELD)) {
      active.scrollIntoView({ block: "center" });
      return;
    }
    requestAnimationFrame(() => form.querySelector('[aria-invalid="true"]')?.scrollIntoView({ block: "center" }));
  });
}

// Enfoca un control y lo centra en la pantalla, por la misma razón.
export function focusAndReveal(el: HTMLElement | null | undefined) {
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: "center" });
}
