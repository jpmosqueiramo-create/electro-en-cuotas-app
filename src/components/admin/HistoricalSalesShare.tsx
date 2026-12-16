'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import {HISTORICAL_SHARE_LIMIT,type HistoricalShareInfo,type HistoricalSharedComment} from '@/lib/historicalSalesSharing';
const button='min-h-11 rounded-xl border border-border-color bg-surface px-4 py-2 text-sm font-semibold text-brand-primary disabled:opacity-40';
function useFollowUpRequest(){
 const {user}=useAuth();
 return useCallback(async(path:string,body?:unknown)=>{
  if(!user)throw Error('Ingresá nuevamente.');
  const response=await fetch('/api/admin/ventas-anteriores/seguimiento'+path,{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:`Bearer ${await user.getIdToken()}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();if(!response.ok)throw Error(data.error??'No se pudo completar el seguimiento.');return data;
 },[user]);
}
export function HistoricalSalesShare({vendorId,saleIds,ready}:{vendorId:string;saleIds:string[];ready:boolean}){
 const request=useFollowUpRequest();
 const [links,setLinks]=useState<HistoricalShareInfo[]>([]),[cursor,setCursor]=useState<string|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[url,setUrl]=useState(''),[message,setMessage]=useState('');
 const pending=useRef<{key:string;id:string}|null>(null),flight=useRef(false);
 const load=useCallback(async()=>{const data=await request('?vendorId='+encodeURIComponent(vendorId));setLinks(data.items);setCursor(data.nextCursor);},[vendorId,request]);
 useEffect(()=>{let live=true;void request('?vendorId='+encodeURIComponent(vendorId)).then(data=>{if(live){setLinks(data.items);setCursor(data.nextCursor);}}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[vendorId,request]);
 async function act(work:()=>Promise<void>){if(flight.current)return;flight.current=true;setBusy(true);setError('');setMessage('');try{await work();}catch(e){setError(e instanceof Error?e.message:'No se pudo completar.');}finally{flight.current=false;setBusy(false);}}
 return <section aria-label="Compartir seguimiento" className="space-y-3 rounded-xl border border-border-color bg-surface p-4">
  <p>Compartir las {saleIds.length} ventas de este filtro con el vendedor afiliado seleccionado. El enlace exige su cuenta, vence a los 30 días y conserva esta selección; los estados y pagos se consultan actualizados.</p>
  {saleIds.length>HISTORICAL_SHARE_LIMIT&&<p role="alert">Acotá el filtro a un máximo de {HISTORICAL_SHARE_LIMIT} ventas por enlace.</p>}
  <button className={button} disabled={busy||!ready||!saleIds.length||saleIds.length>HISTORICAL_SHARE_LIMIT} onClick={()=>void act(async()=>{
   const key=JSON.stringify({vendorId,saleIds});if(pending.current?.key!==key)pending.current={key,id:crypto.randomUUID()};
   const link=await request('',{action:'CREATE',id:pending.current.id,vendorId,saleIds});
   setUrl(new URL('/seguimiento-ventas/'+link.id,window.location.origin).href);await load();
  })}>Generar enlace de seguimiento</button>
  {url&&<div className="space-y-2"><label className="block">Enlace para el vendedor afiliado<input className="min-h-11 w-full rounded-lg border border-border-color p-2" readOnly value={url} onFocus={e=>e.target.select()}/></label><button className={button} onClick={()=>void act(async()=>{await navigator.clipboard.writeText(url);setMessage('Enlace copiado.');})}>Copiar enlace</button></div>}
  {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  <details><summary className="cursor-pointer py-2">Enlaces creados para este vendedor afiliado</summary>
   <ul className="space-y-2">{links.map(link=><li key={link.id} className="flex flex-wrap items-center gap-2 border-b border-border-color py-2"><span>{link.saleIds.length} ventas · Creado {new Date(link.createdAt).toLocaleString('es-AR')} · {link.revokedAt?'Revocado':new Date(link.expiresAt)<=new Date()?'Vencido':'Vence '+new Date(link.expiresAt).toLocaleDateString('es-AR')}</span>{!link.revokedAt&&new Date(link.expiresAt)>new Date()&&<><button className={button} disabled={busy} onClick={()=>setUrl(new URL('/seguimiento-ventas/'+link.id,window.location.origin).href)}>Ver enlace</button><button className={button} disabled={busy} onClick={()=>void act(async()=>{await request('',{action:'REVOKE',id:link.id});pending.current=null;setUrl('');await load();})}>Revocar enlace</button></>}</li>)}</ul>
   {cursor&&<button className={button} disabled={busy} onClick={()=>void act(async()=>{const data=await request('?vendorId='+encodeURIComponent(vendorId)+'&cursor='+cursor);setLinks(old=>[...old,...data.items]);setCursor(data.nextCursor);})}>Ver más enlaces</button>}
  </details>
 </section>;
}
export function HistoricalAffiliateComments({saleId}:{saleId:string}){
 const request=useFollowUpRequest();const [items,setItems]=useState<HistoricalSharedComment[]>([]),[cursor,setCursor]=useState<string|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const flight=useRef(false);
 const load=useCallback(async(cursor:string|null=null)=>{if(flight.current)return;flight.current=true;setBusy(true);setError('');try{const data=await request('?saleId='+encodeURIComponent(saleId)+(cursor?'&cursor='+cursor:''));setItems(old=>cursor?[...old,...data.items]:data.items);setCursor(data.nextCursor);}catch{setError('No se pudieron consultar los comentarios.');}finally{flight.current=false;setBusy(false);}},[request,saleId]);
 useEffect(()=>{void load();},[load]);
 return <section className="space-y-3" aria-label="Comentarios del vendedor afiliado"><h3 className="font-bold">Comentarios del vendedor afiliado</h3><p className="text-sm">Los comentarios no registran pagos ni modifican promesas de pago.</p><button type="button" className={button} disabled={busy} onClick={()=>void load()}>Actualizar comentarios</button>{error&&<p role="alert">{error}</p>}{!busy&&!error&&!items.length&&<p>Sin comentarios todavía.</p>}<ul>{items.map(n=><li key={n.id} className="border-b border-border-color py-3"><p className="text-sm">{n.authorName} · {new Date(n.createdAt).toLocaleString('es-AR')}</p><p className="whitespace-pre-wrap break-words">{n.text}</p></li>)}</ul>{cursor&&<button className={button} disabled={busy} onClick={()=>void load(cursor)}>Ver comentarios anteriores</button>}</section>;
}
