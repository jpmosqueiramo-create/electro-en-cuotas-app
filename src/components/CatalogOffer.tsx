import Link from 'next/link';
import {MandateServices} from './MandateServices';

import type {OfferPlan as DisplayPlan} from '@/lib/catalogOfferProjection';
const money=(cents:number)=>(cents/100).toLocaleString('es-AR',{style:'currency',currency:'ARS'});
export function CatalogOffer({name,id,cash,plans=[],publishedPlans=[],cashEnabled=true,net,cashExtra,territory,availability,from,until,preview=false}:{name:string;id?:string;cash?:number;cashEnabled?:boolean;plans?:DisplayPlan[];publishedPlans?:readonly {cuotas:number;cuotaEstimada:number}[];net?:number;cashExtra?:string;territory?:string;availability?:string;from?:string;until?:string;preview?:boolean}){
 if(cash===undefined && !plans.length && publishedPlans.length){
  const plan=publishedPlans.find(row=>row.cuotas===12);
  return <section aria-label={'Condiciones de '+name}>
   {plan?<p>12 cuotas estimadas de <strong>{plan.cuotaEstimada.toLocaleString('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0})}</strong></p>:<p>Consultá los planes disponibles</p>}
   {id&&<Link className="public-button public-button-dark" href={'/solicitar?id='+encodeURIComponent(id)+(plan?'&cuotas=12':'')}>Solicitar gestión de compra</Link>}
  </section>;
 }
 return <section aria-label={'Condiciones de '+name} className="space-y-2">
 {preview&&<strong>Simulación privada · pendiente de publicación</strong>}
 {cash!==undefined&&<><p>Precio de contado <strong>{money(cash)}</strong></p>
 {cashEnabled&&<><p>Pago completo contra entrega.</p>{net!==undefined?<small>PRECIO SIN IMPUESTOS NACIONALES {money(net)}</small>:preview&&<small>Tratamiento fiscal pendiente</small>}
 <MandateServices mode="cash" extra={cashExtra}/></>}</>}
 {plans.map(p=><div key={p.count}><strong>{p.count} cuotas de {money(p.payment)}</strong><p>Total contractual {money(p.total)} · CFTEA {p.cftea.toLocaleString('es-AR',{maximumFractionDigits:2})} %</p>
 <p>Primera cuota contra entrega el {p.delivery}. Último vencimiento el {p.lastDue}.</p><details className="public-details"><summary>Fechas de las cuotas</summary>{p.dates.join(" · ")}</details><MandateServices mode="plan" extra={p.extra}/></div>)}
 <p className="public-note">Operación mediante mandato de compra, sujeta a disponibilidad del proveedor y aceptación previa de las condiciones de contratación.</p>
 {territory&&<p className="public-note">Vigencia del {from} al {until} · {territory}. {availability}</p>}
 <Link className="public-link" href="/terms">{cash===undefined?"Condiciones de contratación y cobertura":"PARA MÁS INFORMACIÓN O LIMITACIONES APLICABLES CONSULTE EN www.cuentahogar.com.ar/terms"}</Link>
 {!preview&&<p><a className="public-button public-button-dark" href={id?'/solicitar?id='+encodeURIComponent(id):'https://wa.me/5491125659686?text='+encodeURIComponent((cash!==undefined?'Quiero solicitar la compra por mandato de ':'Hola, quiero consultar las condiciones de ')+name+'.')}>{cash!==undefined?'SOLICITAR COMPRA':'Consultar condiciones'}</a></p>}
 </section>;
}
