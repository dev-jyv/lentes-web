import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

// false en el HTML del servidor y hasta que React hidrata. Un formulario enviado antes no pasa por `onSubmit`: el navegador
// lo manda él mismo, así que los que llevan datos personales dejan su botón deshabilitado mientras tanto.
export function useHydrated() {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}
