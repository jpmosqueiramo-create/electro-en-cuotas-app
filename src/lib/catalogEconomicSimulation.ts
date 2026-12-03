import {contractAmountCents} from './contractCommercialPreparation';
import type { CatalogReferenceDraft } from './catalogReferenceEditor';
import { contractEconomics, contractSchedule } from './contractV2';
import { datedRate, loopContractDisclosure, modalPrice } from './loopContractDisclosure';
import type { LoopTariff } from './loopServiceTariffs';

import {mandateModalities} from './mandateModalities';
export function simulateCatalogPlan(draft:CatalogReferenceDraft, count:number, tariff:LoopTariff, revision:number, delivery:string, dueDay:number, other=0, cashOther=other, description="Adicional exclusivo de cuotas") {
  const category=draft.categoriaLogistica;
  if(!category || !draft.planesActivos[count]) throw Error('Revisá categoría y plan habilitado.');
  const terms=contractEconomics({costoProveedorSnapshot:Number(draft.costoProveedor),factoresSnapshot:draft.factoresPlanes}, count);
  const schedule=contractSchedule(terms,delivery,dueDay);
  const capital=contractAmountCents(terms.capitalAmount);
  const cash=modalPrice(capital,tariff,'cash',cashOther);
  const breakdown=loopContractDisclosure(capital,terms.contractTotal*100,{
    category,tariffRevision:revision,tariff,otherServicesCents:other,cftAnnualPercent:null,cftBasis:'',
    supplierTaxId:'',notePaymentPlace:'',noteDueDate:'',acceptanceChannel:'',proposalSentAt:'',clientAcceptedAt:'',
  },schedule);
  const times=schedule.map(row=>Date.parse(row.dueDate+'T00:00:00Z'));
  const payments=breakdown.amortization.map(row=>row.paymentCents);
  const representative=datedRate(cash.priceCents,times[0],times.map((_,i)=>times[0]+(i+1)*30*86400000),payments);
  const modalities=mandateModalities(breakdown,cashOther,description);
  const contractual=modalities.rate;
  return {terms,breakdown,cash,representative,contractual,modalities};
}

/** Publicidad: entrega en el día cero y pagos siguientes cada treinta días. */
export function advertisingCalendar(cashCents:number, payments:readonly number[]) {
  const days=payments.map((_,index)=>index*30);
  const annualRate=datedRate(cashCents,0,days.map(day=>day*86400000),payments);
  return {annualRate,days};
}
