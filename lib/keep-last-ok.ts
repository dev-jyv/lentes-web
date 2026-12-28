import {
  getCart, listAddresses, listPrescriptions, useGetCart, useListAddresses, useListPrescriptions,
} from "@/lib/api/generated/api";

class StatusError extends Error {}

// El mutator no lanza en 4xx/5xx, así que React Query guardaría esa respuesta encima de la última buena: una relectura
// fallida (al volver a la pestaña, por ejemplo) cambiaba el checkout por un error y se perdía lo escrito. Con esto cuenta
// como error de la consulta y los datos anteriores siguen en `data`. Solo se reintentan los fallos de red: ante un status
// de error se avisa al momento.
const keepLastOk = <T extends { status: number }>(read: (init: { signal: AbortSignal }) => Promise<T>) => ({
  queryFn: async ({ signal }: { signal: AbortSignal }) => {
    const res = await read({ signal });
    if (res.status !== 200) throw new StatusError(`status ${res.status}`);
    return res;
  },
  retry: (failures: number, error: unknown) => !(error instanceof StatusError) && failures < 3,
});

// Estas consultas siempre se leen con estos hooks, no con los generados: React Query comparte la caché entre las páginas, y
// una sola que guardara el error lo mostraría en todas.
export const useCart = () => useGetCart({ query: keepLastOk(getCart) });
export const useAddresses = () => useListAddresses({ query: keepLastOk(listAddresses) });
export const usePrescriptions = ({ enabled = true } = {}) => useListPrescriptions({ query: { ...keepLastOk(listPrescriptions), enabled } });

// Primera carga de esta pantalla. Sin datos, `isLoading` vuelve a ser verdadero en cada reintento: usarlo solo quitaría el
// aviso de error, con su botón, cada vez que se reintenta. Un fallo en una página anterior no cuenta.
export const isFirstLoad = (q: { isLoading: boolean; isFetchedAfterMount: boolean }) => q.isLoading && !q.isFetchedAfterMount;
