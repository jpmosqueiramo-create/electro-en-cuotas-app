import {readCatalogHighlights} from "./catalogHighlights";
import {initialCatalogOffer} from "./catalogInitialOfferServer";
import {localEconomicEnvironment,productionKanjiTariffEnvironment} from "./productTariffServer";
import {KANJI_TARIFF_PRODUCT_ID} from "./productTariff";
import {createCatalogReferenceDraft} from './catalogReferenceEditor';
import {reviewCatalogOffer} from './catalogOfferReviewServer';
import {catalogOfferSchedule} from "./catalogOfferSchedulingServer";
import {contractValueHash} from './contractIntegrityV2';
import type { Firestore,Transaction } from "firebase-admin/firestore";
import {
  assertCatalogReferenceId,
  CatalogPublicationError,
  isCurrentCatalogProjection,
  fingerprintCatalogReference,
  prepareCatalogPublication,
} from "./catalogPublicationContent";

type PublicationStore = Pick<Firestore, "doc" | "runTransaction">;

export async function prepareOffer(db:PublicationStore,tx:Transaction,id:string,raw:FirebaseFirestore.DocumentData,privatePreview=false){
 const base=prepareCatalogPublication(id,raw);
 const production=process.env.CATALOG_OFFER_PUBLICATION==='APPROVED_V1' &&
   process.env.NODE_ENV==='production' && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID==='negocio-facil-page' &&
   (db as PublicationStore & {projectId?:string}).projectId==='negocio-facil-page' &&
   !process.env.FIRESTORE_EMULATOR_HOST && !process.env.FIREBASE_AUTH_EMULATOR_HOST;
 const privateKanji=privatePreview&&id===KANJI_TARIFF_PRODUCT_ID&&productionKanjiTariffEnvironment(db as Firestore);
 if(!localEconomicEnvironment(db as Firestore)&&!production&&!privateKanji)return {...base,review:undefined};
 const review=await reviewCatalogOffer(db as Firestore,tx,id,raw,privatePreview);
 let dto=base.dto;
 if(!dto && base.validation.errors.length===1 && base.validation.errors[0]==='planesActivos: se requiere al menos un plan' && (review.offer?.cashEnabled || review.consultation)){
  const {nombre,descripcion,imagenUrls}=createCatalogReferenceDraft(raw);
  dto={...readCatalogHighlights(raw),referenciaId:id,nombre,descripcion,imagenUrls,publicado:true,schemaVersion:1,planesPublicados:[]};
 }
 if(dto&&review.consultation){
  const projected={...dto,planesPublicados:[]};
  return {dto:projected,validation:{valid:true,errors:[]},fingerprint:contractValueHash({source:review.source,projected}),review};
 }
 if(!dto||!review.offer)return {...base,review};
 const projected={...dto,offer:review.offer,planesPublicados:review.offer.plans.map(p=>({cuotas:p.count,cuotaEstimada:p.payment/100}))};
 return {dto:projected,validation:{valid:true,errors:[]},fingerprint:contractValueHash({source:review.source,projected}),review};
}

function canPublishEstimate(prepared: Awaited<ReturnType<typeof prepareOffer>>, current: FirebaseFirestore.DocumentData | undefined) {
  const plans = prepared.dto?.planesPublicados;
  return !prepared.review && plans?.length === 1 && plans[0].cuotas === 12 &&
    (!current || (current.offer === undefined && current.planesPublicados?.length > 0));
}

/** Infraestructura servidor; callers HTTP deben autorizar mediante verifyAdminAuth. */
export async function previewCatalogReferencePublication(db: PublicationStore, id: string, initialTerms?: unknown) {
  assertCatalogReferenceId(id);
  return db.runTransaction(async transaction => {
    const privateSnapshot = await transaction.get(db.doc(`productos/${id}`));
    if (!privateSnapshot.exists) throw new CatalogPublicationError(404, "REFERENCE_NOT_FOUND");
    const current = await transaction.get(db.doc(`catalogo_publico/${id}`));
    if (initialTerms !== undefined) {
      const prepared = await initialCatalogOffer(db,transaction,id,privateSnapshot.data()!,current.exists,initialTerms);
      return {...prepared,referenciaId:id,privateOnly:false,initialOffer:prepared.dto.offer,hasPublicProjection:false,hasUnpublishedChanges:true,review:undefined};
    }
    const prepared = await prepareOffer(db,transaction,id,privateSnapshot.data()!,true);
    const synced = Array.isArray(current.data()?.enabledPlanCounts);
    const consultation = synced && current.data()?.enabledPlanCounts.length === 0 &&
      prepared.validation.errors.length === 1 && prepared.validation.errors[0].startsWith("planesActivos:");
    const base = synced ? prepareCatalogPublication(id,privateSnapshot.data()!).dto : null;
    return {
      referenciaId: id,
      ...prepared,
      ...(consultation ? {validation:{valid:true,errors:[]}} : {}),
      canPublish: id!==KANJI_TARIFF_PRODUCT_ID && !!(prepared.review?.offer || prepared.review?.consultation || canPublishEstimate(prepared, current.data())),
      ...(id===KANJI_TARIFF_PRODUCT_ID?{privateOnly:true,fingerprint:null}:{}),
      hasPublicProjection: current.exists,
      schedule: catalogOfferSchedule(current.data()),
      hasUnpublishedChanges: consultation ? false : base ? fingerprintCatalogReference(current.data() as typeof base) !== fingerprintCatalogReference(base) : !prepared.dto || (prepared.review?.offer ? !current.exists || contractValueHash(current.data())!==contractValueHash(prepared.dto) : !isCurrentCatalogProjection(current.data(), prepared.dto)),
    };
  });
}

