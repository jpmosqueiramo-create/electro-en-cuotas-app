// Older public listings have a model name but no published type.
const legacyTypes: readonly [string, RegExp][] = [
  ["Lavarropas", /\blavarropas?\b/],
  ["Lavasecarropas", /\blavasecarropas?\b/],
  ["Secarropas", /\bsecarropas?\b/],
  ["Batería de cocina", /\bbateria de cocina\b/],
  ["Cocina", /\bcocina\b/],
  ["Microondas", /\bmicroondas\b/],
  ["Horno eléctrico", /\bhorno\b/],
  ["Calefactor", /\b(calefactor|estufa|radiante de mica)\b/],
  ["Celulares", /\b(celular(?:es)?|samsung a\d+|moto edge)\b/],
  ["Heladera", /\bheladera\b/],
  ["Freezer", /\bfreezer\b/],
  ["Frigobar", /\bfrigobar\b/],
  ["Termotanque", /\btermotanque\b/],
  ["Smart TV", /\bsmart tv\b/],
  ["Pileta", /\bpileta\b/],
  ["Aire acondicionado", /\baire acondicionado\b/],
  ["Carpa", /\bcarpa\b/],
  ["Ventilador", /\bventilador\b/],
  ["Anafe", /\banafe\b/],
];

export function catalogProductType(product: { nombre: string; tipoProducto?: string }): string {
  const type = product.tipoProducto?.trim();
  if (type) return legacyTypes.find(([label]) => label.localeCompare(type, "es", { sensitivity: "base" }) === 0)?.[0] ?? type;
  const name = product.nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return legacyTypes.find(([, pattern]) => pattern.test(name))?.[0] ?? "Otros productos";
}
