// Tras un envío con errores, react-hook-form enfoca el primer campo inválido, pero WebKit (Safari en iPhone) no siempre
// lo desplaza a la vista: en pantallas chicas queda arriba del header fijo. Se centra el primer campo marcado con
// aria-invalid una vez pintado el estado de error.
export function revealFirstInvalid(target?: EventTarget | null) {
  const form = target instanceof Element ? (target.closest("form") ?? target) : null;
  if (!form) return;
  requestAnimationFrame(() => form.querySelector('[aria-invalid="true"]')?.scrollIntoView({ block: "center" }));
}

// Enfoca un control y lo centra en la pantalla, por la misma razón.
export function focusAndReveal(el: HTMLElement | null | undefined) {
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: "center" });
}
