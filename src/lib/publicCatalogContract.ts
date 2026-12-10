import {readCatalogHighlights} from "./catalogHighlights";
import {readOffer,readScheduledOffer,todayArgentina,type PublicOfferReference} from './catalogOfferProjection';
import type { CatalogReferencePublic } from "./catalogReference";

export function isPublicReferenceId(id: unknown): id is string {
  return typeof id === "string" && !!id.trim() && id === id.trim() &&
    id !== "." && id !== ".." && !/[/\\\u0000-\u001f\u007f]/.test(id) &&
    !/^__.*__$/.test(id) && new TextEncoder().encode(id).length <= 1500;
}

/** Nueva allowlist en cada frontera: no transporta campos privados. */
export function parsePublicCatalogReference(id: string, input: unknown, allowConsultation=false, today=todayArgentina()): PublicOfferReference | null {
  if (!isPublicReferenceId(id) || !input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  if (raw.referenciaId !== id || raw.publicado !== true || raw.schemaVersion !== 1 ||
      typeof raw.nombre !== "string" || !raw.nombre.trim() || typeof raw.descripcion !== "string" ||
      !Array.isArray(raw.imagenUrls) || raw.imagenUrls.length < 1 || raw.imagenUrls.length > 4 ||
      raw.imagenUrls.some(url => typeof url !== "string" || !url.trim()) ||
      !Array.isArray(raw.planesPublicados) || (!allowConsultation && !raw.planesPublicados.length)) return null;
  const seen = new Set<number>();
  const planesPublicados: CatalogReferencePublic["planesPublicados"] = [];
  for (const entry of raw.planesPublicados) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const plan = entry as Record<string, unknown>;
    if (typeof plan.cuotas !== "number" || !Number.isInteger(plan.cuotas) || plan.cuotas < 1 || plan.cuotas > 18 ||
        seen.has(plan.cuotas) || typeof plan.cuotaEstimada !== "number" || !Number.isFinite(plan.cuotaEstimada) || plan.cuotaEstimada <= 0) return null;
    seen.add(plan.cuotas);
    planesPublicados.push({ cuotas: plan.cuotas, cuotaEstimada: plan.cuotaEstimada });
  }
  const hasRenewal = raw.nextOffer !== undefined;
  const activeOffer = hasRenewal
    ? readScheduledOffer(raw.offer,raw.nextOffer,today)
    : allowConsultation ? readOffer(raw.offer,today) : undefined;
  const enabled = Array.isArray(raw.enabledPlanCounts) ? raw.enabledPlanCounts : undefined;
  if (activeOffer && enabled) activeOffer.plans = activeOffer.plans.filter(plan => enabled.includes(plan.count));
  const offer = allowConsultation && (activeOffer?.cashEnabled || activeOffer?.plans.length) ? activeOffer : undefined;
  // Existing publications retain their already-disclosed estimates during the partial rollout.
  // An expired or invalid reviewed offer must never fall back to estimated installments.
  const mode = process.env.NEXT_PUBLIC_CATALOG_RELEASE_MODE;
  const legacy = raw.offer === undefined && (mode === 'preserve-published' ||
    (!mode && process.env.NODE_ENV === 'production'));
  const estimatedCounts = raw.estimatedPlanCounts;
  const estimates = (allowConsultation || hasRenewal) && Array.isArray(estimatedCounts)
    ? planesPublicados.filter(plan => estimatedCounts.includes(plan.cuotas) && (!enabled || enabled.includes(plan.cuotas)))
    : [];
  const reviewedPlans = (activeOffer?.plans ?? []).map(plan => ({
    cuotas: plan.count, cuotaEstimada: plan.payment / 100,
  }));
  const publishedPlans = (!allowConsultation && !hasRenewal) || legacy ? planesPublicados : [
    ...reviewedPlans,
    ...estimates.filter(plan => !reviewedPlans.some(reviewed => reviewed.cuotas === plan.cuotas)),
  ];
  return {
    ...readCatalogHighlights(raw),
    ...(typeof raw.tipoProducto === "string" && raw.tipoProducto.trim() ? {tipoProducto: raw.tipoProducto.trim().slice(0, 100)} : {}),
    ...(offer ? {offer} : {}),
    ...(estimates.length ? {estimatedPlanCounts: estimates.map(plan => plan.cuotas)} : {}),
    referenciaId: id, nombre: raw.nombre, descripcion: raw.descripcion,
    imagenUrls: raw.imagenUrls.map(url => String(url)),
    planesPublicados: publishedPlans.sort((a,b) => a.cuotas-b.cuotas),
    publicado: true, schemaVersion: 1,
  };
}

export function selectPublishedPlan(reference: CatalogReferencePublic, requested?: string | null): string {
  if (requested && reference.planesPublicados.some(plan => String(plan.cuotas) === requested)) return requested;
  return reference.planesPublicados.some(plan => plan.cuotas === 12) ? "12" : "";
}
export function publicCatalogSelection(reference: CatalogReferencePublic, cuotas: string) {
  const plan = reference.planesPublicados.find(plan => String(plan.cuotas) === cuotas);
  if (!plan) throw new Error("El plan ya no está disponible para esta referencia.");
  return { productoId: reference.referenciaId, productoNombre: reference.nombre,
    planElegido: String(plan.cuotas), montoCuota: plan.cuotaEstimada };
}

// catalogo_publico.enabledPlanCounts (number[], optional) selects the plans
// enabled by the administrator across both saved offer windows. Only the save
// transaction writes it. Older publications omit it and retain all their plans.
// Clients receive filtered plans through the DTO, so no migration is required.
