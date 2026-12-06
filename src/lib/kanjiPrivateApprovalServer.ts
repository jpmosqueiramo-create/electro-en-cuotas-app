import type {Firestore} from 'firebase-admin/firestore';
import {todayArgentina} from './catalogOfferProjection';
import {reviewCatalogOffer} from './catalogOfferReviewServer';
import {exact} from './contractV2';
import {KANJI_TARIFF_PRODUCT_ID} from './productTariff';
import {localEconomicEnvironment, productionKanjiTariffEnvironment, productTariffRoot} from './productTariffServer';

export class KanjiPrivateApprovalError extends Error {}

function evidence(value: unknown, label: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > 300 || /[<>\x00-\x1f]/.test(value)) {
    throw new KanjiPrivateApprovalError(`Completá ${label} con una referencia válida.`);
  }
  return value.trim();
}

function taxCents(value: unknown) {
  if (typeof value !== 'string' || !/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value)) {
    throw new KanjiPrivateApprovalError('Ingresá los importes fiscales en pesos, con hasta dos decimales.');
  }
  return Math.round(Number(value.replace(',', '.')) * 100);
}

export async function saveKanjiPrivateApproval(db: Firestore, id: string, actor: string, raw: unknown) {
  if (id !== KANJI_TARIFF_PRODUCT_ID || (!localEconomicEnvironment(db) && !productionKanjiTariffEnvironment(db))) {
    throw new KanjiPrivateApprovalError('La aprobación privada solo está habilitada para la Kanji KJH-204.');
  }
  const input = exact(raw, [
    'source', 'until', 'territory', 'availability', 'legalReference', 'fiscalReference',
    'supplierInvoice', 'supplierIndirectTax', 'otherServiceTaxes', 'financialReference', 'cashReference',
  ]);
  const {source, until} = input;
  if (typeof source !== 'string' || !/^[a-f0-9]{64}$/.test(source)) {
    throw new KanjiPrivateApprovalError('Volvé a abrir la vista previa para validar la revisión vigente.');
  }
  const savedAt = new Date().toISOString();
  const from = todayArgentina();
  if (typeof until !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(until) ||
      !Number.isFinite(Date.parse(until)) || new Date(until).toISOString().slice(0, 10) !== until || until < from) {
    throw new KanjiPrivateApprovalError('Ingresá una fecha de vigencia válida.');
  }
  const approval = {
    source, from, until, savedAt, scope: 'KANJI_PRIVATE_PREVIEW', approvedBy: actor,
    territory: evidence(input.territory, 'la cobertura'),
    availability: evidence(input.availability, 'la disponibilidad'),
    legalReference: evidence(input.legalReference, 'la referencia jurídica'),
    fiscalReference: evidence(input.fiscalReference, 'la referencia fiscal'),
    supplierInvoice: evidence(input.supplierInvoice, 'la factura del proveedor'),
    financialReference: evidence(input.financialReference, 'la referencia financiera'),
    cashReference: evidence(input.cashReference, 'el respaldo de contado'),
    supplierIndirectTaxCents: taxCents(input.supplierIndirectTax),
    otherServiceTaxesCents: taxCents(input.otherServiceTaxes),
    financialPolicy: 'ACT365_ENTREGA_30D_V1', approvedPlans: [8], cashEnabled: false, cashAvailable: true,
  };
  return db.runTransaction(async tx => {
    const product = await tx.get(db.doc(`productos/${id}`));
    if (!product.exists) throw new KanjiPrivateApprovalError('No se encontró la ficha privada de la Kanji.');
    const review = await reviewCatalogOffer(db, tx, id, product.data()!, true, approval);
    if (review.source !== source) throw new KanjiPrivateApprovalError('La referencia o la tarifa cambió. Volvé a abrir la vista previa.');
    if (review.planStatus[8] !== 'Completa' || review.offer?.plans[0]?.payment !== 389_000) {
      throw new KanjiPrivateApprovalError(`No se pudo validar el plan de 8 cuotas. ${review.planStatus[8] ?? 'Activá el plan y guardá la tarifa particular.'}`);
    }
    tx.set(db.doc(`${productTariffRoot}/${id}/publicationReview/privatePreview`), approval);
    return {source};
  });
}
