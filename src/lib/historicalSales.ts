import {calendarDate} from './contractV2';
import {financialSummary,type FinancialInstallment} from './operationFinancialV2';
import {argentinaBusinessDate} from './productionV2/businessDate';
export const HISTORICAL_SALES_VERSION='HISTORICAL_SALE_V1' as const;
/** A null due date means the original due date was not provided. Existing supplied dates are preserved. */
export type HistoricalInstallment = Omit<FinancialInstallment,'dueDate'> & {dueDate:string|null};
export interface HistoricalSaleInput {currency?:"ARS"|"USD";vendorId?:string;clientName:string;locality?:string;promisedOn?:string;followUpComment?:string;clientDocument:string;phone:string;product:string;saleDate:string;originalReference:string;notes:string;installments:(HistoricalInstallment&{paidCents:number;paidOn:string|null;receivedArsCents?:number})[];}
/** Optional V1 receipt written only by the explicit ADMIN commission command. Old sales need no migration. */
export interface HistoricalCommission {vendorId:string; vendorName:string; amountCents:number; baseCents:number; basisPoints:number; configurationId:string; movementId:string; recordedAt:string; recordedBy:string;}
export interface HistoricalSale {collectionCount?:number[];currency?:"ARS"|"USD";schemaVersion:typeof HISTORICAL_SALES_VERSION;id:string;revision:number;clientName:string;locality?:string;promisedOn?:string;followUpComment?:string;clientDocument:string;phone:string;product:string;saleDate:string;originalReference:string;notes:string;installments:HistoricalInstallment[];paidByInstallment:number[];lastPaidOnByInstallment:(string|null)[];createdAt:string;createdBy:string;updatedAt:string;updatedBy:string;vendorId?:string;vendorName?:string;commissionByInstallment?:Record<string,HistoricalCommission>;}
export interface HistoricalPayment {collectionNumber?:number;paymentGroup?:string;receivedArsCents?:number;id:string;installmentNumber:number;amountCents:number;paidOn:string;kind:'HISTORICAL'|'FOLLOW_UP';reference:string;recordedAt:string;recordedBy:string;reversedAt:string|null;reversedBy:string|null;reversalReason:string|null;}
export class HistoricalSaleError extends Error{}
export function historicalFail(message='Revisá los datos de la venta anterior.'):never{throw new HistoricalSaleError(message);}
export function historicalObject(value:unknown,keys:string[]){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join('|')!==[...keys].sort().join('|'))historicalFail();return value as Record<string,unknown>;}
export function historicalId(value:unknown){if(typeof value!=='string'||!/^[-a-zA-Z0-9_]{1,100}$/.test(value))historicalFail();return value;}
export function historicalText(value:unknown,max:number,required=false){if(typeof value!=='string'||value.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f<>]/.test(value)||required&&!value.trim())historicalFail();return value.trim().normalize('NFC');}
export function historicalAmount(value:unknown,positive=true){if(typeof value!=='number'||!Number.isSafeInteger(value)||(positive?value<=0:value<0)||value>1_000_000_000_000)historicalFail('Revisá el importe ingresado.');return value;}
export function historicalDate(value:unknown,today=argentinaBusinessDate()){try{calendarDate(value);}catch{historicalFail('Indicá una fecha válida.');}if(String(value)>today)historicalFail('La fecha de venta o pago no puede ser futura.');return String(value);}
export function historicalFollowUp(data:Record<string,unknown>){
 const locality=data.locality===undefined?'':historicalText(data.locality,120);
 const followUpComment=data.followUpComment===undefined?'':historicalText(data.followUpComment,1000);
 let promisedOn='';
 if(data.promisedOn!==undefined && data.promisedOn!==''){
  try{promisedOn=calendarDate(data.promisedOn);}catch{historicalFail('Ingresá una fecha válida para la promesa de pago.');}
 }
 return {...(locality?{locality}:{}),...(promisedOn?{promisedOn}:{}),...(followUpComment?{followUpComment}:{})};
}
export function parseHistoricalSale(value:unknown,today=argentinaBusinessDate()):HistoricalSaleInput{
 const optional=['currency','vendorId','locality','promisedOn','followUpComment'].filter(key=>value&&typeof value==='object'&&Object.hasOwn(value,key));
 const o=historicalObject(value,[...optional,'clientName','clientDocument','phone','product','saleDate','originalReference','notes','installments']);
 const currency=o.currency===undefined?'ARS':o.currency;
 if(currency!=='ARS'&&currency!=='USD')historicalFail('Moneda inválida.');
 const saleDate=historicalDate(o.saleDate,today);
 if(!Array.isArray(o.installments)||!o.installments.length||o.installments.length>120)historicalFail('Cargá entre 1 y 120 cuotas.');
 const installments=o.installments.map((raw,i)=>{const row=historicalObject(raw,[...(currency==='USD'&&raw?.paidCents?['receivedArsCents']:[]),'number','dueDate','amountCents','paidCents','paidOn']);if(row.number!==i+1)historicalFail('La numeración de cuotas debe ser consecutiva.');if(row.dueDate!==null){try{calendarDate(row.dueDate);}catch{historicalFail('Revisá los vencimientos.');}}const dueDate=row.dueDate===null?null:String(row.dueDate),amountCents=historicalAmount(row.amountCents),paidCents=historicalAmount(row.paidCents,false);if((dueDate!==null&&dueDate<saleDate)||paidCents>amountCents)historicalFail('Revisá vencimiento e importe pagado de cada cuota.');const paidOn=paidCents?historicalDate(row.paidOn,today):null;if(!paidCents&&row.paidOn!==null||paidOn&&paidOn<saleDate)historicalFail('La fecha del pago debe corresponder a la venta.');return {number:i+1,dueDate,amountCents,paidCents,paidOn,...(currency==="USD"&&paidCents?{receivedArsCents:historicalAmount(row.receivedArsCents)}:{})};});
 const knownDueDates=installments.flatMap(row=>row.dueDate?[row.dueDate]:[]);
 if(knownDueDates.some((dueDate,i)=>i>0&&dueDate<knownDueDates[i-1]))historicalFail('Ordená los vencimientos desde la primera cuota.');
 return {currency,...historicalFollowUp(o),...(o.vendorId?{vendorId:historicalId(o.vendorId)}:{}),clientName:historicalText(o.clientName,200,true),clientDocument:historicalText(o.clientDocument,50),phone:historicalText(o.phone,50),product:historicalText(o.product,300,true),saleDate,originalReference:historicalText(o.originalReference,100),notes:historicalText(o.notes,1000),installments};
}
/** Calendar suggestion only; imported monetary amounts are never repriced. Rows remain editable. */
export function historicalMonthlySchedule(first:string,count:number,amountCents:number){calendarDate(first);if(!Number.isInteger(count)||count<1||count>120)historicalFail('Elegí entre 1 y 120 cuotas.');historicalAmount(amountCents);const [y,m,d]=first.split('-').map(Number);return Array.from({length:count},(_,i)=>{const month=y*12+m-1+i,year=Math.floor(month/12),mm=month%12+1;if(year>9998)historicalFail('Fecha fuera de rango.');const day=Math.min(d,new Date(Date.UTC(year,mm,0)).getUTCDate());return {number:i+1,dueDate:`${year}-${String(mm).padStart(2,'0')}-${String(day).padStart(2,'0')}`,amountCents,paidCents:0,paidOn:null as string|null};});}
/** Reuse the existing installment balance engine; no factors, rates, taxes or new financial engine. */
export function historicalSummary(s:Pick<HistoricalSale,'installments'|'paidByInstallment'|'collectionCount'>,asOf=argentinaBusinessDate()){
 if(s.installments.length!==s.paidByInstallment.length)historicalFail('Saldo histórico inconsistente.');
 const summary=financialSummary({installments:s.installments,totalCents:s.installments.reduce((n,q)=>n+q.amountCents,0)},[{allocations:s.paidByInstallment.flatMap((amountCents,i)=>amountCents?[{installmentNumber:i+1,amountCents}]:[]),reversedAt:null}],asOf);
 let carried=0;
 const installments=summary.installments.map(row=>{
  const carryCents=row.balanceCents?carried:0;
  if(row.balanceCents){
   carried=(s.collectionCount?.[row.number-1]??row.paidCents)>0?carryCents+row.balanceCents:0;
  }
  return {...row,carryCents,collectionCents:row.balanceCents+carryCents};
 });
 return {...summary,installments};
}
export const historicalSearch=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();

