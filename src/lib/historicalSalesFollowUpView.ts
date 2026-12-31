import {HISTORICAL_SHARE_LIMIT, type HistoricalSharedSale} from './historicalSalesSharing';

export interface HistoricalSharedPage {
 vendorName:string; expiresAt:string; items:HistoricalSharedSale[];
 nextOffset:number|null; unavailable:number;
}
export const historicalSaleOrders = [
 ['original','Orden del enlace'],
 ['payment-desc','Último pago: más reciente primero'],
 ['payment-asc','Último pago: más antiguo primero'],
 ['name-asc','Nombre: A a Z'], ['name-desc','Nombre: Z a A'],
 ['product-asc','Producto: A a Z'], ['product-desc','Producto: Z a A'],
] as const;
export type HistoricalSaleOrder = typeof historicalSaleOrders[number][0];
const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
const collator=new Intl.Collator('es',{sensitivity:'base',numeric:true});

export function filterHistoricalSales(items:HistoricalSharedSale[],query:string,order:HistoricalSaleOrder){
 const words=normalize(query).split(/\s+/).filter(Boolean);
 const result=items.filter(sale=>words.every(word=>normalize(sale.clientName+' '+sale.product).includes(word)));
 if(order==='original')return result;
 return result.sort((a,b)=>{
  let comparison=0;
  if(order.startsWith('payment-')){
   // Missing payment dates always stay last; never substitute the sale date.
   if(!a.lastPaymentDate||!b.lastPaymentDate){
    if(a.lastPaymentDate!==b.lastPaymentDate)return a.lastPaymentDate?-1:1;
   }else comparison=a.lastPaymentDate.localeCompare(b.lastPaymentDate);
  }else comparison=collator.compare(order.startsWith('name-')?a.clientName:a.product,order.startsWith('name-')?b.clientName:b.product);
  return (order.endsWith('-desc')?-comparison:comparison)||collator.compare(a.clientName,b.clientName)||a.id.localeCompare(b.id);
 });
}

/** Read only existing authorized projections. Never return a misleading partial search. */
export async function loadHistoricalSales(read:(offset:number)=>Promise<HistoricalSharedPage>,initial?:HistoricalSharedPage):Promise<HistoricalSharedPage>{
 let page=initial??await read(0),offset=0;
 const first=page,items=[...page.items];let unavailable=page.unavailable;
 while(page.nextOffset!==null){
  const next=page.nextOffset;
  if(!Number.isInteger(next)||next<=offset||next%25!==0||next>=HISTORICAL_SHARE_LIMIT)throw Error('No se pudo completar la lista de ventas. Actualizá el seguimiento.');
  offset=next;page=await read(offset);items.push(...page.items);unavailable+=page.unavailable;
  if(items.length>HISTORICAL_SHARE_LIMIT)throw Error('La lista de ventas supera el límite permitido.');
 }
 return {...first,items:[...new Map(items.map(item=>[item.id,item])).values()],nextOffset:null,unavailable};
}
