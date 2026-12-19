'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {signInWithEmailAndPassword} from 'firebase/auth';
import {auth} from '@/lib/firebase';
import {useAuth} from '@/components/AuthProvider';
import {CuentaHogarLogo} from '@/components/CuentaHogarLogo';
import {historicalCommentAuthor,type HistoricalSharedComment,type HistoricalSharedSale,type HistoricalSharedInstallment,type HistoricalSharedPayment} from '@/lib/historicalSalesSharing';
import {filterHistoricalSales,loadHistoricalSales,historicalSaleOrders,type HistoricalSaleOrder} from '@/lib/historicalSalesFollowUpView';
const control='min-h-11 w-full rounded-xl border border-border-color bg-surface p-3';
const button='min-h-11 rounded-xl border border-border-color bg-surface px-4 py-2 font-semibold text-brand-primary disabled:opacity-40';
const date=(value:string|null)=>value?new Intl.DateTimeFormat('es-AR',{timeZone:'UTC'}).format(new Date(value+'T12:00:00Z')):'Sin pagos registrados';
interface List {vendorName:string;expiresAt:string;items:HistoricalSharedSale[];nextOffset:number|null;unavailable:number;nextSaleCursor?:string|null}
interface Detail {payments:HistoricalSharedPayment[];nextPaymentCursor:string|null;paymentRevision:number;sale:HistoricalSharedSale;installments:HistoricalSharedInstallment[];items:HistoricalSharedComment[];nextCursor:string|null}
type FollowUpRequest=<T>(params?:Record<string,string>,body?:unknown)=>Promise<T>;
class FollowUpError extends Error {constructor(message:string,readonly status:number){super(message);}}
async function readResponse<T>(response:Response):Promise<T>{const data=await response.json();if(!response.ok)throw new FollowUpError(data.error??'No se pudo consultar el seguimiento.',response.status);return data as T;}
export function HistoricalSalesFollowUp({shareId,guestMode=false}:{shareId:string;guestMode?:boolean}){
 const {user,loading,logout}=useAuth();
 return <main className="mx-auto min-h-screen max-w-4xl space-y-5 bg-background-main p-4 text-text-primary sm:p-8"><CuentaHogarLogo priority className="h-16 sm:h-20"/><h1 className="font-heading text-2xl font-bold text-brand-primary">Seguimiento de ventas anteriores</h1>{guestMode?<GuestFollowUp key={shareId} shareId={shareId}/>:loading?<p role="status">Verificando acceso…</p>:user?<><div className="flex flex-wrap items-center justify-between gap-3"><p>Acceso de vendedor afiliado</p><button className={button} onClick={()=>void logout().catch(()=>window.alert('No se pudo cerrar la sesión. Reintentá.'))}>Cambiar de cuenta</button></div><AuthenticatedFollowUp key={user.uid+shareId} shareId={shareId}/></>:<FollowUpLogin/>}</main>;
}
function GuestFollowUp({shareId}:{shareId:string}){
 const [initial,setInitial]=useState<List|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const inFlight=useRef(false);
 const endpoint='/api/seguimiento-ventas/'+shareId;
 const connect=useCallback(async()=>{
  if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');
  try{
   const fragment=new URLSearchParams(window.location.hash.slice(1));
   const token=fragment.get('access');
   const response=await fetch(endpoint,{method:token?'POST':'GET',cache:'no-store',credentials:'same-origin',...(token?{headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'OPEN',accessToken:token})}:{})});
   const data=await readResponse<List>(response);
   const clean=new URL(window.location.href);clean.hash='';clean.searchParams.set('acceso','enlace');window.history.replaceState(null,'',clean.pathname+clean.search);
   setInitial(data);
  }catch(e){setError(e instanceof FollowUpError?e.message:'No se pudo abrir el enlace. Reintentá.');}finally{inFlight.current=false;setBusy(false);}
 },[endpoint]);
 useEffect(()=>{void connect();},[connect]);
 const request=useCallback(async<T,>(params:Record<string,string>={},body?:unknown):Promise<T>=>{
  const data=body as {saleId:string;commandId:string;text:string}|undefined;
  const response=await fetch(endpoint+(body?'':'?'+new URLSearchParams(params)),{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'COMMENT',saleId:data.saleId,commandId:data.commandId,text:data.text})}:{})});
  return readResponse<T>(response);
 },[endpoint]);
 return <><p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">Acceso mediante enlace privado, sin verificar identidad. No lo reenvíes: quien lo tenga podrá consultar estas ventas y comentar hasta su vencimiento o revocación.</p>{initial?<FollowUpContent shareId={shareId} request={request} guest initial={initial}/>:<>{error&&<p role="alert">{error}</p>}{busy?<p role="status">Abriendo seguimiento…</p>:<button className={button} onClick={()=>void connect()}>Reintentar acceso</button>}</>}</>;
}
function FollowUpLogin(){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const flight=useRef(false);
 async function login(e:FormEvent){e.preventDefault();if(flight.current)return;flight.current=true;setBusy(true);setError('');try{await signInWithEmailAndPassword(auth,email,password);}catch{setError('No se pudo ingresar. Revisá tus credenciales de vendedor afiliado o consultá a Administración.');}finally{setPassword('');setBusy(false);flight.current=false;}}
 return <form onSubmit={login} className="space-y-4 rounded-2xl border border-border-color bg-surface p-5"><p>Ingresá con la cuenta del vendedor afiliado que recibió este enlace. Si todavía no tenés acceso, solicitá tu invitación a Administración.</p><label className="block">Correo electrónico<input className={control} type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label className="block">Contraseña<input className={control} type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>{error&&<p role="alert">{error}</p>}<button className={button} disabled={busy}>{busy?'Ingresando…':'Ingresar al seguimiento'}</button></form>;
}
function AuthenticatedFollowUp({shareId}:{shareId:string}){
 const {user}=useAuth();
 const request=useCallback(async<T,>(params:Record<string,string>={},body?:unknown):Promise<T>=>{
  if(!user)throw Error('Ingresá nuevamente.');
  const query=new URLSearchParams({shareId,...params});
  const response=await fetch('/api/afiliado/ventas-anteriores'+(body?'':'?'+query),{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:`Bearer ${await user.getIdToken()}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return readResponse<T>(response);
 },[user,shareId]);
 return <FollowUpContent shareId={shareId} request={request}/>;
}
export function AffiliateOwnHistoricalSales(){
 const {user}=useAuth();
 const request=useCallback(async<T,>(params:Record<string,string>={},body?:unknown):Promise<T>=>{
  if(!user)throw new FollowUpError('Ingresá nuevamente.',403);
  const response=await fetch('/api/afiliado/ventas-anteriores/propias'+(body?'':'?'+new URLSearchParams(params)),{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:`Bearer ${await user.getIdToken()}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return readResponse<T>(response);
 },[user]);
 return <FollowUpContent key={user?.uid??'signed-out'} shareId="" request={request} own/>;
}
function FollowUpContent({shareId,request,guest=false,own=false,initial}:{shareId:string;request:FollowUpRequest;guest?:boolean;own?:boolean;initial?:List}){
 const [list,setList]=useState<List|null>(null),[detail,setDetail]=useState<Detail|null>(null),[text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[denied,setDenied]=useState(false);
 const [query,setQuery]=useState(''),[order,setOrder]=useState<HistoricalSaleOrder>('original'),[visibleCount,setVisibleCount]=useState(25);
 const filtered=filterHistoricalSales(list?.items??[],query,order);
 const flight=useRef(false),pending=useRef<{key:string;commandId:string}|null>(null);
 const load=useCallback((first=false)=>own?request<List>():loadHistoricalSales(offset=>request<List>({offset:String(offset)}),first?initial:undefined),[own,request,initial]);
 useEffect(()=>{let active=true;void load(true).then(data=>{if(active)setList(data);}).catch(e=>{if(active){setError(e.message);if(own&&e instanceof FollowUpError&&e.status===403)setDenied(true);}});return()=>{active=false;};},[load,own]);
 async function act(work:()=>Promise<void>){if(flight.current)return;flight.current=true;setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError(e instanceof Error?e.message:'No se pudo completar.');if((guest||own)&&e instanceof FollowUpError&&e.status===403){setDenied(true);setList(null);setDetail(null);}}finally{flight.current=false;setBusy(false);}}
 async function open(id:string){const data=await request<Detail>({saleId:id});setDetail(data);setText('');pending.current=null;}
 function summary(sale:HistoricalSharedSale){return <><p>{sale.product} · {sale.status}</p><p>Venta del {date(sale.saleDate)} · Último pago: {date(sale.lastPaymentDate)}</p><p className="font-semibold" data-testid="shared-paid-installments">Cuotas pagadas: {sale.paidInstallmentCount} de {sale.installmentCount}</p><p>Saldo: {new Intl.NumberFormat('es-AR',{style:'currency',currency:sale.currency}).format(sale.balanceCents/100)}</p></>;}
 if(denied)return <p role="alert">{error} {own?'Consultá tu acceso y la asignación de ventas con Administración.':'Reabrí el enlace original o pedí uno nuevo a Administración.'}</p>;
 return <div className="space-y-4">
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <button className={button} disabled={busy||(!list&&!error)} onClick={()=>void act(async()=>{const data=await load();setList(data);setVisibleCount(25);if(detail)setDetail(await request<Detail>({saleId:detail.sale.id}));})}>Actualizar seguimiento</button>
  {!list&&!error&&<p role="status">Cargando ventas…</p>}
  {list&&!detail&&<><p>{list.vendorName}{!own&&<> · Enlace válido hasta {new Date(list.expiresAt).toLocaleDateString('es-AR')}</>}</p><p>{own?'Ventas asignadas a tu cuenta de vendedor afiliado.':'Ventas seleccionadas por Administración.'} Los estados y pagos se actualizan al consultar.</p>{list.unavailable>0&&<p>Hay ventas que ya no están disponibles en este enlace.</p>}<div className="grid gap-3 sm:grid-cols-2"><label className="min-w-0">Buscar cliente o producto<input type="search" className={control} value={query} onChange={e=>{setQuery(e.target.value);setVisibleCount(25);}} placeholder="Nombre o producto"/></label><label className="min-w-0">Ordenar ventas por<select className={control} value={order} onChange={e=>{setOrder(e.target.value as HistoricalSaleOrder);setVisibleCount(25);}}>{historicalSaleOrders.map(([value,label])=><option key={value} value={value}>{own&&value==='original'?'Orden de carga':label}</option>)}</select></label></div><p role="status">{filtered.length} de {list.items.length} ventas{own?' cargadas':''} · Mostrando {Math.min(visibleCount,filtered.length)}</p>{order.startsWith('payment-')&&<p className="text-sm">Las ventas sin pagos registrados aparecen al final.</p>}{!filtered.length&&<p>{list.items.length?'No hay ventas que coincidan con la búsqueda.':own?'No hay ventas anteriores asignadas a tu cuenta.':'No hay ventas disponibles en este enlace.'}</p>}{query&&<button className={button} onClick={()=>{setQuery('');setVisibleCount(25);}}>Limpiar búsqueda</button>}<ul className="space-y-3">{filtered.slice(0,visibleCount).map(sale=><li key={sale.id} data-shared-sale={sale.id}><button className="w-full space-y-2 rounded-xl border border-border-color bg-surface p-4 text-left" disabled={busy} onClick={()=>void act(()=>open(sale.id))}><h2 className="break-words font-bold">{sale.clientName}</h2>{summary(sale)}<span className="block font-semibold text-brand-primary">Ver y comentar</span></button></li>)}</ul>{visibleCount<filtered.length&&<button className={button} disabled={busy} onClick={()=>setVisibleCount(count=>count+25)}>Ver más ventas</button>}{own&&list.nextSaleCursor&&<><p className="text-sm">Quedan ventas por cargar. La búsqueda y el orden se aplican a las ventas cargadas.</p><button className={button} disabled={busy} onClick={()=>void act(async()=>{const next=await request<List>({saleCursor:list.nextSaleCursor!});setList({...next,items:[...new Map([...list.items,...next.items].map(sale=>[sale.id,sale])).values()]});setVisibleCount(count=>count+25);})}>Cargar más ventas anteriores</button></>}</>}
  {detail&&<section className="space-y-4 rounded-xl border border-border-color bg-surface p-4" data-testid="affiliate-sale-detail"><button className={button} disabled={busy} onClick={()=>{if(!text.trim()||window.confirm('¿Volver sin guardar este comentario?')){setDetail(null);setText('');pending.current=null;}}}>Volver a las ventas</button><h2 className="break-words text-xl font-bold">{detail.sale.clientName}</h2>{summary(detail.sale)}
   <section aria-label="Plan de cuotas" className="space-y-3"><h3 className="font-bold">Plan de cuotas</h3><p className="text-sm">Solo consulta. Los pagos se registran y corrigen desde Administración.</p><div className="grid gap-3 sm:grid-cols-2">{detail.installments.map(row=><article key={row.number} data-shared-installment={row.number} className="min-w-0 space-y-2 rounded-xl border border-border-color p-3"><h4 className="font-semibold">Cuota {row.number} · {row.status==='PAGADA'?'Pagada':row.status==='PARCIAL'?'Pago parcial':'Pendiente'}{row.overdue?' · Vencida':''}</h4><p>Vencimiento: {row.dueDate?date(row.dueDate):'Sin fecha informada'}</p><p>Importe: {new Intl.NumberFormat('es-AR',{style:'currency',currency:detail.sale.currency}).format(row.amountCents/100)}</p><p>Pagado: {new Intl.NumberFormat('es-AR',{style:'currency',currency:detail.sale.currency}).format(row.paidCents/100)} · Saldo: {new Intl.NumberFormat('es-AR',{style:'currency',currency:detail.sale.currency}).format(row.balanceCents/100)}</p><p>Último pago: {date(row.lastPaymentDate)}</p><h5 className="font-semibold">Pagos registrados</h5>{!detail.payments.some(p=>p.installmentNumber===row.number)&&<p className="text-sm">{detail.nextPaymentCursor?'Sin pagos en los registros cargados. Cargá los anteriores para completar el historial.':'Sin pagos registrados en esta cuota.'}</p>}<ul className="space-y-2">{detail.payments.filter(p=>p.installmentNumber===row.number).map(p=><li key={p.id} data-shared-payment className="border-t border-border-color pt-2"><p>{date(p.paidOn)} · {new Intl.NumberFormat('es-AR',{style:'currency',currency:detail.sale.currency}).format(p.amountCents/100)}</p><p className="text-sm">{p.reversed?'Anulado · no suma al pagado':'Vigente'}{p.historical?' · Registro histórico':''}</p></li>)}</ul></article>)}</div><p className="text-sm">Los registros históricos pueden agrupar abonos anteriores; se muestran las fechas e importes guardados, sin reconstruir pagos inexistentes.</p>{detail.nextPaymentCursor&&<><p>Historial parcial: quedan pagos anteriores por cargar.</p><button className={button} disabled={busy} onClick={()=>void act(async()=>{const next=await request<Detail>({saleId:detail.sale.id,paymentCursor:detail.nextPaymentCursor!,paymentRevision:String(detail.paymentRevision)});setDetail({...next,items:detail.items,nextCursor:detail.nextCursor,payments:[...new Map([...detail.payments,...next.payments].map(p=>[p.id,p])).values()]});})}>Ver pagos anteriores</button></>}</section>
   <form className="space-y-3" onSubmit={e=>{e.preventDefault();void act(async()=>{
    const key=JSON.stringify({saleId:detail.sale.id,text});if(pending.current?.key!==key)pending.current={key,commandId:crypto.randomUUID()};
    await request({},{...(own?{}:{shareId}),saleId:detail.sale.id,commandId:pending.current.commandId,text});
    setText('');pending.current=null;setNotice('Comentario guardado. Administración puede verlo.');
    setDetail(await request<Detail>({saleId:detail.sale.id}));
   });}}><label className="block">Comentario sobre la situación<textarea className={control} rows={4} required maxLength={2000} disabled={busy} value={text} onChange={e=>setText(e.target.value)}/></label><p className="text-sm">{guest?'Se registrará desde este enlace, con fecha e identidad no verificada.':'Se guardará con tu nombre y fecha.'} No registra un pago ni modifica una promesa de pago.</p><button className={button} disabled={busy||!text.trim()}>Guardar comentario</button></form>
   <h3 className="font-bold">Historial de comentarios</h3>{!detail.items.length&&<p>Sin comentarios todavía.</p>}<ul>{detail.items.map(n=><li key={n.id} className="border-b border-border-color py-3"><p className="text-sm">{historicalCommentAuthor(n)} · {new Date(n.createdAt).toLocaleString('es-AR')}</p><p className="whitespace-pre-wrap break-words">{n.text}</p></li>)}</ul>{detail.nextCursor&&<button className={button} disabled={busy} onClick={()=>void act(async()=>{const next=await request<Detail>({saleId:detail.sale.id,cursor:detail.nextCursor!});setDetail({...next,items:[...detail.items,...next.items]});})}>Ver comentarios anteriores</button>}
  </section>}
 </div>;
}
