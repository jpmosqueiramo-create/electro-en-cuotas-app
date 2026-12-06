'use client';
import {modalityRows} from "@/lib/mandateModalities";
import {contractAmountCents} from '@/lib/contractCommercialPreparation';
import {CatalogOffer} from '../../CatalogOffer';
import {useAuth} from "@/components/AuthProvider";
import {activeProductTariff,KANJI_TARIFF,KANJI_TARIFF_PRODUCT_ID,type ProductTariffRevision} from "@/lib/productTariff";
import {useState} from 'react';
import type {CatalogReferenceDraft} from '@/lib/catalogReferenceEditor';
import {catalogEligibility,recommendation} from '@/lib/catalogPlanEligibility';
import {advertisingCalendar,simulateCatalogPlan} from '@/lib/catalogEconomicSimulation';
import {modalPrice} from '@/lib/loopContractDisclosure';
import type {LoopTariff,LoopTariffConfiguration} from '@/lib/loopServiceTariffs';

const pesos=(cents:number)=>(cents/100).toLocaleString('es-AR',{style:'currency',currency:'ARS'});
const percent=(rate:number|null)=>rate===null?'Sin plazo':(rate*100).toLocaleString('es-AR',{maximumFractionDigits:2})+' %';
const fields={managementCents:'Gestión',deliveryCents:'Recepción, depósito y entrega',assistanceCents:'Asistencia logística técnica'};
const keys=Object.keys(fields) as (keyof LoopTariff)[];
interface Persistence {productId:string|null;saved?:ProductTariffRevision;updated:(row:ProductTariffRevision)=>void}
export function CatalogEconomicPanel({draft,config,dirty,...persistence}:Persistence & {draft:CatalogReferenceDraft;config:LoopTariffConfiguration|null;dirty:boolean}){
 const tariff=draft.categoriaLogistica&&config?.tariffs?.[draft.categoriaLogistica];
 return <details data-economic-panel open={persistence.productId===null||undefined} className="space-y-3 rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Liquidación económica y financiera</summary>
 {tariff&&config?<Simulation key={[persistence.productId,draft.categoriaLogistica,config.revision,persistence.saved?.revision].join('-')} {...{draft,tariff,revision:config.revision,dirty,...persistence}}/>:<p>DATOS INSUFICIENTES · Contado pendiente de cálculo. Verificá la categoría y la revisión tarifaria guardada.</p>}</details>;
}
function Simulation({draft,tariff,revision,dirty,productId,saved,updated}:Persistence & {draft:CatalogReferenceDraft;tariff:LoopTariff;revision:number;dirty:boolean}){
 const [custom,setCustom]=useState<LoopTariff|null>(null);
 const [date,setDate]=useState(()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Argentina/Buenos_Aires'}));
 const [day,setDay]=useState(9);
 const {user}=useAuth();
 const kanjiPreset=productId===KANJI_TARIFF_PRODUCT_ID&&draft.categoriaLogistica==='A';
 const canPersist=process.env.NODE_ENV!=='production'||kanjiPreset;
 const mismatch=!!saved&&saved.mode==='PARTICULAR'&&saved.category!==draft.categoriaLogistica;
 const effective=mismatch?undefined:activeProductTariff(saved,draft.categoriaLogistica);
 const [reason,setReason]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [other,setOther]=useState(effective?.extra.cents??0);
 const [applies,setApplies]=useState<'BOTH'|'INSTALLMENTS'>(effective?.extra.appliesTo??'BOTH');
 async function persist(mode:'GENERAL'|'PARTICULAR'){
   if(!user||!productId||busy)return;
   setBusy(true);
   try{
    const r=await fetch('/api/admin/catalogo/tarifas-producto',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({
     commandId:crypto.randomUUID(),productId,category:draft.categoriaLogistica,generalRevision:revision,expectedRevision:saved?.revision??0,mode,reason,
     tariff:custom??tariff,extra:{description,cents:other,appliesTo:applies},validUntil:null})});
    const row=await r.json();if(!r.ok)throw Error(row.error);updated(row);
   }catch(e){setMessage(e instanceof Error?e.message:'No se pudo guardar.');}
   finally{setBusy(false);}
 }
 const [description,setDescription]=useState(effective?.extra.description??'');
 const active=custom??effective?.tariff??tariff;
 let capital=0;
 let cash;
 try{capital=contractAmountCents(Number(draft.costoProveedor));if(mismatch||other&&!description.trim())throw Error();cash=modalPrice(capital,active,'cash',applies==='BOTH'?other:0);}catch{}
 const eligibility=Object.entries(draft.planesActivos).filter(([,enabled])=>enabled).map(([key])=>{
   const n=Number(key);
   return catalogEligibility(Number(draft.costoProveedor),n,draft.factoresPlanes[n],mismatch || (other && !description.trim()) ? undefined : active,other);
 });
 return <div className="space-y-3 text-sm"><p>{draft.nombre} · {dirty?'Cambios pendientes de guardar':'Datos del editor'} · Categoría {draft.categoriaLogistica} · Revisión {revision} · {custom?(process.env.NODE_ENV==='production'?'Simulación temporal':'Simulación temporal · Cambios pendientes de guardar'):effective?'Configuración particular guardada · revisión '+effective.revision+' · origen general '+effective.generalRevision:'Tarifa general vigente'}</p>
 <section aria-label="Elegibilidad económica"><h3 className="font-semibold">Elegibilidad de los planes habilitados</h3>
 {eligibility.map(r=><div key={r.count} className="my-2"><strong>{r.count} cuotas · {r.status}</strong>
 {r.status==='CERO'&&<p>Sin intereses compensatorios.</p>}
 {r.minimum&&<><p>El plan de {r.count} cuotas no cubre el valor de adquisición y los servicios incluidos.</p>
 <p>Proveedor {pesos(r.capital)} · Servicios {pesos(r.services)} · Subtotal {pesos(r.subtotal)} · Total contractual {pesos(r.total)} · Diferencia {pesos(r.residual)}</p>
 <p><strong>Cuota mínima de cobertura: {pesos(r.minimum.payment*100)}</strong> · Factor actual {r.factor} · Factor mínimo efectivo {String(r.minimum.factor)}. Podés guardar el borrador y corregir el plan antes de publicarlo.</p></>}</div>)}
 {recommendation(eligibility)&&<p>{recommendation(eligibility)}</p>}</section>
 <button type="button" className="underline" onClick={()=>{setCustom(custom?null:{...(kanjiPreset?KANJI_TARIFF:active)});setOther(kanjiPreset?0:effective?.extra.cents??0);setDescription(kanjiPreset?'':effective?.extra.description??'');setApplies(kanjiPreset?'BOTH':effective?.extra.appliesTo??'BOTH');}}>{custom?(effective?'Descartar simulación':'Restablecer tarifas generales'):kanjiPreset?'Simular tarifa Kanji de $15.000':'Personalizar tarifas de este producto'}</button>
 <div className="grid gap-2 sm:grid-cols-3">{keys.map(k=><label key={k}>{fields[k]} · General {pesos(tariff[k])} · Aplicada {pesos(active[k])}{custom&&!kanjiPreset&&<input form="private-economic-simulation" className="w-full border p-2" aria-label={fields[k]} type="number" min="0" step=".01" value={Number.isFinite(custom[k])?custom[k]/100:''} onChange={e=>setCustom({...custom,[k]:Math.round(e.target.valueAsNumber*100)})}/>}</label>)}</div>
 {canPersist&&(custom||effective||mismatch)&&productId&&<div className="space-y-2"><label>Motivo del ajuste <input form="private-economic-simulation" value={reason} onChange={e=>setReason(e.target.value)}/></label>
 {custom&&<button type="button" disabled={busy||!reason.trim()||!cash} onClick={()=>void persist('PARTICULAR')}>Guardar tarifas particulares</button>}
 {(effective||mismatch)&&<button type="button" disabled={busy||!reason.trim()} onClick={()=>void persist('GENERAL')}>Restablecer tarifas generales</button>}</div>}
 {message&&<p role="alert">{message}</p>}
 {mismatch&&<p>La categoría cambió. Revisá el ajuste antes de calcular.</p>}
 {custom&&!kanjiPreset&&<div><label>Modalidad adicional <select value={applies} onChange={e=>setApplies(e.target.value as typeof applies)}><option value="BOTH">Ambas</option><option value="INSTALLMENTS">Solo cuotas</option></select></label><label>Otro servicio identificado <input form="private-economic-simulation" value={description} onChange={e=>setDescription(e.target.value)}/></label><label>Importe bruto <input form="private-economic-simulation" type="number" min="0" step=".01" value={Number.isFinite(other)?other/100:''} onChange={e=>setOther(Math.round(e.target.valueAsNumber*100))}/></label></div>}
 <p>Adquisición: {pesos(capital)} · {cash?'Servicios de contado: '+pesos(cash.serviceGrossCents)+' · Precio de contado: '+pesos(cash.priceCents):'Contado pendiente de cálculo'}</p>
 <div className="flex flex-wrap gap-3"><label>Entrega hipotética <input form="private-economic-simulation" type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>Día de vencimiento <input form="private-economic-simulation" type="number" min="1" max="31" value={day||''} onChange={e=>setDay(Number(e.target.value))}/></label></div>
 {cash&&Object.entries(draft.planesActivos).filter(([,enabled])=>enabled).map(([n])=>{
 try{
 const {terms,breakdown:b,representative,contractual,modalities}=simulateCatalogPlan(draft,Number(n),active,revision,date,day,other,applies==='BOTH'?other:0,description);
 const advertised=advertisingCalendar(cash.priceCents,b.amortization.map(row=>row.paymentCents)).annualRate;
 return <section key={n} className="rounded-lg border p-3"><h4 className="font-semibold">{n} cuotas de {pesos(terms.contractInstallmentAmount*100)} · Total {pesos(b.totalCents)}</h4>
 <p>Factor {terms.factorSnapshot} · CFTEA candidato para publicidad (entrega y luego cada 30 días) {percent(advertised)} · CFTEA con fechas contractuales {percent(contractual)} · Escenario comparativo histórico (primer pago a 30 días) {percent(representative)}</p>
 <dl>{modalityRows(modalities,pesos).map(([label,value])=><div key={label}>{label} · {value}</div>)}</dl>
 <details><summary>Liquidación y amortización · Conciliado</summary>
 <dl className="space-y-1">{b.services.filter(row=>row.grossCents>0).map(row=><div key={row.label}><dt className="font-semibold">{row.label}</dt><dd>Bruto {pesos(row.grossCents)} · Neto {pesos(row.netCents)} · IVA {pesos(row.vatCents)}</dd></div>)}</dl>
 <p>Servicios en cuotas {pesos(b.serviceGrossCents)} · Neto {pesos(b.serviceNetCents)} · IVA {pesos(b.serviceVatCents)}</p>
 <p>Capital antes del primer pago {pesos(b.cashPriceCents)} · Pago en entrega {pesos(b.amortization[0].paymentCents)} · Saldo posterior {pesos(b.amortization[0].balanceCents)}</p>
 <p>Financiación bruta {pesos(b.financeGrossCents)} · Interés neto {pesos(b.financeNetCents)} · IVA financiero {pesos(b.financeVatCents)}</p>
 <p>TEA implícita con IVA {percent(b.effectiveAnnualRate)} · TNA mensual equivalente con IVA {percent(b.nominalMonthlyAnnualRate)}</p>
 <div className="overflow-x-auto"><table><thead><tr>{['Cuota','Fecha','Pago','Capital','Interés neto','IVA','Saldo'].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{b.amortization.map(r=><tr key={r.installmentNumber}><td>{r.installmentNumber}</td><td>{r.dueDate}</td>{[r.paymentCents,r.principalCents,r.interestNetCents,r.interestVatCents,r.balanceCents].map((v,i)=><td key={i} className="whitespace-nowrap p-2">{pesos(v)}</td>)}</tr>)}</tbody></table></div></details>
 <details><summary>Vista previa privada de la oferta</summary><CatalogOffer preview name={draft.nombre} cash={cash.priceCents} cashExtra={applies==='BOTH'&&other?description:undefined} plans={[{count:Number(n),payment:terms.contractInstallmentAmount*100,total:b.totalCents,cftea:contractual*100,delivery:date,lastDue:b.originalFinalDate,dates:b.amortization.map(row=>row.dueDate),extra:other?description:undefined}]}/></details></section>;
 }catch(error){return <p key={n} role="status">{n} cuotas · Cálculo bloqueado: {error instanceof Error?error.message:'Revisá los parámetros.'}</p>;}
 })}</div>;
}
