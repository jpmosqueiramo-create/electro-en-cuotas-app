import { createHash } from "node:crypto";
import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";
import { readOffer } from "./catalogOfferProjection";
import { assertCatalogReferenceId } from "./catalogPublicationContent";
import { parsePublicCatalogReference } from "./publicCatalogContract";

export const withdrawalLimit = 400;

export type WithdrawalPreview = {
  digest: string;
  rows: { id: string; name: string; remaining: number[] }[];
  blocked: { id: string; name: string; reason: string }[];
};

export class WithdrawalError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function withdrawalInput(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WithdrawalError(400, "Solicitud inválida.");
  const { action, ids, term, digest } = value as Record<string, unknown>;
  if ((action !== "PREVIEW" && action !== "APPLY") || !Array.isArray(ids) || !ids.length ||
      ids.length > withdrawalLimit || new Set(ids).size !== ids.length ||
      typeof term !== "number" || !Number.isInteger(term) || term < 1 || term > 18 ||
      (action === "APPLY" && (typeof digest !== "string" || !/^[a-f0-9]{64}$/.test(digest)))) {
    throw new WithdrawalError(400, `Elegí un plazo válido y hasta ${withdrawalLimit} productos.`);
  }
  try { ids.forEach(assertCatalogReferenceId); }
  catch { throw new WithdrawalError(400, "La selección contiene un identificador inválido."); }
  return { action, ids: (ids as string[]).slice().sort(), term, digest };
}

function planWithdrawal(ids: string[], term: number, snapshots: DocumentSnapshot[]) {
  const rows: WithdrawalPreview["rows"] = [];
  const blocked: WithdrawalPreview["blocked"] = [];
  const writes: { ref: DocumentSnapshot["ref"]; patch: FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData> }[] = [];
  for (const [index, id] of ids.entries()) {
    const original = snapshots[index].data();
    const published = snapshots[ids.length + index];
    const raw = published.data();
    if (raw?.publicado !== true) continue;
    const current = parsePublicCatalogReference(id, raw);
    const name = current?.nombre ?? id;
    if (!current) {
      if (raw.offer === undefined && Array.isArray(raw.planesPublicados) && raw.planesPublicados.length === 0) continue;
      blocked.push({ id, name, reason: "Publicación inválida. Revisá la referencia." });
      continue;
    }
    if (raw.nextOffer !== undefined) {
      const first = typeof raw.offer?.from === "string" ? readOffer(raw.offer, raw.offer.from, true) : undefined;
      const next = typeof raw.nextOffer?.from === "string" ? readOffer(raw.nextOffer, raw.nextOffer.from, true) : undefined;
      if (!first || !next) {
        blocked.push({ id, name, reason: "Los datos de la oferta requieren revisión." });
        continue;
      }
      const estimates = Array.isArray(raw.estimatedPlanCounts) ? raw.estimatedPlanCounts : [];
      if (![...first.plans, ...next.plans].some(plan => plan.count === term) && !estimates.includes(term)) continue;
      if (!original || original.planesActivos?.[term] === true) {
        blocked.push({ id, name, reason: original ? "El plazo sigue habilitado en la ficha." : "No se encontró la ficha privada." });
        continue;
      }
      const firstPlans = first.plans.filter(plan => plan.count !== term);
      const nextPlans = next.plans.filter(plan => plan.count !== term);
      const isEnabled = (plan: {count:number}) => original.planesActivos?.[plan.count] === true;
      if (!firstPlans.some(isEnabled) || !nextPlans.some(isEnabled)) {
        blocked.push({ id, name, reason: "Debe quedar al menos un plazo habilitado por vigencia." });
        continue;
      }
      const kept = current.planesPublicados.filter(plan => plan.cuotas !== term);
      rows.push({ id, name, remaining: kept.map(plan => plan.cuotas) });
      writes.push({ ref: published.ref, patch: {
        planesPublicados: raw.planesPublicados.filter((plan: {cuotas:number}) => plan.cuotas !== term),
        estimatedPlanCounts: estimates.filter(count => count !== term),
        "offer.plans": firstPlans,
        "nextOffer.plans": nextPlans,
      } });
      continue;
    }
    if (!current.planesPublicados.some(plan => plan.cuotas === term)) continue;
    if (!original || original.planesActivos?.[term] === true) {
      blocked.push({ id, name, reason: original ? "El plazo sigue habilitado en la ficha." : "No se encontró la ficha privada." });
      continue;
    }
    const kept = current.planesPublicados.filter(plan => plan.cuotas !== term);
    if (!kept.some(plan => original.planesActivos?.[plan.cuotas] === true)) {
      blocked.push({ id, name, reason: "Debe quedar al menos un plazo publicado y habilitado en la ficha." });
      continue;
    }
    const patch: FirebaseFirestore.UpdateData<FirebaseFirestore.DocumentData> = { planesPublicados: kept };
    if (raw.offer !== undefined) {
      const offer = readOffer(raw.offer);
      if (!offer || offer.plans.length !== current.planesPublicados.length ||
          offer.plans.some(plan => !current.planesPublicados.some(entry => entry.cuotas === plan.count && entry.cuotaEstimada === plan.payment / 100))) {
        blocked.push({ id, name, reason: "Los datos de la oferta requieren revisión." });
        continue;
      }
      patch["offer.plans"] = offer.plans.filter(plan => plan.count !== term);
    }
    rows.push({ id, name, remaining: kept.map(plan => plan.cuotas) });
    writes.push({ ref: published.ref, patch });
  }
  const versions = snapshots.map(snapshot => snapshot.updateTime
    ? [snapshot.updateTime.seconds, snapshot.updateTime.nanoseconds]
    : null);
  const digest = createHash("sha256").update(JSON.stringify({ ids, term, versions, rows, blocked })).digest("hex");
  return { preview: { digest, rows, blocked }, writes };
}

export async function withdrawCatalogPlans(db: Firestore, input: ReturnType<typeof withdrawalInput>) {
  const { ids, term, action, digest } = input;
  const refs = [
    ...ids.map(id => db.doc(`productos/${id}`)),
    ...ids.map(id => db.doc(`catalogo_publico/${id}`)),
  ];
  if (action === "PREVIEW") return planWithdrawal(ids, term, await db.getAll(...refs)).preview;

  return db.runTransaction(async transaction => {
    const { preview, writes } = planWithdrawal(ids, term, await transaction.getAll(...refs));
    if (preview.digest !== digest) {
      throw new WithdrawalError(409, "El catálogo cambió desde la vista previa. Volvé a revisar antes de publicar.");
    }
    for (const { ref, patch } of writes) transaction.update(ref, patch);
    return { count: writes.length };
  });
}
