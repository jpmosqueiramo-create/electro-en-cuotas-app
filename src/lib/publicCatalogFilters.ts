import { catalogHighlights } from "./catalogHighlights";
import { catalogProductType } from "./catalogProductType";
import type { PublicOfferReference } from "./catalogOfferProjection";

const collator = new Intl.Collator("es-AR", { sensitivity: "base", numeric: true });
const knownBrands = new Set([
  "ALPACA", "ATMA", "BESTWAY", "BGH", "CODINI", "DAEWOO", "DREAN", "ELECTRA", "ENOVA",
  "ESCORIAL", "FUTURA", "GARMA", "HARRISON", "HITACHI", "KACEMASTER", "KANJI", "LG",
  "LILIANA", "LONGVIE", "NEBA", "NOBLEX", "PHILCO", "SIAM", "SOUL", "TELEFUNKEN",
  "TRAMONTINA", "UNIVERSAL", "USMAN", "VITTA", "WANKE", "WESTINGHOUSE",
]);

export function catalogBrand(product: PublicOfferReference) {
  const prefix = product.nombre.trim().match(/^([\p{L}\p{N}]+)\b/u)?.[1].toUpperCase() ?? "";
  return knownBrands.has(prefix) ? prefix : "";
}

export function sortedCatalogValues(values: string[]) {
  return [...new Set(values.filter(Boolean))].sort(collator.compare);
}

const amountSorts = [
  ["cash", "Precio de contado"],
  ["12", "Importe de cuota (12 cuotas)"],
  ["8", "Importe de cuota (8 cuotas)"],
] as const;
type AmountKey = typeof amountSorts[number][0];

function amount(product: PublicOfferReference, key: AmountKey) {
  if (key === "cash") return product.offer?.cashEnabled ? product.offer.cash : undefined;
  const plan = product.planesPublicados.find(plan => plan.cuotas === Number(key));
  return plan && Math.round(plan.cuotaEstimada * 100);
}

export function catalogSortOptions(products: PublicOfferReference[]) {
  return [
    { value: "", label: "Nombre del producto" },
    { value: "brand", label: "Marca (A–Z)" },
    { value: "type", label: "Tipo de producto (A–Z)" },
    ...amountSorts.filter(([key]) => products.some(product => amount(product, key) !== undefined))
      .flatMap(([key, label]) => [
        { value: key + "-asc", label: label + ": menor a mayor" },
        { value: key + "-desc", label: label + ": mayor a menor" },
      ]),
  ];
}

const keys = ["q", "tipo", "marca", "orden", "seleccion"] as const;
export type CatalogFilterKey = typeof keys[number];

export function catalogQuery(params: Pick<URLSearchParams, "get">) {
  const query = new URLSearchParams();
  for (const key of keys) {
    const value = params.get(key)?.slice(0, 120);
    if (value) query.set(key, value);
  }
  return query.toString();
}

const normalizeSearch = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function filterPublicCatalog(products: PublicOfferReference[], params: URLSearchParams) {
  const search = normalizeSearch(params.get("q") ?? "").trim();
  const type = params.get("tipo");
  const brand = params.get("marca");
  const sort = params.get("orden");
  const highlight = catalogHighlights.find(({key}) => key === params.get("seleccion"));
  const [amountKey, direction] = sort?.split("-") ?? [];
  const price = amountSorts.find(([key]) => key === amountKey)?.[0];
  return products.filter(product => {
    const productType = catalogProductType(product);
    const productBrand = catalogBrand(product);
    return (!highlight || product[highlight.key] === true) && (!type || productType === type) && (!brand || productBrand === brand) &&
      (!search || normalizeSearch([product.nombre, product.descripcion, productType, productBrand].join(" ")).includes(search));
  }).sort((a, b) => {
    const byName = collator.compare(a.nombre, b.nombre);
    if (sort === "type") return collator.compare(catalogProductType(a), catalogProductType(b)) || byName;
    if (sort === "brand") {
      const brandA = catalogBrand(a);
      const brandB = catalogBrand(b);
      return Number(!brandA) - Number(!brandB) || collator.compare(brandA, brandB) || byName;
    }
    if (!price) return byName;
    const aAmount = amount(a, price);
    const bAmount = amount(b, price);
    if (aAmount === undefined || bAmount === undefined) return Number(aAmount === undefined) - Number(bAmount === undefined) || byName;
    return (direction === "desc" ? bAmount - aAmount : aAmount - bAmount) || byName;
  });
}