export async function publishCatalogReference(
  db: PublicationStore, id: string, expectedFingerprint: string, initialTerms?: unknown,
) {
  assertCatalogReferenceId(id);
  if (typeof expectedFingerprint !== "string" || !/^[a-f0-9]{64}$/.test(expectedFingerprint)) {
    throw new CatalogPublicationError(400, "INVALID_EXPECTED_FINGERPRINT");
  }
  return db.runTransaction(async transaction => {
    const privateSnapshot = await transaction.get(db.doc(`productos/${id}`));
    if (!privateSnapshot.exists) throw new CatalogPublicationError(404, "REFERENCE_NOT_FOUND");
    if (initialTerms !== undefined) {
      const ref = db.doc(`catalogo_publico/${id}`);
      const current = await transaction.get(ref);
      if (current.exists && contractValueHash(current.data()) === expectedFingerprint) return {status:"ALREADY_CURRENT" as const,referenciaId:id,fingerprint:expectedFingerprint};
      const prepared = await initialCatalogOffer(db,transaction,id,privateSnapshot.data()!,current.exists,initialTerms);
      if (prepared.fingerprint !== expectedFingerprint) throw new CatalogPublicationError(409,"REFERENCE_CHANGED_SINCE_PREVIEW");
      transaction.set(ref,prepared.dto);
      return {status:"PUBLISHED" as const,referenciaId:id,fingerprint:prepared.fingerprint};
    }
    const prepared = await prepareOffer(db,transaction,id,privateSnapshot.data()!);
    if (!prepared.dto || !prepared.fingerprint) {
      throw new CatalogPublicationError(400, "INVALID_REFERENCE_FOR_PUBLICATION");
    }
    if (prepared.fingerprint !== expectedFingerprint) {
      throw new CatalogPublicationError(409, "REFERENCE_CHANGED_SINCE_PREVIEW");
    }
    const publicRef = db.doc(`catalogo_publico/${id}`);
    const current = await transaction.get(publicRef);
    if (prepared.review && !prepared.review.offer && !prepared.review.consultation)throw new CatalogPublicationError(409,"FINANCED_PUBLICATION_DISCLOSURES_INCOMPLETE");
    if (prepared.review ? current.exists && contractValueHash(current.data())===contractValueHash(prepared.dto) : isCurrentCatalogProjection(current.data(), prepared.dto)) {
      return { status: "ALREADY_CURRENT" as const, referenciaId: id, fingerprint: prepared.fingerprint };
    }
    if(!prepared.review?.offer&&!prepared.review?.consultation&&!canPublishEstimate(prepared, current.data()))throw new CatalogPublicationError(409,'OFFER_PUBLICATION_REVIEW_REQUIRED');
    // Reemplazo completo: sin merge, versiones paralelas ni metadata adicional.
    transaction.set(publicRef, prepared.dto);
    return { status: "PUBLISHED" as const, referenciaId: id, fingerprint: prepared.fingerprint };
  });
}

export async function unpublishCatalogReference(db: PublicationStore, id: string) {
  assertCatalogReferenceId(id);
  return db.runTransaction(async transaction => {
    const privateSnapshot = await transaction.get(db.doc(`productos/${id}`));
    if (!privateSnapshot.exists) throw new CatalogPublicationError(404, "REFERENCE_NOT_FOUND");
    const publicRef = db.doc(`catalogo_publico/${id}`);
    const current = await transaction.get(publicRef);
    if (!current.exists) return { status: "ALREADY_UNPUBLISHED" as const, referenciaId: id };
    transaction.delete(publicRef);
    return { status: "UNPUBLISHED" as const, referenciaId: id };
  });
}
