// La API ordena la búsqueda por fecha de alta: "Biofinity" podía salir después de "Biofinity XR" o "Biofinity Toric".
// Se reordena por parecido con el texto buscado: nombre idéntico, luego nombre que empieza con el texto, luego el resto.
// El orden es estable: dentro de cada grupo se conserva el de la API.
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export function rankByQuery<T extends { name: string }>(items: T[], q: string): T[] {
  const needle = fold(q);
  if (!needle) return items;
  const score = (name: string) => {
    const n = fold(name);
    return n === needle ? 0 : n.startsWith(needle) ? 1 : 2;
  };
  return items.map((item, i) => ({ item, i, s: score(item.name) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.item);
}
