import { adaptarReferenciaCatalogoLegacy } from "./catalogReference";

// productos.fechaActualizacionPrecio es un Timestamp opcional y privado.
// Los productos históricos sin fecha quedan sin registro hasta su próximo cambio de costo.
export function catalogCostChanged(original: Readonly<Record<string, unknown>> | undefined, cost: number) {
  return !original || adaptarReferenciaCatalogoLegacy("price", original).costoProveedor !== cost;
}

const priceDateFormatter = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});

export function formatCatalogPriceDate(value: unknown): string | null {
  if (!value || typeof value !== "object" || !("toDate" in value) || typeof value.toDate !== "function") return null;
  const date: unknown = value.toDate();
  return date instanceof Date && Number.isFinite(date.getTime()) ? priceDateFormatter.format(date) : null;
}
