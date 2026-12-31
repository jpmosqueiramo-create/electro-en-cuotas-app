// Etiquetas de presentación. Se aceptan las dos formas de las categorías guardadas
// y de los enlaces compartidos, sin cambiar las referencias de Firestore.
const categories: readonly [string, string, RegExp?][] = [
  // Para publicaciones sin tipo, conservar el orden de detección por nombre.
  ["Lavarropa", "Lavarropas", /\blavarropas?\b/],
  ["Lavasecarropa", "Lavasecarropas", /\blavasecarropas?\b/],
  ["Secarropa", "Secarropas", /\bsecarropas?\b/],
  ["Batería de cocina", "Baterías de cocina", /\bbateria de cocina\b/],
  ["Cocina", "Cocinas", /\bcocina\b/],
  ["Microonda", "Microondas", /\bmicroondas\b/],
  ["Horno eléctrico", "Hornos eléctricos", /\bhorno\b/],
  ["Calefactor", "Calefactores", /\b(calefactor|estufa|radiante de mica)\b/],
  ["Celular", "Celulares", /\b(celular(?:es)?|samsung a\d+|moto edge)\b/],
  ["Heladera", "Heladeras", /\bheladera\b/],
  ["Freezer", "Freezers", /\bfreezer\b/],
  ["Frigobar", "Frigobares", /\bfrigobar\b/],
  ["Termotanque", "Termotanques", /\btermotanque\b/],
  ["Smart TV", "Smart TVs", /\bsmart tv\b/],
  ["Pileta", "Piletas", /\bpileta\b/],
  ["Aire acondicionado", "Aires acondicionados", /\baire acondicionado\b/],
  ["Carpa", "Carpas", /\bcarpa\b/],
  ["Ventilador", "Ventiladores", /\bventilador\b/],
  ["Anafe", "Anafes", /\banafe\b/],
  ["Aspiradora", "Aspiradoras"],
  ["Balanza", "Balanzas"],
  ["Basurero", "Basureros"],
  ["Batidora", "Batidoras"],
  ["Bicicleta", "Bicicletas"],
  ["Bifera", "Biferas"],
  ["Cacerola", "Cacerolas"],
  ["Cafetera", "Cafeteras"],
  ["Cepillo modelador", "Cepillos modeladores"],
  ["Colchón", "Colchones"],
  ["Cortapelo", "Cortapelos"],
  ["Dispenser de agua", "Dispensers de agua"],
  ["Freidora de aire", "Freidoras de aire"],
  ["Gazebo", "Gazebos"],
  ["Licuadora", "Licuadoras"],
  ["Monopatín eléctrico", "Monopatines eléctricos"],
  ["Notebook", "Notebooks"],
  ["Olla", "Ollas"],
  ["Paellera", "Paelleras"],
  ["Parlante", "Parlantes"],
  ["Pava eléctrica", "Pavas eléctricas"],
  ["Planchita de pelo", "Planchitas de pelo"],
  ["Pochoclera", "Pochocleras"],
  ["Radio despertador", "Radios despertador"],
  ["Sartén", "Sartenes"],
  ["Secador de pelo", "Secadores de pelo"],
  ["Tablet", "Tablets"],
  ["Televisor", "Televisores"],
  ["Termo eléctrico", "Termos eléctricos"],
  ["Wok", "Woks"],
  ["Otro", "Otros"],
  ["Otro producto", "Otros productos"],
];

const key = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ");
const labels = new Map<string, string>();
const singulars = new Map<string, string>();
for (const [singular, plural] of categories) {
  labels.set(key(singular), plural);
  labels.set(key(plural), plural);
  singulars.set(plural, singular);
}

export const catalogTypeOptions = [...singulars.keys()].sort((a, b) => a.localeCompare(b, "es-AR"));

export function catalogCategoryLabel(value?: string | null) {
  const type = value?.trim() ?? "";
  return labels.get(key(type)) ?? type;
}

export function catalogCategorySearch(label: string) {
  return singulars.has(label) ? label + " " + singulars.get(label) : label;
}

export function catalogProductType(product: { nombre: string; tipoProducto?: string }): string {
  const type = catalogCategoryLabel(product.tipoProducto);
  if (type) return type;
  const name = key(product.nombre);
  return categories.find(([, , pattern]) => pattern?.test(name))?.[1] ?? "Otros productos";
}
