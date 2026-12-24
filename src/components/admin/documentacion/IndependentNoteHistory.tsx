'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import type {IndependentNoteSummary} from '@/lib/independentNoteHistoryServer';
const button='min-h-11 rounded-xl border border-border-color bg-surface px-4 py-2 font-semibold text-brand-primary disabled:opacity-50';
const money=(value:number)=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(value/100);
export function IndependentNoteHistory({refreshKey}:{refreshKey:string}){
 const {user}=useAuth(),[open,setOpen]=useState(false),[search,setSearch]=useState(''),[items,setItems]=useState<IndependentNoteSummary[]>([]),[cursor,setCursor]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[pdf,setPdf]=useState<{url:string;name:string}|null>(null),sequence=useRef(0),applied=useRef(''),flight=useRef(false);
 useEffect(()=>()=>{if(pdf)URL.revokeObjectURL(pdf.url);},[pdf]);
 const load=useCallback(async(term:string,next:string|null=null,append=false)=>{
  if(!user)return;const ticket=++sequence.current;setBusy(true);setError('');setPdf(null);
  try{const response=await fetch('/api/admin/documentacion/pagares-independientes',{method:'POST',headers:{Authorization:`Bearer ${await user.getIdToken()}`,'Content-Type':'application/json'},body:JSON.stringify({action:'LIST',search:term,cursor:next}),cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.error||'No se pudo consultar el historial.');if(ticket!==sequence.current)return;setItems(old=>append?[...old,...data.items]:data.items);setCursor(data.nextCursor);applied.current=term;}
  catch(err){if(ticket===sequence.current)setError(err instanceof Error?err.message:'No se pudo consultar el historial.');}finally{if(ticket===sequence.current)setBusy(false);}
 },[user]);
 useEffect(()=>()=>{sequence.current++;},[]);
 useEffect(()=>{if(open)void load(applied.current);},[open,refreshKey,load]);
 async function openPdf(item:IndependentNoteSummary){
  if(!user||flight.current)return;flight.current=true;const ticket=++sequence.current;setBusy(true);setError('');setPdf(null);
  try{const r=await fetch(`/api/admin/documentacion/pagares-independientes/${item.id}/pdf`,{headers:{Authorization:`Bearer ${await user.getIdToken()}`},cache:'no-store'});if(!r.ok){const data=await r.json();throw Error(data.error||'No se pudo recuperar el PDF.');}if(!r.headers.get('Content-Type')?.startsWith('application/pdf'))throw Error('Respuesta PDF inválida.');const blob=await r.blob();if(ticket===sequence.current)setPdf({url:URL.createObjectURL(blob),name:item.name});}
  catch(err){if(ticket===sequence.current)setError(err instanceof Error?err.message:'No se pudo recuperar el PDF.');}finally{flight.current=false;if(ticket===sequence.current)setBusy(false);}
 }
 async function remove(item:IndependentNoteSummary){
  if(!user||busy||flight.current)return;
  if(!window.confirm(`¿Eliminar definitivamente este pagaré y su PDF?\n\n${item.name}\nDNI: ${item.dni}\nImporte: ${money(item.amountCents)}\nVencimiento: ${item.dueDate.split('-').reverse().join('/')}\n\nNo se podrá recuperar. Las copias ya descargadas o impresas no se eliminan.`))return;
  flight.current=true;const ticket=++sequence.current;setBusy(true);setError('');setNotice('');setPdf(null);
  try{const r=await fetch('/api/admin/documentacion/pagares-independientes',{method:'POST',headers:{Authorization:`Bearer ${await user.getIdToken()}`,'Content-Type':'application/json'},body:JSON.stringify({action:'DELETE',id:item.id,expectedSavedAt:item.savedAt,confirmed:true}),cache:'no-store'});const data=await r.json();if(!r.ok)throw Error(data.error||'No se pudo confirmar la eliminación. Reintentá la misma operación.');if(ticket!==sequence.current)return;setItems(old=>old.filter(x=>x.id!==item.id));setNotice('Pagaré y PDF eliminados definitivamente.');await load(applied.current);}
  catch(e){if(ticket===sequence.current)setError(e instanceof Error?e.message:'No se pudo confirmar la eliminación. Reintentá la misma operación.');}finally{flight.current=false;if(ticket===sequence.current)setBusy(false);}
 }
 return <section data-testid="independent-note-history" className="space-y-3 rounded-xl border border-border-color bg-surface p-4">
  <h3 className="text-lg font-semibold">Historial de pagarés independientes</h3><button type="button" className={button} disabled={!user||busy} aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Ocultar historial':'Ver historial de pagarés'}</button>
  {open&&<><p className="text-sm">Copias guardadas, sin vinculación a contratos. Reimprimir recupera el PDF original; no crea otro pagaré ni acredita firma o pago.</p>
   <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();void load(search);}}><label className="min-w-0 flex-1">Buscar por nombre o DNI<input className="min-h-11 w-full rounded-xl border border-border-color bg-surface p-3" type="search" value={search} maxLength={120} onChange={e=>setSearch(e.target.value)} placeholder="Inicio del nombre o apellido, o DNI completo"/></label><button className={button} disabled={busy}>Buscar pagarés</button><button type="button" className={button} disabled={busy} onClick={()=>{setSearch('');void load('');}}>Ver recientes</button></form>
   {notice&&<p role="status">{notice}</p>}{error&&<p role="alert" className="text-red-800">{error}</p>}{busy&&<p role="status">Consultando…</p>}
   {!busy&&!error&&items.length===0&&<p>No hay pagarés guardados para esta búsqueda.</p>}
   <div className="grid gap-3 md:grid-cols-2">{items.map(item=><article key={item.id} data-note-id={item.id} className="min-w-0 space-y-2 rounded-xl border border-border-color p-3"><h4 className="break-words font-semibold">{item.name}</h4><p>DNI: {item.dni}</p><p>{money(item.amountCents)} · Vence: {item.dueDate.split('-').reverse().join('/')}</p><p className="text-sm">Guardado: {new Date(item.savedAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}</p><button type="button" className={button} disabled={busy} onClick={()=>void openPdf(item)}>Recuperar PDF para imprimir</button><button type="button" className={button+' text-red-800'} disabled={busy} onClick={()=>void remove(item)}>Eliminar definitivamente</button></article>)}</div>
   {cursor&&<button type="button" className={button} disabled={busy} onClick={()=>void load(applied.current,cursor,true)}>Cargar más pagarés</button>}
   {pdf&&<div role="status" className="space-y-2"><p className="break-words">PDF original recuperado: {pdf.name}</p><div className="flex flex-wrap gap-2"><a className={button} href={pdf.url} target="_blank" rel="noopener noreferrer">Abrir e imprimir copia guardada</a><a className={button} href={pdf.url} download="Pagare-independiente-guardado.pdf">Descargar copia guardada</a></div></div>}
  </>}
 </section>;
}
