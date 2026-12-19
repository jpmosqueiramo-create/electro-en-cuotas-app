"use client";
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useAuth} from '@/components/AuthProvider';
import {PageHeader} from '@/components/PageHeader';
import {createBudgetReferenceDraft} from '@/lib/budgetReferenceDraft';
import type {BudgetOptionClientV2} from '@/lib/budgetReferenceV2';
const control='admin-control min-h-11 w-full rounded-xl border border-border-color bg-surface px-3 py-2';
const button='admin-control min-h-11 rounded-xl border border-border-color px-4 py-2 font-semibold disabled:opacity-40';
type Reference=Record<string,unknown>&{id:string;nombre:string};
export function DirectRequestWorkspace(){
 const {user}=useAuth();
 const [references,setReferences]=useState<Reference[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [input,setInput]=useState({productId:'',plan:0,name:'',whatsapp:'',locality:''});
 const [preview,setPreview]=useState<{fingerprint:string;view:BudgetOptionClientV2}|null>(null),[confirmed,setConfirmed]=useState(false);
 const [result,setResult]=useState<{id:string;source:string;sourceId:string;requestId:string;secret:string}|null>(null);
 const pending=useRef<Record<string,unknown>|null>(null),flight=useRef(false);
 useEffect(()=>{
  if(!user)return;let live=true;const abort=new AbortController();
  void (async()=>{try{const items:Reference[]=[];let cursor:string|null=null;
   do{const r:Response=await fetch('/api/admin/presupuestos-v2/references'+(cursor?'?cursor='+encodeURIComponent(cursor):''),{headers:{Authorization:'Bearer '+await user.getIdToken()},cache:'no-store',signal:abort.signal});if(!r.ok)throw Error('No se pudo consultar el catálogo.');const page:{items:Reference[];nextCursor:string|null}=await r.json();items.push(...page.items);cursor=page.nextCursor;}while(cursor);
   if(live)setReferences(items.filter(r=>r.activo!==false));
  }catch{if(live)setError('No se pudo consultar el catálogo. Volvé a abrir Solicitud directa.');}finally{if(live)setLoading(false);}})();return()=>{live=false;abort.abort();};
 },[user]);
 const reference=references.find(r=>r.id===input.productId),draft=reference?createBudgetReferenceDraft(reference):null;
 function change(next:typeof input){setInput(next);setPreview(null);setConfirmed(false);pending.current=null;}
 async function send(create:boolean){
  if(!user||flight.current)return;flight.current=true;setBusy(true);setError('');
  try{
   let body:unknown={action:'PREVIEW',input};
   if(create){if(!preview||!confirmed)throw Error('Revisá y confirmá la solicitud.');
    if(!pending.current){const bytes=crypto.getRandomValues(new Uint8Array(32));const secret=btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');pending.current={action:'CREATE',input,id:crypto.randomUUID(),requestId:crypto.randomUUID(),secret,fingerprint:preview.fingerprint,confirmed:true};}body=pending.current;
   }
   const r=await fetch('/api/admin/solicitudes/directa',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
   const data=await r.json();if(!r.ok)throw Error(data.error);if(create)setResult(data);else setPreview(data);
  }catch(e){setError(e instanceof Error?e.message:'No se pudo completar. Reintentá sin cambiar los datos.');}finally{flight.current=false;setBusy(false);}
 }
 const link=result?`${location.origin}/completar-datos/${result.requestId}#${result.secret}`:'';
 return <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-8"><Link className={button} href="/admin/solicitudes">Volver a Solicitudes</Link><PageHeader title="Solicitud directa" subtitle="Prepará un enlace para completar datos personales y laborales, sin enviar un presupuesto por separado."/>
 <p>Se conservarán las condiciones del Cotizador V2 y una solicitud de origen. El cliente deberá revisarlas y autorizar la gestión. No se aprueba la operación ni se formaliza un contrato automáticamente.</p>
 {error&&<p role="alert">{error}</p>}{error&&pending.current&&<p>Conservamos la identidad del intento para evitar duplicados. Reintentá la misma solicitud o <Link className="underline" href={`/admin/solicitudes/solicitudes_cuenta/budget_manual_${pending.current.id}`}>revisá el origen si ya quedó guardado</Link>.</p>}
 {result?<section className="space-y-4 rounded-xl border p-4"><h2 className="font-bold">Solicitud preparada</h2><p>Enlace privado válido por siete días. Compartilo únicamente con el destinatario.</p><label>Enlace para el cliente<input className={control} readOnly value={link}/></label><button className={button} onClick={()=>void navigator.clipboard.writeText(link).catch(()=>setError('Seleccioná el enlace y copialo.'))}>Copiar enlace</button><Link className={button} href={`/admin/solicitudes/${result.source}/${result.sourceId}`}>Abrir solicitud y revisar datos</Link></section>:<form className="space-y-4" onSubmit={e=>{e.preventDefault();void send(false);}}><fieldset className="space-y-4" disabled={busy||loading||!!pending.current}>
 <label className="block">Producto del catálogo<select name="productId" className={control} required value={input.productId} onChange={e=>change({...input,productId:e.target.value,plan:0})}><option value="">Seleccionar producto</option>{references.map(r=><option key={r.id} value={r.id}>{r.nombre}</option>)}</select></label>
 <p>Cantidad: 1 unidad. La cantidad y los datos definitivos se revisan al preparar el contrato.</p>
 <label className="block">Plan solicitado<select name="plan" className={control} required value={input.plan||''} onChange={e=>change({...input,plan:Number(e.target.value)})}><option value="">Seleccionar plan</option>{draft&&Object.entries(draft.planesActivos).filter(([,active])=>active).map(([n])=><option key={n} value={n}>{n} cuotas</option>)}</select></label>
 {([['name','Nombre del destinatario'],['whatsapp','WhatsApp'],['locality','Localidad (opcional)']] as const).map(([key,label])=><label key={key} className="block">{label}<input name={key} className={control} maxLength={200} required={key!=='locality'} value={input[key]} onChange={e=>change({...input,[key]:e.target.value})}/></label>)}
 <button className={button} type="submit">Revisar solicitud</button></fieldset>
 {preview&&<section className="space-y-3 rounded-xl border p-4" aria-label="Condiciones de la solicitud"><h2 className="font-bold">{preview.view.nombre}</h2><p>{input.name} · {input.whatsapp}</p>{preview.view.planesOfrecidos.map(p=><p key={p.cuotas}>{p.cuotas} cuotas estimadas de {p.cuotaEstimada.toLocaleString('es-AR',{style:'currency',currency:'ARS'})}</p>)}<p>Se guardará y emitirá una versión V2 interna con estas condiciones y se creará una solicitud en Solicitudes. No se envía ningún mensaje ni se registra aceptación del cliente.</p><label className="flex gap-3"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo crear la solicitud y su enlace con estas condiciones.</label><button className={button} type="button" disabled={busy||!confirmed} onClick={()=>void send(true)}>{busy?'Preparando…':pending.current?'Reintentar la misma solicitud':'Crear solicitud y enlace'}</button></section>}
 </form>}</main>;
}