/** Apply the prior partial balances shown on the selected row, then the current and later installments. */
export function historicalAllocation(sale:HistoricalSale,number:number,amount:number){
 const rows=historicalSummary(sale).installments;
 const selected=rows[number-1];
 if(!selected?.balanceCents)historicalFail('La cuota ya está pagada.');
 let carried=selected.carryCents;
 const earlier=rows.slice(0,number-1).reverse().filter(row=>{
  if(!carried||!row.balanceCents)return false;
  carried-=row.balanceCents;
  return true;
 }).reverse();
 let remaining=amount;
 const parts:{number:number;amountCents:number}[]=[];
 for(const row of [...earlier,...rows.slice(number-1)]){
  const applied=Math.min(remaining,row.balanceCents);
  if(applied)parts.push({number:row.number,amountCents:applied});
  remaining-=applied;
  if(!remaining)break;
 }
 if(remaining)historicalFail('El importe supera el saldo disponible para este pago.');
 return parts;
}

export type HistoricalPaymentOrder='paidOn'|'recordedAt';
export type HistoricalLastPayment=Pick<HistoricalPayment,'paidOn'|'recordedAt'|'amountCents'|'receivedArsCents'|'installmentNumber'>;
export function compareHistoricalLastPayments(a:{id:string;lastPayment?:HistoricalLastPayment|null},b:typeof a,field:HistoricalPaymentOrder){
 const first=a.lastPayment,second=b.lastPayment;
 if(!first||!second)return Number(!!second)-Number(!!first)||a.id.localeCompare(b.id);
 return second[field].localeCompare(first[field])||second.recordedAt.localeCompare(first.recordedAt)||a.id.localeCompare(b.id);
}

