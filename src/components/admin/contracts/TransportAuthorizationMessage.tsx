'use client';
import {useCallback,useEffect,useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import type {ContractDraftV2} from '@/lib/contractV2';
import type {TransportView} from '@/components/TransportConfirmation';
import {clientMessagePhone} from '@/lib/clientFlowMessages';
import {btn,control} from './ContractDataFields';

export function TransportAuthorizationMessage({draft,blocked=false}:{draft:ContractDraftV2|null;blocked?:boolean}){
 const {user}=useAuth(),id=draft?.budgetId,version=draft?.budgetVersion;
 const [data,setData]=useState<TransportView>(),[destination,setDestination]=useState(''),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const call=useCallback(async(action:string,address?:string)=>{
  if(!user||!id)throw Error('Falta la operación.');
  const r=await fetch('/api/traslado',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({id,version,action,destination:address})});
  const b=await r.json();if(!r.ok)throw Error(b.error);return b as TransportView & {secret?:string};
 },[id,version,user]);
 useEffect(()=>{let live=true;if(user&&id)call('status').then(b=>{if(live){setData(b);setDestination(b.destination??'');}}).catch(e=>{if(live)setError(e.message);});return ()=>{live=false;};},[call,id,user]);
 async function update(invite:boolean){
  setBusy(true);setError('');setMessage('');
  try{const b=await call(invite?'invite':'status',invite?destination:undefined);setData(b);setDestination(b.destination??'');
   if(invite&&b.secret)setMessage('Hola, '+draft?.personalData.fullName+'. Revisá el domicilio de entrega de '+b.product+' y confirmá el traslado desde este enlace privado, vigente por siete días: '+location.origin+'/aceptacion-final#'+[id,version,'traslado',b.secret].join('/'));
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function printReceipt(){
  if(!user||!id||busy)return;setBusy(true);setError('');
  try{const r=await fetch(`/api/admin/traslado/${encodeURIComponent(id)}/${version}/constancia`,{headers:{Authorization:'Bearer '+await user.getIdToken()},cache:'no-store'});if(!r.ok)throw Error('La autorización ya no está vigente o no está disponible. Actualizá el estado.');const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download='autorizacion-traslado.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 const phone=clientMessagePhone(draft?.personalData.whatsapp??'');
 return <section className="space-y-3 rounded-xl border p-4"><h4 className="font-bold">Autorización de traslado</h4>
 {(!draft||data?.status==='WAIT_CONTRACT')&&<p>Pendiente de aceptación del contrato. El cliente podrá confirmar el traslado desde el mismo enlace.</p>}
 {data&&data.status!=='WAIT_CONTRACT'&&<><p><strong>{data.status==='AUTHORIZED'?'Traslado autorizado':data.status==='CORRECTION'?'Domicilio por revisar':'Pendiente de autorización'}</strong></p><p>{data.quantity} × {data.product} · {data.destination}</p>
 {data.at&&<p>{data.text} · {new Date(data.at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})} (hora argentina)</p>}
 <details open={data.status==='CORRECTION'||undefined}><summary>Domicilio de entrega para el enlace de traslado</summary><label>Domicilio completo<input className={control} value={destination} onChange={e=>{setDestination(e.target.value);setMessage('');}}/></label></details>
 <button type="button" className={btn} disabled={busy||blocked||!destination.trim()||(data.status==='AUTHORIZED'&&data.destination===destination.trim())} onClick={()=>update(true)}>Preparar enlace para confirmar solo el traslado</button></>}
 {draft&&<button className={btn} type="button" disabled={busy||blocked} onClick={()=>update(false)}>Actualizar constancia de traslado</button>}
 {data?.status==='AUTHORIZED'&&<button type="button" className={btn} disabled={busy||blocked} onClick={()=>void printReceipt()}>Descargar constancia para imprimir</button>}
 {message&&<><textarea className={control} aria-label="Mensaje para confirmar el traslado" readOnly value={message}/><button className={btn} type="button" onClick={()=>navigator.clipboard.writeText(message).catch(()=>setError('Seleccioná el mensaje y copialo.'))}>Copiar mensaje</button>{phone&&<a className={btn} href={'https://wa.me/'+phone+'?text='+encodeURIComponent(message)} target="_blank" rel="noreferrer">Abrir WhatsApp</a>}</>}
 {error&&<p role="alert">{error}</p>}</section>;
}
