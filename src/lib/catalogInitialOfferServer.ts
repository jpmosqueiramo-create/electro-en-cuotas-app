import type {Firestore, Transaction} from "firebase-admin/firestore";
import {CatalogPublicationError, prepareCatalogPublication} from "./catalogPublicationContent";
import {contractValueHash} from "./contractIntegrityV2";
import {createCatalogReferenceDraft} from "./catalogReferenceEditor";
import {loopTariffsPath, parseLoopTariffConfiguration} from "./loopServiceTariffsServer";
import {KANJI_TARIFF_PRODUCT_ID} from "./productTariff";
import {productTariffRoot} from "./productTariffServer";
import {catalogEligibility} from "./catalogPlanEligibility";
import {modalPrice} from "./loopContractDisclosure";
import {contractAmountCents} from "./contractCommercialPreparation";
import {readOffer, todayArgentina} from "./catalogOfferProjection";

export async function initialCatalogOffer(db: Pick<Firestore,"doc">, tx: Transaction, id: string,
  raw: FirebaseFirestore.DocumentData, exists: boolean, terms: unknown) {
  if (exists || id === KANJI_TARIFF_PRODUCT_ID) throw new CatalogPublicationError(409,"INITIAL_OFFER_UNAVAILABLE");
  const base = prepareCatalogPublication(id,raw);
  const draft = createCatalogReferenceDraft(raw);
  if (!base.dto || !draft.categoriaLogistica) throw new CatalogPublicationError(400,"INITIAL_REFERENCE_INCOMPLETE");
  const root = productTariffRoot + "/" + id;
  const [general, particular, approval, batch] = await tx.getAll(db.doc(loopTariffsPath),db.doc(root),
    db.doc(root+"/publicationReview/current"),db.doc(productTariffRoot+"/_publicacion/publicationReview/lote"));
  if (particular.get("mode") === "PARTICULAR" || approval.exists || batch.get("items")?.[id]) {
    throw new CatalogPublicationError(409,"INITIAL_OFFER_UNAVAILABLE");
  }
  const tariff = parseLoopTariffConfiguration(general.data()).tariffs?.[draft.categoriaLogistica];
  if (!tariff) throw new CatalogPublicationError(400,"INITIAL_REFERENCE_INCOMPLETE");
  const {until,territory,availability} = (terms ?? {}) as Record<string,unknown>;
  if (typeof territory !== "string" || !territory.trim() || territory.length>300 ||
      typeof availability !== "string" || !availability.trim() || availability.length>300) {
    throw new CatalogPublicationError(400,"INVALID_INITIAL_TERMS");
  }
  const cost = Number(draft.costoProveedor);
  const plans = base.dto.planesPublicados.map(({cuotas,cuotaEstimada})=>{
    const calc = catalogEligibility(cost,cuotas,draft.factoresPlanes[cuotas],tariff);
    if (calc.minimum) throw new CatalogPublicationError(400,`El plan de ${cuotas} cuotas requiere al menos $ ${calc.minimum.payment.toLocaleString("es-AR")} por cuota.`);
    if ((calc.status !== "POSITIVA" && calc.status !== "CERO") || calc.payment !== cuotaEstimada) {
      throw new CatalogPublicationError(400,"INITIAL_REFERENCE_INCOMPLETE");
    }
    return {count:cuotas,payment:contractAmountCents(calc.payment),total:calc.total,calendar:"ENTREGA_30D",
      days:Array.from({length:cuotas},(_,i)=>i*30)};
  });
  const from = todayArgentina();
  const cash = modalPrice(contractAmountCents(cost),tariff,"cash",0).priceCents;
  const offer = readOffer({cash,cashEnabled:false,plans,from,until,territory:territory.trim(),availability:availability.trim()},from,true);
  if (!offer || offer.plans.length !== plans.length) throw new CatalogPublicationError(400,"INVALID_INITIAL_TERMS");
  const dto = {...base.dto,offer};
  return {...base,dto,fingerprint:contractValueHash(dto),canPublish:true};
}
