// Offline, private dry run. No Firebase client, write API or publication command.
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {createHash} from 'node:crypto';
import {createCatalogReferenceDraft} from '../src/lib/catalogReferenceEditor';
import {calcularPlanReferenciaCatalogo} from '../src/lib/catalogReference';
import {parseLoopTariffConfiguration} from '../src/lib/loopServiceTariffsServer';
import {activeProductTariff,type ProductTariffRevision} from '../src/lib/productTariff';
import {contractAmountCents} from '../src/lib/contractCommercialPreparation';
import {modalPrice} from '../src/lib/loopContractDisclosure';
import {advertisingCalendar,simulateCatalogPlan} from '../src/lib/catalogEconomicSimulation';

import {catalogOfferSource} from '../src/lib/catalogOfferSource';

const file=process.argv[2], snapshot=JSON.parse(readFileSync(file,'utf8')),d=snapshot.data;
const general=parseLoopTariffConfiguration(d.configuracion_general['configuracion_general/loop_tarifas_servicios']);
const delivery=snapshot.time.slice(0,10),due=9;
type Row=Record<string,string|number|boolean|null>;
const products:Row[]=[],plans:Row[]=[],publicOnly:Row[]=[];
for(const [key,raw] of Object.entries(d.productos) as [string,Record<string,unknown>][]){
 const id=key.slice('productos/'.length),draft=createCatalogReferenceDraft(raw);
 const pub=d.catalogo_publico['catalogo_publico/'+id];
 const category=draft.categoriaLogistica;
 const head=d.catalogo_tarifas_particulares['catalogo_tarifas_particulares/'+id] as ProductTariffRevision|undefined;
 const review=d.publicationReview['catalogo_tarifas_particulares/'+id+'/publicationReview/current'];
 const base={id,estado:raw.activo===false?'INACTIVO':raw.publicado===true?'PUBLICADO':'SIN_MARCA_PUBLICADO',visible:pub?.publicado===true,categoria:category??'',revisionGeneral:general.revision,revisionParticular:head?.revision??0};
 const product:Row={...base,nombre:pub?.nombre??'',capital:null,contado:null,serviciosContado:null,netoServiciosContado:null,ivaServiciosContado:null,serviciosCuotas:null,exclusivos:null,netoServiciosCuotas:null,ivaServiciosCuotas:null,subtotalCuotas:null,servicios:null,estadoCalculo:'PENDIENTE',respaldoFiscal:review?.fiscalReference?'REQUIERE_VERIFICACION':'NO_ACREDITADO'};
 products.push(product);
 const counts=Object.keys(draft.planesActivos).map(Number).filter(n=>draft.planesActivos[n]);
 for(const p of pub?.planesPublicados??[])if(!counts.includes(p.cuotas))publicOnly.push({id,n:p.cuotas,cuotaAnterior:contractAmountCents(p.cuotaEstimada),estado:'PUBLICADO_SIN_PLAN_PRIVADO_HABILITADO'});
 let tariff,extra,capital;
 try{
  capital=contractAmountCents(Number(draft.costoProveedor));
  if(!capital)throw Error('FALTA_COSTO');
  if(!category||!general.tariffs)throw Error('FALTAN_TARIFAS_O_CATEGORIA');
  const custom=activeProductTariff(head,category,snapshot.time);
  tariff=custom?.tariff??general.tariffs[category];extra=custom?.extra;
  const cash=modalPrice(capital,tariff,'cash',extra?.appliesTo==='BOTH'?extra.cents:0);
  const pack=modalPrice(capital,tariff,'installments',extra?.cents??0);
  const vat=cash.services.reduce((s,r)=>s+r.vatCents,0),planVat=pack.services.reduce((s,r)=>s+r.vatCents,0);
  Object.assign(product,{capital,contado:cash.priceCents,serviciosContado:cash.serviceGrossCents,netoServiciosContado:cash.serviceGrossCents-vat,ivaServiciosContado:vat,serviciosCuotas:pack.serviceGrossCents,exclusivos:pack.serviceGrossCents-cash.serviceGrossCents,netoServiciosCuotas:pack.serviceGrossCents-planVat,ivaServiciosCuotas:planVat,subtotalCuotas:pack.priceCents,servicios:pack.services.filter(r=>r.grossCents).map(r=>r.label).join(' / '),estadoCalculo:'COMPLETO'});
 }catch(e){product.estadoCalculo=(e as Error).message;}
 for(const n of counts){
  const previous=pub?.planesPublicados?.find((p:{cuotas:number})=>p.cuotas===n);
  const r:Row={...base,n,cuotaAnterior:previous?contractAmountCents(previous.cuotaEstimada):null,factor:draft.factoresPlanes[n],cuotaPropuesta:null,total:null,financiacionBruta:null,interesNeto:null,ivaFinanciero:null,tna:null,tea:null,cftea30:null,cftea0:null,cfteaPersonalizado:null,conciliado:false,estado:'',publicable:false};
  plans.push(r);
  try{
   if(!tariff||product.estadoCalculo!=='COMPLETO')throw Error(String(product.estadoCalculo));
   const factor=draft.factoresPlanes[n];
   if(!Number.isFinite(factor)||factor<=0)throw Error('FACTOR_INVALIDO');
   const commercial=calcularPlanReferenciaCatalogo({costoProveedor:Number(draft.costoProveedor),cuotas:n,factor});
   r.cuotaPropuesta=contractAmountCents(commercial.cuotaExhibidaCatalogo);r.total=n*r.cuotaPropuesta;
   r.financiacionBruta=r.total-Number(product.subtotalCuotas);
   if(r.financiacionBruta<0)throw Error('FINANCIACION_RESIDUAL_NEGATIVA');
   const s=simulateCatalogPlan(draft,n,tariff,general.revision,delivery,due,extra?.cents??0,extra?.appliesTo==='BOTH'?extra.cents:0,extra?.description);
   const b=s.breakdown,pay=b.amortization.map(x=>x.paymentCents);
   const candidate=advertisingCalendar(s.cash.priceCents,pay).annualRate;
   const reconciled=b.totalCents===r.total&&b.financeNetCents+b.financeVatCents===r.financiacionBruta&&s.cash.priceCents+s.modalities.charges===r.total&&b.amortization.at(-1)?.balanceCents===0;
   Object.assign(r,{interesNeto:b.financeNetCents,ivaFinanciero:b.financeVatCents,tna:b.nominalMonthlyAnnualRate===null?null:100*b.nominalMonthlyAnnualRate,tea:b.effectiveAnnualRate===null?null:100*b.effectiveAnnualRate,cftea30:s.representative*100,cftea0:candidate*100,cfteaPersonalizado:s.contractual*100,conciliado:reconciled,estado:reconciled?'COMPLETO':'NO_CONCILIA'});
  }catch(e){r.estado=(e as Error).message;}
 }
}
const dir=dirname(file);
function csv(name:string,rows:Row[]){
 const keys=Object.keys(rows[0]??{}),cell=(x:unknown)=>'"'+String(x??'').replaceAll('"','""')+'"';
 writeFileSync(join(dir,name),[keys.join(';'),...rows.map(r=>keys.map(k=>cell(r[k])).join(';'))].join('\n')+'\n',{mode:0o600});
}
csv('referencias.csv',products);csv('planes.csv',plans);csv('planes-solo-publicos.csv',publicOnly);
const ok=plans.filter(r=>r.conciliado),sets=(rows:Row[])=>new Set(rows.map(r=>r.id)).size;
console.log(JSON.stringify({fecha:snapshot.time,huella:createHash('sha256').update(readFileSync(file)).digest('hex'),referencias:products.length,contado:products.filter(p=>p.estadoCalculo==='COMPLETO').length,planes:plans.length,completos:ok.length,conPlan:sets(ok),conTodos:products.filter(p=>plans.some(r=>r.id===p.id)&&plans.filter(r=>r.id===p.id).every(r=>r.conciliado)).length,errores:[...new Set(plans.map(r=>r.estado))].map(e=>[e,plans.filter(r=>r.estado===e).length]),diferenciasCuota:plans.filter(r=>r.cuotaAnterior!==r.cuotaPropuesta).length,planesAusentes:plans.filter(r=>r.cuotaAnterior===null).length,fiscales:products.filter(r=>r.respaldoFiscal==='NO_ACREDITADO').length},null,2));

