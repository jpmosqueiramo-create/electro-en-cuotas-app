import type { LoopCategory, LoopTariff } from './loopServiceTariffs';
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
