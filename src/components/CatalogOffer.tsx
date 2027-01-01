import { DeliveryWhatsAppButton } from './DeliveryCheck';
import Link from 'next/link';
import {MandateServices} from './MandateServices';

import type {OfferPlan as DisplayPlan} from '@/lib/catalogOfferProjection';
const money=(cents:number)=>(cents/100).toLocaleString('es-AR',{style:'currency',currency:'ARS'});
export function CatalogOffer({name,id,cash,plans=[],publishedPlans=[],cashEnabled=true,net,cashExtra,territory,availability,from,until,detail=false,preview=false}:{name:string;id?:string;cash?:number;cashEnabled?:boolean;plans?:DisplayPlan[];publishedPlans?:readonly {cuotas:number;cuotaEstimada:number}[];net?:number;cashExtra?:string;territory?:string;availability?:string;from?:string;until?:string;detail?:boolean;preview?:boolean}){
 const buttonClass = cash !== undefined ? 'public-button public-product-button' : 'public-button public-button-dark';
 const action = cash !== undefined ? 'Solicitar compra' : 'Consultar condiciones';
 if(cash===undefined && !plans.length && publishedPlans.length){
  const plan=publishedPlans.find(row=>row.cuotas===12)??(publishedPlans.length===1?publishedPlans[0]:undefined);
  return <section aria-label={'Condiciones de '+name}>
   {detail && publishedPlans.map(row => <p key={row.cuotas}>{row.cuotas} cuotas estimadas de <strong>{row.cuotaEstimada.toLocaleString('es-AR',{style:'currency',currency:'ARS'})}</strong></p>)}
   {detail && <><p>Precio de contado, precio sin impuestos nacionales, total contractual y costo financiero total efectivo anual (CFTEA) pendientes de confirmación para este producto.</p>
    <details className="catalog-conditions public-details"><summary>Servicios y condiciones</summary><MandateServices mode="plan"/><p>Compra por mandato sujeta a disponibilidad y aceptación de la propuesta.</p>
    <Link className="public-link" href="/terms">Condiciones de contratación y cobertura</Link></details></>}
   {!detail && publishedPlans.map(row=><p key={row.cuotas}>{row.cuotas} cuotas estimadas de <strong>{money(Math.round(row.cuotaEstimada*100))}</strong></p>)}
   {id&&<Link className="public-button public-product-button" href={'/solicitar?id='+encodeURIComponent(id)+(plan?'&cuotas='+plan.cuotas:'')}>Consultar condiciones</Link>}
  </section>;
 }
 return <section aria-label={'Condiciones de '+name} className="catalog-offer space-y-2">
 {preview&&<strong>Simulación privada · pendiente de publicación</strong>}
 {cash!==undefined&&<div className="catalog-cash">
   <span>Precio de contado</span>
   <strong>{money(cash)}</strong>
   {cashEnabled && (net!==undefined ? <small>PRECIO SIN IMPUESTOS NACIONALES {money(net)}</small> : preview && <small>Tratamiento fiscal pendiente</small>)}
 </div>}
 {detail && cash===undefined && !plans.length && <p>Consultá qué servicios se incluyen en la propuesta para este producto, su precio de contado y las condiciones disponibles.</p>}
 {plans.map(p=><div className="catalog-plan" key={p.count}>
   <strong>{p.count} cuotas de {money(p.payment)}</strong>
   <small>Total contractual {money(p.total)} · CFTEA {p.cftea.toLocaleString('es-AR',{maximumFractionDigits:2})} %</small>
 </div>)}
 {publishedPlans.filter(row => !plans.some(plan => plan.count === row.cuotas)).map(row =>
   <p key={row.cuotas}>{row.cuotas} cuotas estimadas de <strong>{money(Math.round(row.cuotaEstimada * 100))}</strong></p>
 )}
 <details className="catalog-conditions public-details">
   <summary>Servicios y condiciones</summary>
   <div id={detail ? "condiciones" : undefined}>
   {cashEnabled && cash!==undefined && <div><strong>Contado</strong><p>Pago completo contra entrega.</p><MandateServices mode="cash" extra={cashExtra}/></div>}
   {plans.map(p=><div key={p.count}>
     <strong>Plan de {p.count} cuotas</strong>
     {p.calendar==='ENTREGA_30D'?<p>Primera cuota contra entrega. Para el CFTEA se consideran las restantes cada 30 días, con base anual de 365 días. Los vencimientos efectivos se acuerdan en la propuesta.</p>:<><p>Primera cuota contra entrega el {p.delivery}. Último vencimiento el {p.lastDue}.</p><details><summary>Fechas de las cuotas</summary>{p.dates.join(" · ")}</details></>}
     <MandateServices mode="plan" extra={p.extra}/>
   </div>)}
   <p>Operación mediante mandato de compra, sujeta a disponibilidad del proveedor y aceptación previa de las condiciones de contratación.</p>
   {territory&&<p>Vigencia del {from} al {until} · {territory}. {availability}</p>}
   <Link className="public-link" href="/terms">Identificación de LOOP, condiciones de contratación y cobertura</Link>
   </div>
 </details>
 {cash!==undefined&&id&&<p className="catalog-legal-link">PARA MÁS INFORMACIÓN O LIMITACIONES APLICABLES CONSULTE EN <Link className="public-link" href={'/servicio-de-compra/'+encodeURIComponent(id)+'#condiciones'}>www.cuentahogar.com.ar</Link></p>}
 {!preview && <p>{id
   ? <a className={buttonClass} href={'/solicitar?id='+encodeURIComponent(id)+(plans.length===1?'&cuotas='+plans[0].count:'')}>{action}</a>
   : <DeliveryWhatsAppButton className={buttonClass}
       message={(cash!==undefined?'Quiero solicitar la compra por mandato de ':'Hola, quiero consultar las condiciones de ')+name+'.'}>
       {action}
     </DeliveryWhatsAppButton>}
 </p>}
 </section>;
}
