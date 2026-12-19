'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import type {BudgetOptionClientV2} from '@/lib/budgetReferenceV2';
import type {PublicOfferReference} from '@/lib/catalogOfferProjection';
const endpoint='/api/afiliado/solicitudes/directa';
const control='min-h-11 w-full min-w-0 rounded-xl border border-border-color bg-surface px-3 py-2';
const button='min-h-11 rounded-xl border border-border-color bg-surface px-4 py-2 font-semibold text-brand-primary disabled:opacity-40';
function token(){return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');}
function useDirectRequest(){
 const {user}=useAuth();
 return useCallback(async(body?:unknown)=>{
  if(!user)throw Error('Ingresá con tu cuenta de vendedor afiliado.');
  const r=await fetch(endpoint,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+await user.getIdToken(),...(body?{'Content-Type':'application/json'}:{})},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});
  const data=await r.json();if(!r.ok)throw Error(data.error??'No se pudo completar.');return data;
 },[user]);
}
export function AffiliateDirectRequest({product,plan,onClose,onCreated}:{product:PublicOfferReference;plan:number;onClose:()=>void;onCreated:()=>void}){
 const call=useDirectRequest();
 const [input,setInput]=useState({productId:product.referenciaId,plan,name:'',whatsapp:'',locality:''});
 const [preview,setPreview]=useState<{fingerprint:string;view:BudgetOptionClientV2}|null>(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[link,setLink]=useState('');
 const flight=useRef(false),pending=useRef<Record<string,unknown>|null>(null);
 function change(next:typeof input){setInput(next);setPreview(null);setConfirmed(false);}
 async function act(create:boolean){
  if(flight.current)return;flight.current=true;setBusy(true);setError('');
  try{if(create){
   if(!preview||!confirmed)throw Error('Revisá y confirmá las condiciones.');
   pending.current??={action:'CREATE',input,id:crypto.randomUUID(),requestId:crypto.randomUUID(),secret:token(),fingerprint:preview.fingerprint,confirmed:true};
   const r=await call(pending.current);setLink(`${location.origin}/completar-datos/${r.requestId}#${r.secret}`);onCreated();
  }else setPreview(await call({action:'PREVIEW',input}));
  }catch(e){setError(e instanceof Error?e.message:'No se pudo completar. Reintentá la misma solicitud.');}finally{flight.current=false;setBusy(false);}
 }
 return <section className="min-w-0 space-y-4 rounded-2xl border border-border-color bg-surface p-4" data-testid="affiliate-direct-request"><h3 className="text-xl font-bold">Solicitud directa para mi cliente</h3><p>{product.nombre} · 1 unidad · {plan} cuotas</p><p>El cliente revisará las condiciones y completará sus datos personales y laborales desde un enlace privado. La evaluación y el contrato quedan a cargo de Administración.</p>
 {error&&<p role="alert">{error}</p>}
 {link?<><label className="block">Enlace privado para el cliente<input className={control} aria-label="Enlace de solicitud directa" readOnly value={link}/></label><p>Vigencia: siete días. Compartilo solo con el destinatario.</p><button type="button" className={button} onClick={()=>void navigator.clipboard.writeText(link).catch(()=>setError('Seleccioná el enlace y copialo manualmente.'))}>Copiar enlace</button></>:<form className="space-y-4" onSubmit={e=>{e.preventDefault();void act(false);}}><fieldset className="space-y-3" disabled={busy||!!pending.current}>
 {([['name','Nombre del cliente'],['whatsapp','WhatsApp del cliente'],['locality','Localidad (opcional)']] as const).map(([key,label])=><label key={key} className="block">{label}<input name={key} className={control} maxLength={200} required={key!=='locality'} value={input[key]} onChange={e=>change({...input,[key]:e.target.value})}/></label>)}
 <button className={button} type="submit">Revisar solicitud</button></fieldset>
 {preview&&<div className="space-y-3 rounded-xl border p-4" data-testid="affiliate-direct-preview"><p>{preview.view.nombre}</p>{preview.view.planesOfrecidos.map(p=><p key={p.cuotas}>{p.cuotas} cuotas estimadas de {p.cuotaEstimada.toLocaleString('es-AR',{style:'currency',currency:'ARS'})}</p>)}<p>Se creará una solicitud asociada a tu cuenta y se conservarán estas condiciones V2. No se aprueba un contrato ni se registra aceptación o pago del cliente.</p><label className="flex items-start gap-3"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo preparar la solicitud para este cliente con estas condiciones.</label><button className={button} type="button" disabled={busy||!confirmed} onClick={()=>void act(true)}>{busy?'Preparando…':pending.current?'Reintentar la misma solicitud':'Crear enlace para el cliente'}</button></div>}
 {!!pending.current&&<p className="text-sm">Si la respuesta se interrumpe, reintentá la misma solicitud. También podés buscarla en Mis solicitudes directas; no la dupliques.</p>}
 </form>}
 <button type="button" disabled={busy} className={button} onClick={onClose}>Volver al catálogo</button></section>;
}
interface OwnRequest {id:string;clientName:string;productName:string;plan:number;status:string;requestId:string|null;expiresAt:string|null}
export function AffiliateDirectRequestHistory({revision}:{revision:number}){
 const call=useDirectRequest(),{user}=useAuth();
 const [rows,setRows]=useState<OwnRequest[]>([]),[attempt,setAttempt]=useState(0),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[warning,setWarning]=useState(''),[link,setLink]=useState<{id:string;value:string}|null>(null);
 const flight=useRef(false),renewal=useRef<{id:string;requestId:string;secret:string}|null>(null);
 useEffect(()=>{let live=true;setLoaded(false);setError('');setLink(null);void call().then(data=>{if(live){setRows(data.items);setWarning(data.hasMore?'Mostramos las últimas 50 solicitudes. Consultá a Administración por las anteriores.':data.unavailable?'Algunas solicitudes ya no están disponibles. Consultá a Administración.':'');setLoaded(true);}}).catch(e=>{if(live){setRows([]);setError(e.message);setLoaded(true);}});return()=>{live=false;};},[call,revision,attempt]);
 async function act(row:OwnRequest,renew:boolean){
  if(!user||flight.current)return;
  if(!window.confirm(renew?'¿Preparar un nuevo enlace de siete días para este cliente? El anterior dejará de funcionar.':'¿Revocar el enlace de este cliente? Ya no permitirá completar datos o documentos.'))return;
  flight.current=true;setBusy(true);setError('');
  try{
   if(renew){
    if(renewal.current&&renewal.current.id!==row.id)throw Error('Reintentá primero la renovación pendiente o actualizá la lista.');
    renewal.current??={id:row.id,requestId:crypto.randomUUID(),secret:token()};
    const r=await call({action:'RENEW',...renewal.current});setLink({id:row.id,value:`${location.origin}/completar-datos/${r.requestId}#${r.secret}`});renewal.current=null;
   }else{await call({action:'REVOKE',id:row.id,requestId:row.requestId});setLink(null);}
   const updated=await call({action:'STATUS',id:row.id});setRows(previous=>previous.map(r=>r.id===row.id?{...r,...updated}:r));
  }catch(e){setError(e instanceof Error?e.message:'No se pudo completar.');}finally{flight.current=false;setBusy(false);}
 }
 const state=(r:OwnRequest)=>r.status==='REVOKED'?'Enlace revocado':r.expiresAt&&Date.parse(r.expiresAt)<=Date.now()?'Enlace vencido':r.status==='SUBMITTED'?'Datos recibidos':r.status==='ACTIVE'?'Pendiente de datos':'En preparación';
 return <section className="min-w-0 space-y-3 rounded-2xl border border-border-color bg-surface p-4" data-testid="affiliate-direct-history"><h3 className="text-xl font-bold">Mis solicitudes directas</h3><button className={button} disabled={busy} onClick={()=>{renewal.current=null;setAttempt(n=>n+1);}}>Actualizar solicitudes</button>{!loaded&&<p role="status">Consultando solicitudes…</p>}{error&&<p role="alert">{error}</p>}{warning&&<p>{warning}</p>}{loaded&&!error&&!rows.length&&<p>Todavía no preparaste solicitudes directas.</p>}
 {rows.map(row=><article key={row.id} className="min-w-0 space-y-2 rounded-xl border p-3"><h4 className="font-bold break-words">{row.clientName}</h4><p className="break-words">{row.productName} · {row.plan} cuotas</p><p>{state(row)}</p>{row.expiresAt&&<p>Vence: {new Date(row.expiresAt).toLocaleString('es-AR')}</p>}<div className="flex flex-wrap gap-2"><button className={button} disabled={busy||row.status==='PREPARING'} onClick={()=>void act(row,true)}>Preparar nuevo enlace</button><button className={button} disabled={busy||!row.requestId||row.status==='REVOKED'} onClick={()=>void act(row,false)}>Revocar enlace</button></div>{link?.id===row.id&&<label className="block">Enlace privado para copiar<input className={control} readOnly value={link.value}/></label>}</article>)}
 </section>;
}
