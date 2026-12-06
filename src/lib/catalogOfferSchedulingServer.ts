import type { Firestore } from "firebase-admin/firestore";
import { readScheduledOffer, readOffer, todayArgentina, type OfferDetails } from "./catalogOfferProjection";
import { preparePublicOfferRenewal } from "./catalogPublicInstallmentDisclosure";
import { assertCatalogReferenceId, CatalogPublicationError } from "./catalogPublicationContent";
import { contractValueHash } from "./contractIntegrityV2";
import { calendarDate } from "./contractV2";

export function catalogOfferSchedule(raw: FirebaseFirestore.DocumentData | undefined, today = todayArgentina()) {
  if (raw?.publicado !== true) return;
  const active = readScheduledOffer(raw.offer, raw.nextOffer, today);
  if (!active?.plans.length || active.until === "9999-12-31") return;
  const start = new Date(Date.parse(active.until) + 86_400_000).toISOString().slice(0, 10);
  const next = raw.nextOffer?.from === start ? readOffer(raw.nextOffer, start, true) : undefined;
  const source = contractValueHash({activeFrom:active.from,offer:raw.offer ?? null,nextOffer:raw.nextOffer ?? null});
  return {active, start, next, source};
}

export async function scheduleCatalogOffer(
  db: Pick<Firestore, "doc" | "runTransaction">, id: string, source: string, until: string,
) {
  assertCatalogReferenceId(id);
  if (!/^[a-f0-9]{64}$/.test(source)) {
    throw new CatalogPublicationError(400, "INVALID_OFFER_RENEWAL");
  }
  const end = calendarDate(until);
  return db.runTransaction(async tx => {
    const ref = db.doc(`catalogo_publico/${id}`);
    const raw = (await tx.get(ref)).data();
    const schedule = catalogOfferSchedule(raw);
    if (!schedule || schedule.source !== source) throw new CatalogPublicationError(409, "OFFER_RENEWAL_CHANGED");
    if (end < schedule.start) throw new CatalogPublicationError(400, "INVALID_OFFER_RENEWAL");
    let nextOffer: OfferDetails;
    try {
      ({nextOffer} = preparePublicOfferRenewal(schedule.active, {
        ...(schedule.next ?? schedule.active), from: schedule.start, until:end,
      }));
    } catch {
      throw new CatalogPublicationError(400, "OFFER_RENEWAL_TERMS_INVALID");
    }
    // Rotate the current slot only after a previously scheduled offer is active.
    const patch = raw?.offer?.from === schedule.active.from ? {nextOffer} : {offer:schedule.active,nextOffer};
    tx.update(ref, patch);
    return {from:nextOffer.from,until:nextOffer.until};
  });
}
