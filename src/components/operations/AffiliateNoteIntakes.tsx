'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import type {IntakeSummary} from '@/lib/independentNoteIntake';
type Item=Omit<IntakeSummary,'dni'>;
const button='min-h-11 rounded-xl border border-border-color bg-surface px-4 py-2 font-semibold text-brand-primary disabled:opacity-50';
function command(){const bytes=crypto.getRandomValues(new Uint8Array(32));return {id:crypto.randomUUID(),token:btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};}
export function AffiliateNoteIntakes(){
 const {user}=useAuth(),[items,setItems]=useState<Item[]>([]),[cursor,setCursor]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[link,setLink]=useState('');
 const pending=useRef<ReturnType<typeof command>|null>(null),flight=useRef(false);
 const call=useCallback(async(body:unknown)=>{if(!user)throw Error('Iniciá sesión.');const r=await fetch('/api/afiliado/solicitudes-datos',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'No se pudo completar la solicitud.');return d;},[user]);
 useEffect(()=>{let active=true;setItems([]);setLink('');setCursor(null);pending.current=null;if(!user)return;setBusy(true);void call({action:'LIST'}).then(d=>{if(active){setItems(d.items);setCursor(d.nextCursor);}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[user,call]);
 async function run(fn:()=>Promise<void>){if(flight.current||busy)return;flight.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Error de conexión. Reintentá la misma operación.');}finally{flight.current=false;setBusy(false);}}
 async function load(next:string|null=null){const d=await call({action:'LIST',cursor:next});setItems(old=>next?[...old,...d.items]:d.items);setCursor(d.nextCursor);}
 async function create(){pending.current??=command();const c=pending.current,d=await call({action:'CREATE',...c});if(d.status!=='ACTIVE'||d.expired)throw Error('Este enlace ya no está activo. Consultá a Administración.');setLink(location.origin+'/solicitud-mandato/'+c.id+'#'+c.token);pending.current=null;await load();}
 return <section data-testid="affiliate-note-intakes" className="space-y-4 rounded-2xl border border-border-color bg-surface p-4 sm:p-6">
  <h2 className="text-xl font-bold text-brand-primary">Completar solicitud para mandato de compra</h2>
  <p>Generá un enlace privado para que el cliente complete sus datos y cargue DNI frente, dorso y comprobante de servicio. Administración revisará la documentación y definirá el importe y vencimiento. Esto no genera ni firma un pagaré.</p>
  <button type="button" className={button} disabled={busy||!user?.emailVerified} onClick={()=>void run(create)}>Crear enlace para el cliente</button>
  <p className="text-sm">Vence en 7 días. Copialo y compartilo solo con el destinatario. Por seguridad el enlace completo se muestra únicamente en esta sesión. Cada nuevo enlace crea otra solicitud; si falla la conexión, reintentá sin recargar la página. Para revocarlo, consultá a Administración.</p>
  {link&&<div className="space-y-2"><label className="block">Enlace privado<input readOnly value={link} className="w-full min-w-0 rounded-xl border p-3"/></label><button type="button" className={button} onClick={()=>void navigator.clipboard.writeText(link).catch(()=>setError('Seleccioná y copiá el enlace manualmente.'))}>Copiar enlace</button></div>}
  <h3 className="text-lg font-semibold">Mis solicitudes</h3><button type="button" className={button} disabled={busy} onClick={()=>void run(()=>load())}>Actualizar solicitudes</button>
  {!busy&&!error&&items.length===0&&<p>Todavía no generaste solicitudes de datos.</p>}
  {items.map(i=><article key={i.id} data-testid="affiliate-note-intake" className="space-y-1 rounded-xl border border-border-color p-3"><h4 className="font-semibold">{i.name??'Esperando datos del cliente'}</h4><p>{i.status==='REVOKED'?'Revocada':i.status==='SUBMITTED'?(i.reviewedAt?'Revisada por Administración':'Datos recibidos — pendiente de revisión'):i.expired?'Vencida':'Esperando al cliente'}</p><p>Creada: {new Date(i.createdAt).toLocaleDateString('es-AR')} · Vence: {new Date(i.expiresAt).toLocaleDateString('es-AR')}</p><p className="break-all text-sm">Referencia: {i.id}</p></article>)}
  {cursor&&<button type="button" className={button} disabled={busy} onClick={()=>void run(()=>load(cursor))}>Ver más solicitudes</button>}
  {busy&&<p role="status">Procesando…</p>}{error&&<p role="alert" className="text-red-800">{error}</p>}
 </section>;
}
