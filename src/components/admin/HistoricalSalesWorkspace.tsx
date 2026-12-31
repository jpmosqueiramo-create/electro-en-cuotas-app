'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import {CatalogDialog} from '@/components/admin/catalog/CatalogDialog';
import {HistoricalSalesShare,HistoricalAffiliateComments} from '@/components/admin/HistoricalSalesShare';
import {historicalCommentAuthor,type HistoricalAffiliateFollowUp} from '@/lib/historicalSalesSharing';
import {HistoricalClientDocuments} from '@/components/admin/HistoricalClientDocuments';
import {HistoricalSavedClientEditor} from '@/components/admin/HistoricalSavedClientEditor';
import {HistoricalClientPicker} from '@/components/admin/HistoricalClientPicker';
import {PageHeader} from '@/components/PageHeader';
import {compareHistoricalPromises,historicalCollectionAge,compareHistoricalLastPayments,type HistoricalPaymentOrder,type HistoricalLastPayment,historicalSearch,historicalSummary,type HistoricalSale,type HistoricalSaleInput,type HistoricalPayment} from '@/lib/historicalSales';
import {argentinaBusinessDate} from '@/lib/productionV2/businessDate';
const control='min-h-11 w-full min-w-0 rounded-xl border border-border-color bg-surface px-3 py-2 text-sm text-text-primary';
const button='admin-control min-h-11 rounded-xl border border-border-color bg-surface px-4 py-2 text-sm font-semibold text-brand-primary disabled:opacity-40';
const primary=button.replace('bg-surface','bg-brand-primary').replace('text-brand-primary','text-white');
const money=(cents:number,currency='ARS')=>new Intl.NumberFormat('es-AR',{style:'currency',currency}).format(cents/100);
const date=(s:string|null)=>s?new Intl.DateTimeFormat('es-AR',{timeZone:'UTC'}).format(new Date(s+'T12:00:00Z')):'—';
type ListOrder=HistoricalPaymentOrder|'promise'|'oldestUnpaid'|'';
type Row=HistoricalSale&{affiliateFollowUp?:HistoricalAffiliateFollowUp;lastPayment?:HistoricalLastPayment|null;summary:ReturnType<typeof historicalSummary>};
type Detail=Row&{payments:HistoricalPayment[];nextPaymentCursor:string|null};
type Draft=HistoricalSaleInput&{id:string};
function Summary({summary:s,currency='ARS'}:{currency?:string;summary:Row['summary']}){return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Total original',money(s.totalCents,currency)],['Pagado',money(s.paidCents,currency)],['Saldo pendiente',money(s.balanceCents,currency)],['Cuotas pagadas',`${s.paidInstallmentCount} de ${s.installments.length}`]].map(([label,value])=><div key={label} className="min-w-0 rounded-xl bg-background-main p-3"><dt className="text-xs text-text-secondary">{label}</dt><dd className="break-words font-semibold tabular-nums">{value}</dd></div>)}</dl>;}
function HistoricalVendorAssignment({ sale, busy, vendors, start, save }: {
  sale: HistoricalSale;
  busy: boolean;
  vendors: { id: string; nombre: string }[];
  start: (ready: (transferable: number[] | null) => void) => void;
  save: (vendorId: string, commissionInstallments: number[]) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [destination, setDestination] = useState(sale.vendorId ?? '');
  const [transferable, setTransferable] = useState<number[] | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const commissions = Object.entries(sale.commissionByInstallment ?? {});
  const target = vendors.find(v => v.id === destination);
  const changed = destination !== (sale.vendorId ?? '');
  const candidates = commissions.filter(([, c]) => c.vendorId !== destination);
  const eligible = candidates.filter(([n]) => transferable?.includes(Number(n)));
  const total = eligible.reduce((sum, [n, c]) => selected.includes(Number(n)) ? sum + c.amountCents : sum, 0);
  const current = sale.vendorName || sale.vendorId || 'Sin asignar';

  function choose(id: string) {
    setDestination(id);
    setSelected([]);
  }

  return <section className="min-w-0 space-y-3 rounded-xl border border-border-color p-3" aria-label="Asignación de la venta">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 break-words">
        <h3 className="text-sm text-text-secondary">Vendedor afiliado actual</h3>
        <p className="font-semibold">{current}</p>
      </div>
      {!editing && <button type="button" className={button} disabled={busy} onClick={() => start(available => {
        setTransferable(available);
        choose(sale.vendorId ?? '');
        setEditing(true);
      })}>{sale.vendorId ? 'Reasignar venta' : 'Asignar vendedor afiliado'}</button>}
    </div>
    {editing && <fieldset disabled={busy} className="min-w-0 space-y-3">
      <label className="block text-sm font-semibold">Vendedor afiliado de destino
        <select className={control} name="assignmentVendor" value={destination} onChange={e => choose(e.target.value)}>
          {!commissions.length && <option value="">Sin asignar</option>}
          {sale.vendorId && !vendors.some(v => v.id === sale.vendorId) &&
            <option disabled value={sale.vendorId}>{current} (inactivo)</option>}
          {vendors.map(v => <option key={v.id} value={v.id}>{v.nombre}</option>)}
        </select>
      </label>
      {!vendors.length && <p role="status">No hay vendedores afiliados activos disponibles.</p>}
      {commissions.length > 0 && <div className="space-y-2 text-sm">
        <h4 className="font-semibold">Comisiones registradas</h4>
        {transferable === null ? <p role="alert">No se pudo verificar qué comisiones podés trasladar. Podés cambiar solo la venta o volver a intentarlo.</p>
          : target && candidates.length > 0 ? <>
          {eligible.length > 0 && <p>Marcá las que querés trasladar a <strong>{target.nombre}</strong>. Las demás quedan con su vendedor afiliado actual.</p>}
          {eligible.length > 1 && <button type="button" className="min-h-11 font-semibold text-brand-primary"
            onClick={() => setSelected(selected.length === eligible.length ? [] : eligible.map(([n]) => Number(n)))}>
            {selected.length === eligible.length ? 'Desmarcar todas' : 'Seleccionar todas'}
          </button>}
          <div className="max-h-60 divide-y divide-border-color overflow-y-auto">
            {candidates.map(([n, c]) => <label key={n} className="flex min-h-11 items-center gap-3 py-2">
              <input type="checkbox" name="transferCommission" value={n} className="size-5 shrink-0 accent-brand-primary"
                disabled={!transferable.includes(Number(n))} checked={selected.includes(Number(n))} onChange={e => setSelected(e.target.checked
                  ? [...selected, Number(n)] : selected.filter(value => value !== Number(n)))}/>
              <span className="min-w-0 flex-1 break-words">Cuota {n} · {c.vendorName}
                {!transferable.includes(Number(n)) && <small className="block text-text-secondary">No disponible para trasladar</small>}
              </span>
              <strong className="tabular-nums">{money(c.amountCents)}</strong>
            </label>)}
          </div>
          <p className="text-text-secondary">Se conserva el importe original en pesos. Las comisiones con reversa o liquidación confirmada o pagada quedan bloqueadas.</p>
        </> : <p>Elegí otro vendedor afiliado para trasladar comisiones.</p>}
      </div>}
      {(changed || selected.length > 0) && <div role="status" className="space-y-1 break-words rounded-xl bg-background-main p-3 text-sm">
        {changed && <p>{destination ? <>La venta pasará a <strong>{target?.nombre}</strong>.</> : 'La venta quedará sin asignar.'}</p>}
        {selected.length > 0 ? <p>Se trasladará {money(total)} en {selected.length === 1 ? 'una comisión' : selected.length + ' comisiones'} a <strong>{target?.nombre}</strong>.</p>
          : commissions.length > 0 && <p>Las comisiones ya generadas se mantienen sin cambios.</p>}
      </div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={busy || (!changed && !selected.length) || (!!destination && !target)}
          onClick={() => save(destination, selected)}>{sale.vendorId ? 'Confirmar reasignación' : 'Guardar vendedor afiliado'}</button>
        <button type="button" className={button} onClick={() => setEditing(false)}>Cancelar</button>
      </div>
    </fieldset>}
  </section>;
}

export function HistoricalSalesWorkspace({initialSaleId}:{initialSaleId?:string}){
 const {user}=useAuth();const [rows,setRows]=useState<Row[]|null>(null),[cursor,setCursor]=useState<string|null>(null),[draft,setDraft]=useState<Draft|null>(null),[detail,setDetail]=useState<Detail|null>(null);
 const [vendorFilter,setVendorFilter]=useState('');
 const [loadVendorList,setLoadVendorList]=useState(false);
 const listedVendors=new Map<string,string>();
 for(const sale of rows??[]){
  if(sale.vendorId)listedVendors.set(sale.vendorId,sale.vendorName||sale.vendorId);
 }
 const filterVendors=[...listedVendors].sort((a,b)=>a[1].localeCompare(b[1],'es')||a[0].localeCompare(b[0]));
 const [promiseFilter,setPromiseFilter]=useState('all'),[promiseDate,setPromiseDate]=useState(argentinaBusinessDate);
 const [order,setOrder]=useState<ListOrder>('');
 const [localityFilter,setLocalityFilter]=useState(''),[editedLocality,setEditedLocality]=useState('');
 const [promisedOn,setPromisedOn]=useState(''),[followUpComment,setFollowUpComment]=useState('');
 const localityQuery=historicalSearch(localityFilter);
 const latestLoad=useRef<symbol|null>(null);
 const [review,setReview]=useState(false),[q,setQ]=useState(''),[filter,setFilter]=useState('ALL'),[from,setFrom]=useState(''),[to,setTo]=useState('');
 const [confirmDelete,setConfirmDelete]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[selected,setSelected]=useState(0),[payAmount,setPayAmount]=useState(''),[paidOn,setPaidOn]=useState(argentinaBusinessDate),[kind,setKind]=useState('FOLLOW_UP'),[reference,setReference]=useState(''),[reversing,setReversing]=useState(''),[reason,setReason]=useState('');
 const [commissionRow,setCommissionRow]=useState(0),[vendorId,setVendorId]=useState(''),[vendorOptions,setVendorOptions]=useState<{id:string;nombre:string}[]>([]);
 const [receivedPesos,setReceivedPesos]=useState('');
 async function loadVendors(){
   const data=await request('?vendors=1');
   setVendorOptions(data.vendedores);
 }
 const vendorChoices=vendorOptions.map(v=><option key={v.id} value={v.id}>{v.nombre}</option>);
 const flight=useRef(false),pending=useRef<{key:string;commandId:string}|null>(null);
 const request=useCallback(async(path='',body?:unknown)=>{if(!user)throw Error('Ingresá nuevamente.');const r=await fetch('/api/admin/ventas-anteriores'+path,{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:`Bearer ${await user.getIdToken()}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw Error(data.error??'No se pudo completar la consulta.');return data;},[user]);
 const receiptOrder=order==='paidOn'||order==='recordedAt'?order:'';
 const allPages=loadVendorList||!!vendorFilter||promiseFilter!=='all'||!!localityQuery||!!order||filter==='OVERDUE'||filter==='CURRENT';
 const load=useCallback(async()=>{
  const run=Symbol();
  latestLoad.current=run;
  const items:Row[]=[];
  let next:string|null=null;
  do{
   const params=new URLSearchParams();
   if(receiptOrder)params.set('order',receiptOrder);
   if(next)params.set('cursor',next);
   const page=await request(params.size?'?'+params.toString():'');
   if(run!==latestLoad.current)return;
   items.push(...page.items);
   next=page.nextCursor;
  }while(allPages&&next);
  setRows(items);setCursor(next);
 },[allPages,receiptOrder,request]);
 useEffect(()=>{setDraft(null);setDetail(null);},[user]);
 useEffect(()=>{
  let active=true;
  setRows(null);setCursor(null);setError('');
  if(user)void load().catch(e=>{if(active)setError(e.message);});
  return ()=>{active=false;latestLoad.current=null;};
 },[load,user]);
 async function act(work:()=>Promise<void>){if(flight.current)return;flight.current=true;setBusy(true);setError('');setNotice('');try{await work();}catch(e){setError(e instanceof Error?e.message:'No se pudo guardar.');}finally{flight.current=false;setBusy(false);}}
 const showDetail=useCallback((sale:Detail)=>{setConfirmDelete(false);setDetail(sale);setEditedLocality(sale.locality??'');setPromisedOn(sale.promisedOn??'');setFollowUpComment(sale.followUpComment??'');setCommissionRow(0);setSelected(0);setReversing('');setReason('');},[]);
 useEffect(()=>{
  if(!user||!initialSaleId)return;
  let active=true;
  void request('?id='+encodeURIComponent(initialSaleId)).then(data=>{if(!data.sale)throw Error('Venta no disponible.');if(active)showDetail(data.sale);}).catch(e=>{if(active)setError(e.message);});
  return ()=>{active=false;};
 },[initialSaleId,user,request,showDetail]);
 async function open(id:string){const data=await request('?id='+encodeURIComponent(id));if(!data.sale)throw Error('Venta no disponible.');showDetail(data.sale);}
 async function command(id:string,revision:number,action:string,data:unknown){const base={saleId:id,expectedRevision:revision,action,data},key=JSON.stringify(base);if(pending.current?.key!==key)pending.current={key,commandId:crypto.randomUUID()};await request('',{...base,commandId:pending.current.commandId});if(action==='DELETE'){
  setDetail(null);setConfirmDelete(false);setRows(previous=>previous?.filter(row=>row.id!==id)??null);
  setNotice('Venta anterior eliminada.');
  await load();
 }else{await load();await open(id);}pending.current=null;}
 function create(){setDraft({id:crypto.randomUUID(),clientName:'',locality:'',clientDocument:'',phone:'',product:'',saleDate:'',originalReference:'',notes:'',installments:Array.from({length:12},(_,i)=>({number:i+1,dueDate:null,amountCents:0,paidCents:0,paidOn:null}))});setDetail(null);setReview(false);setError('');setNotice('');}
 function editRow(index:number,patch:Partial<Draft['installments'][number]>){setDraft(old=>old?{...old,installments:old.installments.map((row,i)=>i===index?{...row,...patch}:row)}:old);setReview(false);}
 const today=argentinaBusinessDate();
 const targetPromise=promiseFilter==='today'?today:promiseDate;
 const visible=(rows??[]).map(r=>({...r,collection:historicalCollectionAge(r,r.summary.balanceCents,today)})).filter(r=>{const search=historicalSearch(`${r.clientName} ${r.clientDocument} ${r.phone} ${r.product} ${r.originalReference}`);return historicalSearch(q).split(/\s+/).every(token=>search.includes(token))&&(!vendorFilter||(r.vendorId?'vendor:'+r.vendorId:'unassigned')===vendorFilter)&&historicalSearch(r.locality??'').includes(localityQuery)&&(promiseFilter==='all'||(r.summary.balanceCents>0&&!!targetPromise&&r.promisedOn===targetPromise))&&(!from||r.saleDate>=from)&&(!to||r.saleDate<=to)&&(filter==='ALL'||filter==='OVERDUE'&&r.collection.overdue||filter==='PAID'&&r.summary.balanceCents===0||filter==='CURRENT'&&r.summary.balanceCents>0&&!r.collection.overdue);});
 if(order==='promise')visible.sort((a,b)=>compareHistoricalPromises(a,b,today));
 else if(order==='oldestUnpaid'){
  visible.sort((a,b)=>Number(!a.summary.balanceCents)-Number(!b.summary.balanceCents)||a.collection.since.localeCompare(b.collection.since)||a.id.localeCompare(b.id));
 }else if(receiptOrder)visible.sort((a,b)=>compareHistoricalLastPayments(a,b,receiptOrder));
 const preview=draft?.installments.every(row=>row.amountCents>0)?historicalSummary({installments:draft.installments,paidByInstallment:draft.installments.map(row=>Number.isSafeInteger(row.paidCents)&&row.paidCents>=0&&row.paidCents<=row.amountCents?row.paidCents:0)}):null;
 return <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-8" data-testid="historical-sales"><PageHeader title="Ventas anteriores" subtitle="Cargá tus ventas previas y continuá el seguimiento de sus cuotas." actions={<button className={primary} disabled={busy||!!draft} onClick={()=>{create();void loadVendors().catch(e=>setError(e.message));}}>Cargar venta anterior</button>}/>
 <p className="text-sm text-text-secondary">Este módulo conserva el plan original. Registrar pagos no genera comisiones. Podés autorizarlas por cuota desde el detalle de la venta.</p>
 {!detail&&error&&<p role="alert" className="rounded-xl bg-red-50 p-4 text-red-900">{error}</p>}{!detail&&notice&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-900">{notice}</p>}
 {draft&&<form data-testid="historical-create" className="min-w-0 space-y-5 rounded-2xl border border-border-color bg-surface p-4 sm:p-6" onSubmit={e=>{e.preventDefault();if(!draft.installments.every(row=>row.amountCents>0)){setError('Completá el importe de cada cuota.');return;}if(!review){setReview(true);return;}void act(async()=>{const {id,...input}=draft;await command(id,0,'CREATE',input);setDraft(null);setReview(false);setNotice('Venta anterior guardada con su saldo original.');});}}>
 <HistoricalClientPicker disabled={busy} onSelect={fields=>{setDraft(old=>old?{...old,...fields}:old);setReview(false);}}/><h2 className="font-heading text-xl font-bold">1. Datos de la venta original</h2><fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">{([['clientName','Nombre y apellido',200],['clientDocument','DNI o referencia del cliente (opcional)',50],['phone','Teléfono (opcional)',50],['locality','Localidad (opcional)',120],['product','Producto o descripción de la venta',300],['originalReference','Número o comprobante original (opcional)',100]] as const).map(([key,label,max])=><label key={key} className="min-w-0 space-y-1"><span>{label}</span><input className={control} name={key} value={draft[key]} maxLength={max} required={key==='clientName'||key==='product'} onChange={e=>{setDraft({...draft,[key]:e.target.value});setReview(false);}}/></label>)}<label>Vendedor afiliado<select className={control} value={draft.vendorId??''} onChange={e=>{setDraft({...draft,vendorId:e.target.value});setReview(false);}}><option value="">Sin asignar</option>{vendorChoices}</select></label><label className="space-y-1">Fecha original de venta<input className={control} name="saleDate" type="date" max={argentinaBusinessDate()} value={draft.saleDate} required onChange={e=>{setDraft({...draft,saleDate:e.target.value});setReview(false);}}/></label><label>Fecha de promesa de pago<input className={control} type="date" value={draft.promisedOn??''} onChange={e=>{setDraft({...draft,promisedOn:e.target.value});setReview(false);}}/></label><label>Comentario de seguimiento<textarea className={control} maxLength={1000} value={draft.followUpComment??''} onChange={e=>{setDraft({...draft,followUpComment:e.target.value});setReview(false);}}/></label><label className="space-y-1 sm:col-span-2">Observaciones (opcional)<textarea className={control} value={draft.notes} maxLength={1000} onChange={e=>{setDraft({...draft,notes:e.target.value});setReview(false);}}/></label></fieldset>
 <h2 className="font-heading text-xl font-bold">2. Cuotas originales y pagos anteriores</h2>
 <p className="text-sm text-text-secondary">Dejá vacía la fecha de pago si la cuota sigue pendiente. Si ya hubo un pago parcial, indicá la fecha y el importe aplicado.</p>
 <fieldset disabled={busy} className="min-w-0">
 <div className="mb-4 grid gap-4 sm:grid-cols-2"><label>Cantidad de cuotas<select className={control} value={draft.installments.length} onChange={e=>{
   const count=Number(e.target.value);
   if(draft.installments.slice(count).some(row=>row.amountCents||row.paidOn)&&!window.confirm('¿Quitar las últimas cuotas y sus datos de esta carga?'))return;
   setDraft({...draft,installments:Array.from({length:count},(_,i)=>draft.installments[i]??{number:i+1,dueDate:null,amountCents:0,paidCents:0,paidOn:null})});setReview(false);
 }}>{Array.from({length:12},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>
 <label>Moneda de las cuotas<select className={control} value={draft.currency??'ARS'} onChange={e=>{
   if(draft.installments.some(row=>row.amountCents)&&!window.confirm('¿Cambiar la moneda y volver a cargar los importes?'))return;
   setDraft({...draft,currency:e.target.value as 'ARS'|'USD',installments:draft.installments.map(row=>({number:row.number,dueDate:row.dueDate,amountCents:0,paidCents:0,paidOn:null}))});setReview(false);
 }}><option value="ARS">Pesos argentinos (ARS)</option><option value="USD">Dólares (USD)</option></select></label></div>
 <table className="w-full table-fixed border-collapse text-sm">
 <thead><tr className="border-b border-border-color text-left"><th scope="col" className="w-14 py-2">Cuota</th><th scope="col" className="p-2">Importe ({draft.currency??"ARS"})</th><th scope="col" className="p-2">Fecha de pago</th><th scope="col">Importe aplicado ({draft.currency??"ARS"})</th>{draft.currency==="USD"&&<th>Pesos recibidos</th>}</tr></thead>
 <tbody>{draft.installments.map((row,i)=><tr key={row.number} data-historical-installment={row.number} className="border-b border-border-color">
 <th scope="row" className="text-left">{row.number}</th>
 <td className="p-1"><input required className={control} aria-label={`Importe cuota ${row.number}`} type="number" step="0.01" min="0.01" value={row.amountCents?row.amountCents/100:''} onChange={event=>{const amountCents=Math.round(Number(event.target.value)*100);editRow(i,{amountCents,paidCents:row.paidOn?(row.paidCents===row.amountCents?amountCents:row.paidCents):0});}}/></td>
 <td className="p-1"><input className={control} aria-label={`Fecha de pago cuota ${row.number}`} type="date" min={draft.saleDate||undefined} max={argentinaBusinessDate()} value={row.paidOn??''} onChange={event=>{const paidOn=event.target.value||null;editRow(i,{paidOn,paidCents:paidOn?(row.paidOn?row.paidCents:row.amountCents):0,...(!paidOn?{receivedArsCents:undefined}:{})});}}/></td>
 <td><input className={control} aria-label={`Importe aplicado cuota ${row.number}`} type="number" disabled={!row.paidOn} required={!!row.paidOn} min="0.01" step="0.01" max={row.amountCents/100} value={row.paidCents?row.paidCents/100:''} onChange={event=>editRow(i,{paidCents:Math.round(Number(event.target.value)*100)})}/></td>
 {draft.currency==="USD"&&<td><input aria-label={`Pesos recibidos cuota ${row.number}`} disabled={!row.paidOn} required={!!row.paidOn} className={control} type="number" min="0.01" step="0.01" value={row.receivedArsCents?row.receivedArsCents/100:''} onChange={e=>editRow(i,{receivedArsCents:Math.round(Number(e.target.value)*100)})}/></td>}
 </tr>)}</tbody>
 </table>
 </fieldset>
 {preview&&<Summary currency={draft.currency} summary={preview}/>}
 {review&&<div data-testid="historical-confirm" className="rounded-xl border border-amber-200 bg-amber-50 p-4"><h3 className="font-bold">Revisá antes de guardar</h3><p className="break-words">{draft.clientName}{draft.locality && ' · '+draft.locality} · {draft.product} · Venta del {date(draft.saleDate)}</p><p>{draft.installments.length} cuotas. Los pagos cargados quedarán identificados como anteriores a la incorporación al sistema.</p></div>}
 <div className="flex flex-wrap gap-3"><button className={primary} disabled={busy||!draft.installments.length}>{busy?'Guardando…':review?'Confirmar carga de venta anterior':'Revisar venta'}</button><button type="button" className={button} disabled={busy} onClick={()=>{if(window.confirm('¿Descartar esta carga sin guardar?'))setDraft(null);}}>Cancelar carga</button></div></form>}
 {detail&&<CatalogDialog title={detail.clientName} wide closeLabel="Cerrar detalle" closeDisabled={busy} onClose={()=>setDetail(null)}><section data-testid="historical-detail" className="min-w-0 space-y-5 rounded-2xl border border-border-color bg-surface p-4 sm:p-6">{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}<div className="flex flex-wrap justify-between gap-3"><div><p className="break-words">{detail.product} · Venta del {date(detail.saleDate)}</p>{detail.originalReference&&<p className="break-words">Referencia: {detail.originalReference}</p>}{detail.notes&&<p className="whitespace-pre-wrap break-words text-sm">{detail.notes}</p>}</div></div>
 <HistoricalVendorAssignment key={detail.id + ':assignment:' + detail.revision} sale={detail} busy={busy} vendors={vendorOptions}
   start={ready => void act(async () => {
     const [, options] = await Promise.all([
       loadVendors(),
       Object.keys(detail.commissionByInstallment ?? {}).length
         ? request('?assignment=' + encodeURIComponent(detail.id)).catch(() => null) : null,
     ]);
     if (options && options.revision !== detail.revision) throw Error('Otra sesión actualizó la venta. Volvé a abrir el detalle.');
     ready(options?.transferable ?? null);
   })}
   save={(vendorId, commissionInstallments) => void act(async () => {
     await command(detail.id, detail.revision, 'SET_VENDOR', { vendorId, commissionInstallments });
     setNotice(commissionInstallments.length ? 'Reasignación guardada. Se actualizaron las comisiones seleccionadas.' : 'Vendedor afiliado actualizado.');
   })}/>
 <label>Localidad<input className={control} name="editLocality" maxLength={120} value={editedLocality} disabled={busy} onChange={e=>setEditedLocality(e.target.value)}/></label>
 <label>Fecha de promesa de pago<input className={control} type="date" name="editPromisedOn" disabled={busy} value={promisedOn} onChange={e=>setPromisedOn(e.target.value)}/></label>
 <label>Comentario de seguimiento<textarea className={control} maxLength={1000} name="editFollowUpComment" disabled={busy} value={followUpComment} onChange={e=>setFollowUpComment(e.target.value)}/></label>
 {(promisedOn!==(detail.promisedOn??'')||followUpComment.trim()!==(detail.followUpComment??'')||editedLocality.trim()!==(detail.locality??''))&&<button className={button} disabled={busy} onClick={()=>void act(async()=>{await command(detail.id,detail.revision,'SET_FOLLOW_UP',{locality:editedLocality,promisedOn,followUpComment});setNotice('Seguimiento guardado.');})}>Guardar seguimiento</button>}
 <HistoricalSavedClientEditor key={detail.id+':'+detail.revision} sale={detail} disabled={busy} onSave={fields=>act(async()=>{await command(detail.id,detail.revision,'SET_CLIENT',fields);setNotice('Datos del cliente actualizados. Cuotas y pagos conservados.');})}/>
 <HistoricalClientDocuments key={detail.id+':docs:'+detail.revision} sale={detail} disabled={busy}/>
 <Summary currency={detail.currency} summary={detail.summary}/>
 <HistoricalAffiliateComments key={detail.id} saleId={detail.id}/><h3 className="font-bold">Cuotas y pagos</h3><div className="grid gap-3 sm:grid-cols-2">{detail.summary.installments.map(row=><article key={row.number} data-tracked-installment={row.number} className="min-w-0 space-y-2 rounded-xl border border-border-color p-3"><div className="flex flex-wrap justify-between gap-2"><h4 className="font-semibold">Cuota {row.number}{row.dueDate?` · Vencimiento ${date(row.dueDate)}`:null}</h4><span className={`rounded-lg px-2 py-1 text-sm font-semibold ${!row.balanceCents?'bg-emerald-50 text-emerald-900':row.overdue?'bg-red-50 text-red-900':'bg-amber-50 text-amber-950'}`}>{!row.balanceCents?'Pagada':row.overdue?'Vencida':row.paidCents?'Pago parcial':'Pendiente'}</span></div><p>Importe: {money(row.amountCents,detail.currency)} · Pagado: {money(row.paidCents,detail.currency)}</p><p className="font-semibold">Saldo: {money(row.balanceCents,detail.currency)}</p>{row.carryCents>0&&<p>Saldo anterior: {money(row.carryCents,detail.currency)} · Total a cobrar: <strong>{money(row.collectionCents,detail.currency)}</strong></p>}<p className="text-sm">Último pago: {date(detail.lastPaidOnByInstallment[row.number-1])}</p>{row.balanceCents>0&&<button className={button} disabled={busy} onClick={()=>{setReceivedPesos('');setSelected(row.number);setPayAmount(String(row.collectionCents/100));setPaidOn(argentinaBusinessDate());setReference('');setKind('FOLLOW_UP');}}>Registrar pago de cuota {row.number}</button>}{detail.commissionByInstallment?.[row.number]?<p className="text-sm font-semibold">Comisión registrada · {money(detail.commissionByInstallment[row.number].amountCents)} · {detail.commissionByInstallment[row.number].vendorName}</p>:row.balanceCents===0&&<button type="button" className={button} disabled={busy} onClick={()=>void act(async()=>{
  setCommissionRow(0);setVendorId(detail.vendorId??'');
  if(!detail.vendorId)await loadVendors();
  setSelected(0);setCommissionRow(row.number);
 })}>Generar comisión</button>}</article>)}</div>
 {commissionRow>0&&<form className="space-y-3 rounded-xl border border-border-color p-4" onSubmit={event=>{
  event.preventDefault();if(!vendorId)return;
  void act(async()=>{await command(detail.id,detail.revision,'COMMISSION',{installmentNumber:commissionRow,vendorId});setNotice('Comisión registrada.');});
 }}>
  <h3 className="font-semibold">Generar comisión · Cuota {commissionRow}</h3>
  {detail.vendorId?<p>Vendedor afiliado: {detail.vendorName}</p>:<label className="block">Vendedor afiliado
    <select required className={control} value={vendorId} onChange={event=>setVendorId(event.target.value)}>
      <option value="">Seleccioná un vendedor afiliado</option>
      {vendorOptions.map(vendor=><option key={vendor.id} value={vendor.id}>{vendor.nombre}</option>)}
    </select>
  </label>}
  <p className="text-sm">Se aplica el porcentaje vigente del vendedor afiliado sobre {detail.currency==="USD"?"los pesos efectivamente recibidos por esta cuota":money(detail.installments[commissionRow-1].amountCents)}.</p>
  <button className={primary} disabled={busy||!vendorId}>Confirmar comisión</button>{' '}
  <button type="button" className={button} disabled={busy} onClick={()=>setCommissionRow(0)}>Cancelar</button>
 </form>}
 {selected>0&&<form data-testid="historical-payment-form" className="grid min-w-0 gap-4 rounded-xl border border-brand-primary bg-background-main p-4 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void act(async()=>{await command(detail.id,detail.revision,'PAY',{installmentNumber:selected,amountCents:Math.round(Number(payAmount)*100),paidOn,kind,reference,...(detail.currency==="USD"?{receivedArsCents:Math.round(Number(receivedPesos)*100)}:{})});setNotice('Pago registrado. El saldo de esta venta anterior se actualizó.');});}}><h3 className="font-bold sm:col-span-2">Registrar pago · Cuota {selected}</h3><p className="sm:col-span-2">El cobro cubre primero el saldo arrastrado. Si sobra, se aplica a las cuotas siguientes.</p><label>{detail.currency==="USD"?"Importe aplicado a la cuota (USD)":"Importe recibido ($)"}<input required className={control} aria-label="Importe del pago" type="number" min="0.01" step="0.01"  value={payAmount} onChange={e=>setPayAmount(e.target.value)}/></label>{detail.currency==="USD"&&<label>Pesos efectivamente recibidos (ARS)<input required className={control} type="number" min="0.01" step="0.01" value={receivedPesos} onChange={e=>setReceivedPesos(e.target.value)}/></label>}<label>Fecha en que se pagó<input required className={control} aria-label="Fecha del pago" type="date" min={detail.saleDate} max={argentinaBusinessDate()} value={paidOn} onChange={e=>setPaidOn(e.target.value)}/></label><label>Tipo de registro<select className={control} aria-label="Tipo de registro de pago" value={kind} onChange={e=>{setKind(e.target.value);setPaidOn(e.target.value==='HISTORICAL'?'':argentinaBusinessDate());}}><option value="FOLLOW_UP">Pago recibido durante el seguimiento</option><option value="HISTORICAL">Pago anterior que faltaba cargar</option></select></label><label>Referencia u observación (opcional)<input className={control} value={reference} maxLength={300} onChange={e=>setReference(e.target.value)}/></label><div className="flex flex-wrap gap-3 sm:col-span-2"><button className={primary} disabled={busy}>Confirmar pago de cuota {selected}</button><button type="button" className={button} disabled={busy} onClick={()=>setSelected(0)}>Cancelar</button></div></form>}
 <details className="space-y-3"><summary className="min-h-11 cursor-pointer py-3 font-semibold">Historial de pagos y correcciones</summary>{detail.payments.map(p=><article key={p.id} data-historical-payment={p.id} className="space-y-2 rounded-xl border border-border-color p-3"><p className="font-semibold">Cuota {p.installmentNumber} · {money(p.amountCents,detail.currency)} · {date(p.paidOn)}{p.receivedArsCents!==undefined&&` · Recibido en pesos: ${money(p.receivedArsCents)}`}</p><p className="text-sm">{p.kind==='HISTORICAL'?'Pago histórico cargado':'Pago de seguimiento'}{p.reversedAt?' · Revertido':''}</p>{p.paymentGroup&&<p>Parte de un pago distribuido entre cuotas.</p>}{p.reference&&<p className="break-words text-sm">{p.reference}</p>}{p.reversedAt?<p className="break-words text-sm">Motivo: {p.reversalReason}</p>:<button type="button" className={button} disabled={busy} onClick={()=>{setReversing(p.id);setReason('');}}>Corregir este pago</button>}{reversing===p.id&&!p.reversedAt&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();void act(async()=>{await command(detail.id,detail.revision,'REVERSE',{paymentId:p.id,reason});setNotice('Pago revertido. El registro original y su motivo quedaron conservados.');});}}><p className="text-sm">{p.paymentGroup?'Se revertirá el pago completo en todas las cuotas alcanzadas.':'Se restituirá el saldo de esta cuota.'} Después podés cargar el pago correcto.</p><label>Motivo de la corrección<input required className={control} value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label><button className={button} disabled={busy||!reason.trim()}>Confirmar corrección</button></form>}</article>)}{detail.nextPaymentCursor&&<button className={button} disabled={busy} onClick={()=>void act(async()=>{const data=await request('?id='+detail.id+'&cursor='+detail.nextPaymentCursor);setDetail(old=>old?{...data.sale,payments:[...old.payments,...data.sale.payments]}:old);})}>Ver más pagos</button>}</details>
 <div className="border-t border-border-color pt-4">
 {confirmDelete?<div className="space-y-3" data-testid="confirm-delete-sale"><p>¿Eliminar la venta de <strong>{detail.clientName}</strong> por {detail.product} del {date(detail.saleDate)}? Se quitará del listado y del seguimiento. Los cobros y las comisiones registrados se conservarán en el historial.</p>
 <button type="button" className={button} disabled={busy} onClick={()=>setConfirmDelete(false)}>Cancelar</button>{' '}
 <button type="button" className="min-h-11 rounded-xl bg-red-700 px-4 font-semibold text-white disabled:opacity-50" disabled={busy} onClick={()=>void act(()=>command(detail.id,detail.revision,'DELETE',{}))}>Confirmar eliminación</button>
 </div>:<button type="button" className={button} disabled={busy} onClick={()=>setConfirmDelete(true)}>Eliminar venta</button>}
 </div></section></CatalogDialog>}
 <section className="min-w-0 space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-heading text-xl font-bold">Seguimiento de ventas anteriores</h2><button className={button} disabled={busy} onClick={()=>void act(async()=>{await load();if(detail)await open(detail.id);})}>Actualizar listado</button></div><div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4"><label>Buscar cliente o producto<input className={control} type="search" aria-label="Buscar venta anterior" value={q} onChange={e=>setQ(e.target.value)} placeholder="Nombre, apellido, DNI o referencia"/></label><label>Filtrar por vendedor afiliado<select className={control} value={vendorFilter} onFocus={()=>{if(cursor||rows===null)setLoadVendorList(true);}} onChange={e=>setVendorFilter(e.target.value)}>
 <option value="">Todos los vendedores afiliados</option><option value="unassigned">Sin vendedor afiliado asignado</option>
 {vendorFilter.startsWith('vendor:')&&!listedVendors.has(vendorFilter.slice(7))&&<option value={vendorFilter}>Vendedor afiliado seleccionado</option>}
 {filterVendors.map(([id,name])=><option key={id} value={'vendor:'+id}>{name}</option>)}
 </select></label><label>Filtrar por localidad<input type="search" name="localityFilter" className={control} value={localityFilter} onChange={e=>setLocalityFilter(e.target.value)}/></label><label>Promesa de pago<select className={control} value={promiseFilter} onChange={e=>setPromiseFilter(e.target.value)}>
 <option value="all">Todas las ventas</option><option value="today">Con saldo y promesa para hoy</option><option value="date">Con saldo y promesa para una fecha</option>
 </select></label>{promiseFilter==='date'&&<label>Fecha prometida<input className={control} type="date" name="promiseDate" value={promiseDate} onChange={e=>setPromiseDate(e.target.value)}/></label>}<label>Ordenar ventas por<select className={control} disabled={busy} value={order} onChange={e=>setOrder(e.target.value as ListOrder)}><option value="">Orden habitual</option><option value="promise">Promesa de pago · hoy primero</option><option value="oldestUnpaid">Más tiempo sin cobros primero</option><option value="paidOn">Último pago del cliente · más reciente primero</option><option value="recordedAt">Último cobro registrado · más reciente primero</option></select></label><label>Estado de cuotas<select className={control} aria-label="Estado de ventas anteriores" value={filter} disabled={busy} onChange={e=>{setFilter(e.target.value);if(e.target.value==="OVERDUE")setOrder("oldestUnpaid");}}><option value="ALL">Todas</option><option value="OVERDUE">Con cuotas vencidas · más de un mes sin cobros</option><option value="CURRENT">Pendientes sin atraso registrado</option><option value="PAID">Pagadas por completo</option></select></label><label>Venta desde<input className={control} type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Venta hasta<input className={control} type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
 {vendorFilter.startsWith('vendor:')&&<HistoricalSalesShare key={(user?.uid??'')+vendorFilter+JSON.stringify(visible.map(row=>row.id))} vendorId={vendorFilter.slice(7)} saleIds={visible.map(row=>row.id)} ready={rows!==null&&!cursor&&!busy}/>}
 {rows===null?<p role="status">{error?'No se completó la carga. Usá Actualizar listado para reintentar.':'Cargando ventas anteriores…'}</p>:<><p role="status" className="text-sm text-text-secondary">{visible.length} ventas visibles · filtros sobre {rows.length} registros cargados</p>{!visible.length&&<p>No hay ventas que coincidan con estos filtros.</p>}<ul className="divide-y divide-border-color rounded-xl border border-border-color bg-surface">{visible.map(row=>
 <li key={row.id} data-historical-sale={row.id}>
  <button type="button" aria-haspopup="dialog" aria-label={`Ver cuotas de ${row.clientName}`} disabled={busy} onClick={()=>void act(()=>open(row.id))} className="grid w-full gap-2 rounded-lg p-3 text-left hover:bg-background-main focus-visible:outline-2 sm:grid-cols-3">
   <span className="min-w-0 break-words"><strong>{row.clientName}</strong><br/>{row.product}{row.locality&&' · '+row.locality}{row.vendorName&&<small className="block">Vendedor afiliado: {row.vendorName}</small>}{row.affiliateFollowUp&&<small className="block whitespace-pre-wrap break-words">Comentario de {historicalCommentAuthor(row.affiliateFollowUp.latest)} · {new Date(row.affiliateFollowUp.latest.createdAt).toLocaleString('es-AR')}: {row.affiliateFollowUp.latest.text}</small>}</span>
   <span>Saldo {money(row.summary.balanceCents,row.currency)}<br/><small>{!row.summary.balanceCents?'Pagada':row.collection.overdue?'Con cuotas vencidas':'Al día'} · {row.summary.paidInstallmentCount}/{row.installments.length} cuotas pagadas</small></span>
   <span>Venta del {date(row.saleDate)}{row.promisedOn&&<small className="block">Promesa de pago: {date(row.promisedOn)}</small>}
   {(order==='oldestUnpaid'||filter==='OVERDUE')&&<small className="block">{row.collection.lastPaymentDate?'Último pago: '+date(row.collection.lastPaymentDate):'Sin cobros registrados'}</small>}
   {receiptOrder&&<small className="block">{row.lastPayment?`Cuota ${row.lastPayment.installmentNumber} · ${money(row.lastPayment.amountCents,row.currency)} · Fecha de pago: ${date(row.lastPayment.paidOn)} · Registrado: ${new Date(row.lastPayment.recordedAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}`:'Sin pagos registrados'}{row.lastPayment?.receivedArsCents!==undefined&&' · Recibido en pesos: '+money(row.lastPayment.receivedArsCents)}</small>}</span>
  </button>
 </li>)}</ul>{cursor&&<><p className="text-sm">Hay más ventas disponibles para consultar y filtrar.</p><button className={button} disabled={busy} onClick={()=>void act(async()=>{const data=await request('?cursor='+cursor);setRows(old=>[...new Map([...(old??[]),...data.items].map(row=>[row.id,row])).values()]);setCursor(data.nextCursor);})}>Cargar más ventas</button></>}</>}
 </section></div>;
}
