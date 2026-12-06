import type {Firestore, Transaction} from "firebase-admin/firestore";
import type {CatalogReferenceDraft} from "./catalogReferenceEditor";
import {catalogEligibility} from "./catalogPlanEligibility";
import {readOffer, todayArgentina, type OfferDetails} from "./catalogOfferProjection";
import {loopTariffsPath, parseLoopTariffConfiguration} from "./loopServiceTariffsServer";
import {activeProductTariff, isKanjiTariff, KANJI_TARIFF_PRODUCT_ID, type ProductTariffRevision} from "./productTariff";
import {localEconomicEnvironment, productTariffRoot} from "./productTariffServer";
import {contractAmountCents} from "./contractCommercialPreparation";
import {modalPrice} from "./loopContractDisclosure";
import type {CatalogReferencePublic} from "./catalogReference";

export async function repriceCatalogOffers(
  db: Firestore, tx: Transaction, id: string, current: FirebaseFirestore.DocumentData,
  draft: CatalogReferenceDraft, costChanged: boolean, factorsChanged: readonly number[],
) {
  const today = todayArgentina();
  const currentOffer = readOffer(current.offer, current.offer?.from);
  const scheduledOffer = readOffer(current.nextOffer, current.nextOffer?.from);
  if (!Array.isArray(current.planesPublicados) || !currentOffer || currentOffer.plans.length !== current.offer.plans.length ||
      (current.nextOffer !== undefined && (!scheduledOffer || scheduledOffer.plans.length !== current.nextOffer.plans.length))) return {};
  if (scheduledOffer && scheduledOffer.from <= currentOffer.until) return {};
  const active = scheduledOffer && scheduledOffer.from <= today ? scheduledOffer : currentOffer;
  if (!readOffer(active,today) || !draft.categoriaLogistica) return {};

  const [general,particular] = await tx.getAll(db.doc(loopTariffsPath),db.doc(`${productTariffRoot}/${id}`));
  const config = parseLoopTariffConfiguration(general.data());
  const saved = particular.data() as ProductTariffRevision | undefined;
  const kanji = id === KANJI_TARIFF_PRODUCT_ID;
  if (kanji && (!saved || saved.productId !== id || !isKanjiTariff(saved.category,saved.tariff,saved.extra.cents))) return {};
  const override = kanji || localEconomicEnvironment(db) ? activeProductTariff(saved,draft.categoriaLogistica) : undefined;
  if (kanji && !override) return {};
  const tariff = override?.tariff ?? config.tariffs?.[draft.categoriaLogistica];
  if (!tariff) return {};

  const cost = Number(draft.costoProveedor);
  const extra = override?.extra;
  const cash = modalPrice(contractAmountCents(cost),tariff,"cash",extra?.appliesTo === "BOTH" ? extra.cents : 0).priceCents;
  const affected = new Set(factorsChanged);
  const enabled = Array.isArray(current.enabledPlanCounts) ? new Set(current.enabledPlanCounts) : undefined;
  const minimumByTerm = new Map<number,number>();
  function reprice(offer: OfferDetails) {
    const plans = offer.plans.filter(plan=>!enabled || enabled.has(plan.count));
    const changesCash = offer.cash !== cash;
    if (changesCash && offer.cashEnabled) return;
    if (override?.validUntil && override.validUntil.slice(0,10) <= offer.until) return;
    const updated = plans.map(plan=>{
      if (!costChanged && !changesCash && !affected.has(plan.count)) return plan;
      const calculation = catalogEligibility(cost,plan.count,draft.factoresPlanes[plan.count],tariff,extra?.cents);
      if (calculation.minimum) minimumByTerm.set(plan.count,calculation.minimum.payment);
      if (calculation.status !== "CERO" && calculation.status !== "POSITIVA") return;
      return {...plan,payment:contractAmountCents(calculation.payment),total:calculation.total};
    });
    if (updated.some(plan=>!plan)) return;
    const result = readOffer({...offer,cash,plans:updated},offer.from,true);
    return result?.plans.length === plans.length ? result : undefined;
  }

  const offer = active === scheduledOffer ? currentOffer : reprice(currentOffer);
  const nextOffer = scheduledOffer ? reprice(scheduledOffer) : undefined;
  if (!offer || (scheduledOffer && !nextOffer)) return {minimum:[...minimumByTerm].map(([count,payment])=>({count,payment}))};
  const visible = active === scheduledOffer ? nextOffer! : offer;
  const byTerm = new Map<number, CatalogReferencePublic["planesPublicados"][number]>(
    (current.planesPublicados as CatalogReferencePublic["planesPublicados"]).map(plan=>[plan.cuotas,plan]),
  );
  for (const plan of visible.plans) byTerm.set(plan.count,{cuotas:plan.count,cuotaEstimada:plan.payment / 100});
  return {patch:{offer,...(nextOffer ? {nextOffer} : {}),planesPublicados:[...byTerm.values()].sort((a,b)=>a.cuotas-b.cuotas)}};
}
