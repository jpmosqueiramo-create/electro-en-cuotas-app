import {datedRate,modalPrice,type LoopContractDisclosure} from './loopContractDisclosure';

export const modalitiesPackageId='loop-consolidated-v9-modalidades';
export function mandateModalities(x:LoopContractDisclosure,cashOther:number,description:string){
 const cash=modalPrice(x.capitalCents,x.tariff,'cash',cashOther);
 const extra=x.otherServicesCents-cashOther;
 if(extra<0 || (extra>0&&!description.trim()))throw Error('Identificá el cargo exclusivo de cuotas.');
 const exclusive=x.tariff.assistanceCents+extra;
 const charges=x.financeGrossCents+exclusive;
 if(cash.priceCents+charges!==x.totalCents)throw Error('Las modalidades no concilian.');
 const payments=x.amortization.map(row=>row.paymentCents);
 const times=x.amortization.map(row=>Date.parse(row.dueDate+'T00:00:00Z'));
 const rate=charges===0?0:datedRate(cash.priceCents,times[0],times,payments);
 return {policy:'CONTADO_COMERCIAL_CARGOS_EXCLUSIVOS_ACT365_V1',cashCents:cash.priceCents,cashServices:cash.serviceGrossCents,
   exclusive,planServices:x.serviceGrossCents,subtotal:x.cashPriceCents,charges,rate,assistance:x.tariff.assistanceCents,extra,description,finance:x.financeGrossCents};
}
export type MandateModalities=ReturnType<typeof mandateModalities>;
export function modalityRows(m:MandateModalities,money:(cents:number)=>string){
 return [
  ['Precio comercial de contado · pago íntegro contra entrega',money(m.cashCents)],
  ['Servicios aplicables al contado',money(m.cashServices)],
  ['Servicios exclusivos de cuotas',money(m.exclusive)],
  ['Total de servicios del plan en cuotas',money(m.planServices)],
  ['Subtotal del paquete contratado en cuotas antes de intereses',money(m.subtotal)],
  ['Financiación bruta contractual · intereses con IVA incluido',money(m.finance)],
  ['Base de cálculo del CFTEA simulado · contado comercial',money(m.cashCents)],
  ['Cargo computable · intereses brutos',money(m.finance)],
  ['Cargo computable · asistencia logística técnica exclusiva de cuotas',money(m.assistance)],
  ...(m.extra?[['Cargo exclusivo del plan · '+m.description,money(m.extra)]]:[]),
  ['Total de cargos computables, con IVA incluido',money(m.charges)],
  ['CFTEA simulado · fechas del plan, primera cuota en entrega, año de 365 días',(100*m.rate).toLocaleString('es-AR',{maximumFractionDigits:6})+' %']
 ];
}