// Only a complete private snapshot can bind the editorial proposal to its source.
// No price, tariff or factor is copied into the approval document.
if(snapshot.fullCatalogDraft===true){
 const items:Record<string,{source:string;approvedPlans:number[];consultationOnly?:true}>={};
 for(const product of products){
  const id=String(product.id);
  if(!product.visible)continue;
  const raw=d.productos['productos/'+id],draft=createCatalogReferenceDraft(raw);
  const head=d.catalogo_tarifas_particulares['catalogo_tarifas_particulares/'+id];
  const approvedPlans=ok.filter(plan=>plan.id===id).map(plan=>Number(plan.n));
  if(head?.mode==='PARTICULAR')throw Error('Revisá la tarifa particular histórica antes de proponer un lote de tarifas generales.');
  items[id]={source:catalogOfferSource(id,draft,general.revision,head?.revision??null),approvedPlans,...(!approvedPlans.length?{consultationOnly:true as const}:{})};
 }
 const batch={scope:'CANDIDATE_CATALOG_OFFER',approvedBy:'',conditions:{
  from:'',until:'',territory:'',availability:'',legalReference:'',financialReference:'',
  financialPolicy:'ACT365_ENTREGA_30D_V1',cashAvailable:false,cashReference:'',cashEnabled:false,
  financedTaxException:false,financedTaxReference:''
 },items};
 writeFileSync(join(dir,'lote-editorial-candidato.json'),JSON.stringify(batch,null,2)+'\n',{mode:0o600});
}
