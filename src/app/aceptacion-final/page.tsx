'use client';
import {useEffect,useState,useSyncExternalStore} from 'react';
import {TransportConfirmation} from '@/components/TransportConfirmation';
import type {ContractBlock} from '@/lib/documentArchive/content';
type Review={blocks:ContractBlock[];reference:string;phrase:string;sent:boolean;acceptedAt?:string};
async function request(link:string,action:string,text?:string):Promise<Review>{
 const [id,version,command,secret]=link.slice(1).split('/');
 const response=await fetch('/api/aceptacion-final',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id,version,command,secret,text})});
 const body=await response.json();if(!response.ok)throw Error(body.error);return body;
}
function subscribeToLink(onChange:()=>void){
 window.addEventListener('hashchange',onChange);
 return ()=>window.removeEventListener('hashchange',onChange);
}
export default function AcceptancePage(){
 const link=useSyncExternalStore(subscribeToLink,()=>window.location.hash,()=>null);
 if(link===null)return <main>Cargando enlace…</main>;
 if(link.slice(1).split('/')[2]==='traslado')return <main className="mx-auto max-w-2xl p-5"><TransportConfirmation key={link} link={link}/></main>;
 return <ProposalReview key={link} link={link}/>;
}
function ProposalReview({link}:{link:string}){
 const [review,setReview]=useState<Review>(),[text,setText]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{request(link,'read').then(setReview).catch(e=>setError(e.message));},[link]);
 async function accept(){setBusy(true);setError('');try{setReview(await request(link,'accept',text));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <main className="mx-auto max-w-4xl space-y-5 p-5"><h1 className="text-2xl font-bold">Revisión de la propuesta final</h1>
 {error&&<p role="alert">{error}</p>}{!review&&!error&&<p>Cargando propuesta…</p>}
 {review&&(review.acceptedAt?<><p role="status">Aceptación registrada el {new Date(review.acceptedAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})} (hora argentina).</p><TransportConfirmation link={link}/></>:<>
 <p>Propuesta {review.reference}. Revisá el contrato, los anexos y el pagaré. La numeración y la fecha de emisión se completan al emitir los documentos para la firma.</p>
 {review.blocks.map((b,i)=>b.kind==='table'?<div key={i} className="overflow-x-auto"><table><thead><tr>{b.head.map((h,j)=><th key={j} className="p-2">{h}</th>)}</tr></thead><tbody>{b.body.map((r,j)=><tr key={j}>{r.map((c,k)=><td key={k} className="border p-2">{c}</td>)}</tr>)}</tbody></table></div>:b.kind==='signatures'?<p key={i}>{b.labels.join(' · ')}</p>:b.kind==='text'?<p key={i}>{b.text}</p>:<h2 key={i} className="text-lg font-bold">{b.text}</h2>)}
 <blockquote>{review.phrase}</blockquote><button type="button" onClick={()=>navigator.clipboard.writeText(review.phrase).catch(()=>setError('Seleccioná y copiá el texto de aceptación.'))}>Copiar texto de aceptación</button>
 <label className="block">Pegá o escribí tu aceptación<textarea className="block w-full border p-2" value={text} onChange={e=>setText(e.target.value)}/></label>
 {!review.sent&&<p>Administración todavía debe confirmar el envío. Volvé a abrir el enlace después de la confirmación.</p>}
 <button className="rounded border p-3 disabled:opacity-50" disabled={busy||!review.sent||text!==review.phrase} onClick={accept}>Enviar mi aceptación</button></>)}</main>;
}
