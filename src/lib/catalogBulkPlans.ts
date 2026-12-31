import {
  adaptarReferenciaCatalogoLegacy,
  calcularPlanReferenciaCatalogo,
  CATALOGO_REFERENCIA_FACTORES_DEFAULT,
} from "./catalogReference";

export const catalogPlanTerms = Array.from({ length: 18 }, (_, index) => index + 1);

export type CatalogBulkPlanChange = {
  terms: readonly number[];
  enabled?: boolean;
  factor?: number;
};

function planMap(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
}

export function buildCatalogBulkPlanPatch(
  product: Readonly<Record<string, unknown>>,
  { terms, enabled, factor }: CatalogBulkPlanChange,
): Record<string, unknown> {
  if (!terms.length || terms.some(term => !catalogPlanTerms.includes(term))) {
    throw new Error("Elegí plazos de 1 a 18 cuotas.");
  }
  if (factor !== undefined && (!Number.isFinite(factor) || factor <= 0)) {
    throw new Error("Ingresá un factor mayor a cero.");
  }

  const current = adaptarReferenciaCatalogoLegacy("bulk", product);
  const plans = planMap(product.planesActivos);
  const factors = planMap(product.factoresPlanes);
  const patch: Record<string, unknown> = {};

  for (const term of terms) {
    const active = current.planesActivos[term] === true;
    const nextActive = enabled ?? active;
    const storeEnabled = enabled !== undefined && enabled !== active;
    const selectedFactor = term === 12 ? 3 : factor;
    const storeFactor = selectedFactor !== undefined && factors[term] !== selectedFactor;
    if (!storeEnabled && !storeFactor) continue;

    if (nextActive) {
      const nextFactor = selectedFactor ?? current.factoresPlanes[term] ?? CATALOGO_REFERENCIA_FACTORES_DEFAULT[term];
      try {
        const plan = calcularPlanReferenciaCatalogo({
          costoProveedor: current.costoProveedor,
          cuotas: term,
          factor: nextFactor,
        });
        if (term === 8 || term === 12) patch[`cuota${term}`] = plan.cuotaExhibidaCatalogo;
      } catch {
        throw new Error(`Revisá el costo y el factor de ${current.nombre || "la referencia"} para el plan de ${term} cuotas.`);
      }
    }
    if (storeEnabled) {
      plans[term] = enabled;
      patch.planesActivos = plans;
    }
    if (storeFactor) {
      factors[term] = selectedFactor;
      patch.factoresPlanes = factors;
    }
  }
  return patch;
}
