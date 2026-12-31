'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import {historicalCommentAuthor,HISTORICAL_SHARE_LIMIT,type HistoricalShareInfo,type HistoricalSharedComment} from '@/lib/historicalSalesSharing';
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
 const [accessMode,setAccessMode]=useState<'ACCOUNT'|'LINK'>('ACCOUNT'),[accepted,setAccepted]=useState(false);
 const pending=useRef<{key:string;id:string;accessToken?:string}|null>(null),flight=useRef(false);
 const load=useCallback(async()=>{const data=await request('?vendorId='+encodeURIComponent(vendorId));setLinks(data.items);setCursor(data.nextCursor);},[vendorId,request]);
 useEffect(()=>{let live=true;void request('?vendorId='+encodeURIComponent(vendorId)).then(data=>{if(live){setLinks(data.items);setCursor(data.nextCursor);}}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[vendorId,request]);
 async function act(work:()=>Promise<void>){if(flight.current)return;flight.current=true;setBusy(true);setError('');setMessage('');try{await work();}catch(e){setError(e instanceof Error?e.message:'No se pudo completar.');}finally{flight.current=false;setBusy(false);}}
 function prepare(key:string,guest:boolean){
  if(pending.current?.key!==key){
   const accessToken=guest?Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join(''):undefined;
   pending.current={key,id:crypto.randomUUID(),accessToken};
  }
  return pending.current;
 }
 function linkUrl(id:string,secret?:string){return new URL('/seguimiento-ventas/'+id+(secret?'?acceso=enlace#access='+secret:''),window.location.origin).href;}
 return <section aria-label="Compartir seguimiento" className="space-y-3 rounded-xl border border-border-color bg-surface p-4">
  <label className="block">Acceso al seguimiento<select aria-label="Acceso al seguimiento" className="min-h-11 ml-2 rounded-lg border border-border-color bg-surface p-2" disabled={busy} value={accessMode} onChange={e=>{setAccessMode(e.target.value as 'ACCOUNT'|'LINK');setAccepted(false);setUrl('');pending.current=null;}}><option value="ACCOUNT">Con cuenta · 30 días</option><option value="LINK">Sin iniciar sesión · 7 días</option></select></label>
  <p>Compartir las {saleIds.length} ventas de este filtro con el vendedor afiliado seleccionado. {accessMode==='LINK'?'El enlace permite entrar sin cuenta y vence a los 7 días.':'El enlace exige su cuenta y vence a los 30 días.'} Conserva esta selección; los estados y pagos se consultan actualizados.</p>
  {accessMode==='LINK'&&<label className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950"><input type="checkbox" checked={accepted} disabled={busy} onChange={e=>setAccepted(e.target.checked)}/><span>Entiendo que cualquier persona que reciba o reenvíe este enlace podrá ver estas ventas y comentar. No se verificará quién escribe.</span></label>}
  {saleIds.length>HISTORICAL_SHARE_LIMIT&&<p role="alert">Acotá el filtro a un máximo de {HISTORICAL_SHARE_LIMIT} ventas por enlace.</p>}
  <button className={button} disabled={busy||!ready||!saleIds.length||saleIds.length>HISTORICAL_SHARE_LIMIT||(accessMode==='LINK'&&!accepted)} onClick={()=>void act(async()=>{
   const p=prepare(JSON.stringify({vendorId,saleIds,accessMode}),accessMode==='LINK');
   const link=await request('',{action:accessMode==='LINK'?'CREATE_LINK':'CREATE',id:p.id,vendorId,saleIds,...(p.accessToken?{accessToken:p.accessToken}:{})});
   setUrl(linkUrl(link.id,p.accessToken));await load();
  })}>Generar enlace de seguimiento</button>
  {url&&<div className="space-y-2"><label className="block">Enlace para el vendedor afiliado<input className="min-h-11 w-full rounded-lg border border-border-color p-2" readOnly value={url} onFocus={e=>e.target.select()}/></label><button className={button} onClick={()=>void act(async()=>{await navigator.clipboard.writeText(url);setMessage('Enlace copiado.');})}>Copiar enlace</button></div>}
  {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  <details><summary className="cursor-pointer py-2">Enlaces creados para este vendedor afiliado</summary>
   <p className="text-sm">Los enlaces sin cuenta sólo se pueden copiar al generarlos. Si ya no lo tenés, renovalo: se crea otra clave y se revoca el anterior.</p>
   <ul className="space-y-2">{links.map(link=><li key={link.id} className="flex flex-wrap items-center gap-2 border-b border-border-color py-2"><span>{link.saleIds.length} ventas · {link.accessMode==='LINK'?'Sin cuenta':'Con cuenta'} · Creado {new Date(link.createdAt).toLocaleString('es-AR')} · {link.revokedAt?'Revocado':new Date(link.expiresAt)<=new Date()?'Vencido':'Vence '+new Date(link.expiresAt).toLocaleDateString('es-AR')}</span>{!link.revokedAt&&<>
    {link.accessMode==='LINK'?<button className={button} disabled={busy} onClick={()=>{if(!window.confirm('Se revocará el enlace anterior y se creará otro válido por 7 días. Quien lo reciba podrá ver las ventas y comentar sin identificarse. ¿Continuar?'))return;void act(async()=>{const p=prepare('renew:'+link.id,true);const renewed=await request('',{action:'RENEW_LINK',id:p.id,previousId:link.id,accessToken:p.accessToken});setUrl(linkUrl(renewed.id,p.accessToken));await load();});}}>Renovar enlace sin cuenta</button>:new Date(link.expiresAt)>new Date()&&<button className={button} disabled={busy} onClick={()=>setUrl(linkUrl(link.id))}>Ver enlace</button>}
    <button className={button} disabled={busy} onClick={()=>void act(async()=>{await request('',{action:'REVOKE',id:link.id});pending.current=null;setUrl('');await load();})}>Revocar enlace</button>
   </>}</li>)}</ul>
   {cursor&&<button className={button} disabled={busy} onClick={()=>void act(async()=>{const data=await request('?vendorId='+encodeURIComponent(vendorId)+'&cursor='+cursor);setLinks(old=>[...old,...data.items]);setCursor(data.nextCursor);})}>Ver más enlaces</button>}
  </details>
 </section>;
}
export function HistoricalAffiliateComments({saleId}:{saleId:string}){
 const request=useFollowUpRequest();const [items,setItems]=useState<HistoricalSharedComment[]>([]),[cursor,setCursor]=useState<string|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[text,setText]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState<number|null>(null);
 const flight=useRef(false),pending=useRef<{key:string;commandId:string}|null>(null);
 const load=useCallback(async(cursor:string|null=null)=>{if(flight.current)return;flight.current=true;setBusy(true);setError('');try{const data=await request('?saleId='+encodeURIComponent(saleId)+(cursor?'&cursor='+cursor:''));setItems(old=>cursor?[...old,...data.items]:data.items);setCursor(data.nextCursor);setRevision(data.paymentRevision);}catch{setError('No se pudieron consultar los comentarios.');}finally{flight.current=false;setBusy(false);}},[request,saleId]);
 useEffect(()=>{void load();},[load]);
 async function publish(){
  if(flight.current||revision===null||!text.trim())return;flight.current=true;setBusy(true);setError('');setNotice('');
  try{
   const key=JSON.stringify({saleId,text});if(pending.current?.key!==key)pending.current={key,commandId:crypto.randomUUID()};
   await request('',{action:'ADMIN_COMMENT',saleId,commandId:pending.current.commandId,expectedRevision:revision,text});
   setText('');pending.current=null;setNotice('Comentario publicado. El vendedor podrá verlo al consultar el seguimiento.');
   const data=await request('?saleId='+encodeURIComponent(saleId));setItems(data.items);setCursor(data.nextCursor);setRevision(data.paymentRevision);
  }catch(e){setError(e instanceof Error?e.message:'No se pudo publicar. Reintentá con el mismo texto.');}finally{flight.current=false;setBusy(false);}
 }
 return <section className="space-y-3" aria-label="Comentarios del vendedor afiliado"><h3 className="font-bold">Seguimiento compartido con el vendedor afiliado</h3><p className="text-sm">Los comentarios no registran pagos ni modifican promesas de pago.</p>
  <form className="space-y-3" onSubmit={e=>{e.preventDefault();void publish();}}><label className="block">Comentario para compartir con el vendedor<textarea aria-label="Comentario para compartir con el vendedor" className="min-h-24 w-full rounded-xl border border-border-color bg-surface p-3" rows={3} maxLength={2000} required disabled={busy} value={text} onChange={e=>setText(e.target.value)}/></label><p className="text-sm">Será visible en el enlace de esta venta como Administración, también para quien tenga un enlace sin cuenta. No es una nota privada.</p><button className={button} disabled={busy||revision===null||!text.trim()}>Publicar comentario para el vendedor</button></form>
  {notice&&<p role="status">{notice}</p>}<button type="button" className={button} disabled={busy} onClick={()=>void load()}>Actualizar comentarios</button>{error&&<p role="alert">{error}</p>}{!busy&&!error&&!items.length&&<p>Sin comentarios todavía.</p>}<ul>{items.map(n=><li key={n.id} className="border-b border-border-color py-3"><p className="text-sm">{historicalCommentAuthor(n)} · {new Date(n.createdAt).toLocaleString('es-AR')}</p><p className="whitespace-pre-wrap break-words">{n.text}</p></li>)}</ul>{cursor&&<button className={button} disabled={busy} onClick={()=>void load(cursor)}>Ver comentarios anteriores</button>}</section>;
}
