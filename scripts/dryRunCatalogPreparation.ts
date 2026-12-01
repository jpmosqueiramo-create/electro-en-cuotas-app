// Offline preparation only. Input files are detached snapshots. Output is Markdown.
import {readFileSync} from 'node:fs';
import {createCatalogReferenceDraft} from '../src/lib/catalogReferenceEditor';
import {parseLoopTariffConfiguration} from '../src/lib/loopServiceTariffsServer';
import {activeProductTariff,type ProductTariffRevision} from '../src/lib/productTariff';
import {simulateCatalogPlan} from '../src/lib/catalogEconomicSimulation';
import {datedRate,modalPrice} from '../src/lib/loopContractDisclosure';
import {contractAmountCents} from '../src/lib/contractCommercialPreparation';

type Item={referenciaId:string;nombre:string;planesPublicados:{cuotas:number;cuotaEstimada:number}[]};
type PrivateRow={product:Record<string,unknown>;override:ProductTariffRevision|null;fiscalEvidence:string|null};
type Export={tariffs:Parameters<typeof parseLoopTariffConfiguration>[0];asOf:string;delivery:string;dueDay:number;rows:Record<string,PrivateRow>};
const read=(path:string)=>JSON.parse(readFileSync(path,'utf8'));
const publicItems:Item[]=read(process.argv[2]).items;
const snapshot:Export|undefined=process.argv[3]?read(process.argv[3]):undefined;
const str=(s:unknown)=>String(s).replace(/[\r\n|]/g,' ');
const ars=(n:number)=>(n/100).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
const pct=(r:number)=>(100*r).toLocaleString('es-AR',{maximumFractionDigits:4});
function row(...v:unknown[]){return '| '+v.map(str).join(' | ')+' |';}
const fiscal:string[]=[],plans:string[]=[];
for(const item of publicItems){
 const record=snapshot?.rows[item.referenciaId];
 const missing='Sin base administrativa verificable';
 const blocked=(plan:Item['planesPublicados'][number],reason:string)=>row(item.referenciaId,plan.cuotas,ars(plan.cuotaEstimada*100),ars(plan.cuotaEstimada*plan.cuotas*100),'—','—','—',reason);
 if(!record||!snapshot){fiscal.push(row(item.referenciaId,item.nombre,'—','—','—','—','—',missing));plans.push(...item.planesPublicados.map(p=>blocked(p,missing)));continue;}
 try{
  const d=createCatalogReferenceDraft(record.product),config=parseLoopTariffConfiguration(snapshot.tariffs);
  if(!config.tariffs||!d.categoriaLogistica||!Object.hasOwn(record,'override')||!Number.isFinite(Date.parse(snapshot.asOf)))throw Error('Revisión, fecha o categoría faltante');
  if(record.override&&(record.override.productId!==item.referenciaId||record.override.validFrom>snapshot.asOf))throw Error('Revisión particular incompatible');
  const custom=activeProductTariff(record.override??undefined,d.categoriaLogistica,snapshot.asOf);
  const tariff=custom?.tariff??config.tariffs[d.categoriaLogistica],extra=custom?.extra;
  const cashOther=extra?.appliesTo==='BOTH'?extra.cents:0;
  const capital=contractAmountCents(Number(d.costoProveedor)),cash=modalPrice(capital,tariff,'cash',cashOther);
  const vat=cash.services.reduce((sum,r)=>sum+r.vatCents,0);
  fiscal.push(row(item.referenciaId,item.nombre,ars(capital),ars(cash.serviceGrossCents),ars(cash.serviceGrossCents-vat),ars(vat),ars(cash.priceCents),record.fiscalEvidence||'Falta respaldo fiscal'));
  const counts=new Set([...item.planesPublicados.map(p=>p.cuotas),...Object.entries(d.planesActivos).filter(([,on])=>on).map(([n])=>Number(n))]);
  for(const count of counts){
   const observed=item.planesPublicados.find(p=>p.cuotas===count);
   try{
    const s=simulateCatalogPlan(d,count,tariff,config.revision,snapshot.delivery,snapshot.dueDay,extra?.cents??0,cashOther,extra?.description);
    const payments=s.breakdown.amortization.map(r=>r.paymentCents),day0=Date.parse(snapshot.delivery+'T00:00:00Z');
    const atDelivery=datedRate(cash.priceCents,day0,payments.map((_,i)=>day0+30*i*86400000),payments);
    const reason=observed&&observed.cuotaEstimada!==s.terms.contractInstallmentAmount?'Difiere de la cuota pública': 'Simulado; requiere revisión de publicación';
    plans.push(row(item.referenciaId,count,ars(s.terms.contractInstallmentAmount*100),ars(s.breakdown.totalCents),pct(s.representative),pct(atDelivery),pct(s.contractual),reason+' · '+s.breakdown.services.filter(r=>r.grossCents).map(r=>r.label).join(', ')+' · IVA servicios '+ars(s.breakdown.serviceVatCents)+' · IVA financiero '+ars(s.breakdown.financeVatCents)));
   }catch(error){plans.push(row(item.referenciaId,count,'—','—','—','—','—',String(error)));}
  }
 }catch(error){fiscal.push(row(item.referenciaId,item.nombre,'—','—','—','—','—',String(error)));plans.push(...item.planesPublicados.map(p=>blocked(p,String(error))));}
}
console.log(['## Anexo por referencia · pesos','',row('Referencia','Producto','Capital','Servicios contado brutos','Servicios contado netos','IVA LOOP contado','Contado','Disponibilidad fiscal'),row(...Array(8).fill('---')),...fiscal,'','## Anexo por plan · pesos y tasas anuales porcentuales','','Sin exportación, cuota y suma se obtienen exclusivamente de la cuota pública estimada y su cantidad. Esa suma es informativa y no acredita un total contractual. Los guiones indican datos faltantes.','','| Referencia | Cuotas | Cuota | Suma o total verificado | A 30 días | Día cero + 30 | Personalizado | Estado |',row(...Array(8).fill('---')),...plans].join('\n'));