/** One calendar month after the last effective payment, capped at month end. */
export function historicalCollectionAge(sale:Pick<HistoricalSale,'saleDate'|'lastPaidOnByInstallment'>,balanceCents:number,asOf:string){
 const lastPaymentDate=sale.lastPaidOnByInstallment.reduce<string|null>((latest,date)=>date&&(!latest||date>latest)?date:latest,null);
 const since=lastPaymentDate??sale.saleDate;
 const [year,month,day]=since.split('-').map(Number);
 const lastDay=new Date(Date.UTC(year,month+1,0)).getUTCDate();
 const anniversary=new Date(Date.UTC(year,month,Math.min(day,lastDay))).toISOString().slice(0,10);
 return {since,lastPaymentDate,overdue:balanceCents>0&&asOf>anniversary};
}

type PromiseRow = Pick<HistoricalSale,'id'|'promisedOn'> & {summary:{balanceCents:number}};

export function compareHistoricalPromises(a:PromiseRow,b:PromiseRow,today:string){
 function priority(row:PromiseRow){
  if(!row.promisedOn || row.summary.balanceCents===0)return 3;
  if(row.promisedOn===today)return 0;
  return row.promisedOn<today?1:2;
 }
 const group=priority(a)-priority(b);
 return group || (priority(a)<3?(a.promisedOn??'').localeCompare(b.promisedOn??''):0) || a.id.localeCompare(b.id);
}
