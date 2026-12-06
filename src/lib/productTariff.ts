import type { LoopCategory, LoopTariff } from './loopServiceTariffs';

export const KANJI_TARIFF_PRODUCT_ID = 'carga_6d462bd0101026d2b4244fc56c4cf04ddd0962a1';
export const KANJI_TARIFF: Readonly<LoopTariff> = {
  managementCents: 800_000,
  deliveryCents: 500_000,
  assistanceCents: 200_000,
};

export function isKanjiTariff(category: unknown, tariff: LoopTariff, additionalCents: number) {
  return category === 'A' && additionalCents === 0 &&
    tariff.managementCents === KANJI_TARIFF.managementCents &&
    tariff.deliveryCents === KANJI_TARIFF.deliveryCents &&
    tariff.assistanceCents === KANJI_TARIFF.assistanceCents;
}
export interface ProductTariffRevision {
  schemaVersion: 1;
  productId: string;
  revision: number;
  mode: 'GENERAL'|'PARTICULAR';
  category: LoopCategory;
  generalRevision: number;
  general: LoopTariff;
  tariff: LoopTariff;
  extra: {description:string; cents:number; appliesTo:'BOTH'|'INSTALLMENTS'};
  reason: string;
  actor: string;
  validFrom: string;
  validUntil: string|null;
}
export function activeProductTariff(row:ProductTariffRevision|undefined, category:unknown, now=new Date().toISOString()){
  if(!row || row.mode==='GENERAL' || (row.validUntil && row.validUntil<=now))return undefined;
  if(row.category!==category)throw Error('Revisá la categoría del ajuste particular.');
  return row;
}
