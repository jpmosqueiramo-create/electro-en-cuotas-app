'use client';
import {useCallback,useEffect,useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import { normalizedSearch } from '@/lib/collectionsOverview';
import type {readAffiliateCommissions} from '@/lib/affiliateCommissionPortal';
type View=Awaited<ReturnType<typeof readAffiliateCommissions>>;
const money=(n:number)=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(n/100);
const commissionTypes = {
  DEVENGAMIENTO_PAGO: 'Comisión devengada',
  REVERSA_COMISION: 'Reversa de comisión',
  OTHER: 'Liquidación / ajuste',
};
const movementType = (type: string) =>
  type === 'DEVENGAMIENTO_PAGO' || type === 'REVERSA_COMISION' ? type : 'OTHER';
const filterControl = 'block min-h-11 w-full rounded-xl border border-border-color bg-surface px-3';

export function AffiliateCommissionPanel(){const {user}=useAuth();return <CommissionSession key={user?.uid??'anonymous'}/>;}
function CommissionSession(){
 const {user}=useAuth(),[view,setView]=useState<View|null>(null),[error,setError]=useState('');
 const [query, setQuery] = useState('');
 const [type, setType] = useState('');
 const words = normalizedSearch(query).split(/\s+/).filter(Boolean);
 const movements = view?.movements.filter(movement => {
   const text = normalizedSearch(`${movement.client} ${movement.product}`);
   return words.every(word => text.includes(word)) && (!type || movementType(movement.type) === type);
 }) ?? [];
 const reload=useCallback(async()=>{if(!user)return;try{const r=await fetch('/api/afiliado/comisiones',{headers:{Authorization:`Bearer ${await user.getIdToken()}`},cache:'no-store'});if(!r.ok)throw Error('No se pudieron consultar tus comisiones.');setView(await r.json());setError('');}catch(e){setView(null);setError(e instanceof Error?e.message:'Error de consulta.');}},[user]);
 useEffect(()=>{void reload();const refresh=()=>{void reload();};window.addEventListener('focus',refresh);window.addEventListener('operation-financial-updated',refresh);const timer=window.setInterval(()=>{if(document.visibilityState==='visible')refresh();},30000);return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('operation-financial-updated',refresh);window.clearInterval(timer);};},[reload]);
 return <section data-testid="affiliate-commissions" className="min-w-0 space-y-4 rounded-3xl border border-border-color bg-surface p-4 text-text-primary shadow-sm sm:p-6"><div><p className="text-xs font-bold uppercase tracking-wider text-brand-secondary">Tu cuenta</p><h2 className="mt-1 text-2xl font-bold text-brand-primary">Mis comisiones</h2></div><p>Consultá tus comisiones sobre cobros acreditados. Administración registra las reservas y los pagos; acá ves su estado actualizado.</p><button className="min-h-11 rounded-xl border border-border-color bg-surface px-3 py-2 text-sm font-semibold text-brand-primary hover:bg-background-main" onClick={()=>void reload()}>Actualizar mis comisiones</button>{error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">{error}</p>}{!view&&!error&&<p role="status" className="text-text-secondary">Consultando tus comisiones…</p>}{view&&<><dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[['Pendiente disponible:',view.availableCents],['Total pagado:',view.paidCents],['Comisiones generadas:',view.accruedCents],['A recuperar de comisiones futuras:',view.recoveryCents]].map(([label,value],index)=><div key={String(label)} className={`min-w-0 rounded-2xl border p-4 ${index===0?'border-brand-primary bg-brand-primary text-white':'border-border-color bg-background-main'}`}><dt className={`text-sm ${index===0?'text-white/90':'text-text-secondary'}`}>{label}</dt><dd className="mt-2 break-words text-2xl font-bold tabular-nums">{money(Number(value))}</dd></div>)}</dl><div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"><strong>Efectivo de cuotas en tu poder: {money(view.cashHeldCents)}</strong><p className="text-sm">Saldo de cobros y entregas de efectivo registrados. Se lleva separado de tus comisiones.</p></div><details className="rounded-xl border border-border-color p-3"><summary className="min-h-11 cursor-pointer font-semibold text-brand-primary">Mis rendiciones de efectivo</summary>{view.remittances.map(r=><p className="my-2 break-words" key={r.id}>{money(r.amountCents)} · {new Date(r.at).toLocaleDateString('es-AR')} · {r.method==='EFECTIVO_EN_MANO'?'Entrega de efectivo':'Depósito'} · {r.reference}</p>)}{!view.remittances.length&&<p>Sin rendiciones registradas.</p>}</details><details className="rounded-xl border border-border-color p-3"><summary className="min-h-11 cursor-pointer font-semibold text-brand-primary">Pagos y comisiones acreditados</summary>{view.historyTruncated&&<p>Se muestran los últimos 50 movimientos; el saldo incluye el historial completo.</p>}<div className="my-3 grid gap-3 sm:grid-cols-2">
   <label className="text-sm font-semibold">Buscar cliente o producto
     <input type="search" className={filterControl} value={query} onChange={event => setQuery(event.target.value)} />
   </label>
   <label className="text-sm font-semibold">Tipo de movimiento
     <select className={filterControl} value={type} onChange={event => setType(event.target.value)}>
       <option value="">Todos los movimientos</option>
       {Object.entries(commissionTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
     </select>
   </label>
 </div>
 <p role="status" className="text-sm text-text-secondary">{movements.length} de {view.movements.length} movimientos</p>
 {!movements.length && <p>{view.movements.length ? 'No hay movimientos que coincidan con los filtros.' : 'Sin movimientos registrados.'}</p>}
 {movements.map(m=><article className="my-2 min-w-0 break-words rounded-xl bg-background-main p-3 text-sm" key={m.id}><p>{commissionTypes[movementType(m.type)]} · {money(m.amountCents)}</p><p>{m.client} · {m.product}</p><p>Cuota {m.installmentNumber??'—'} · Base acreditada {money(m.baseCents)} · {m.percentage}%</p><p>Liquidado: {money(m.settledCents)} · Pagado: {money(m.paidCommissionCents)}</p><p>{new Date(m.at).toLocaleDateString('es-AR')}</p></article>)}</details><details className="rounded-xl border border-border-color p-3"><summary className="min-h-11 cursor-pointer font-semibold text-brand-primary">Liquidaciones y pagos recibidos</summary>{view.settlements.map(l=><p className="my-2" key={l.id}>{l.state==='PAGADA'?'Pagado':l.state==='CONFIRMADA'?'Reservado para pagar':l.state==='ANULADA'?'Cancelado':'Por confirmar'} · {money(l.amountCents)} · {new Date(l.paymentDate??l.at).toLocaleDateString('es-AR')} · {l.methods.map(m=>`${m.method==='TRANSFERENCIA'?'Transferencia':m.method==='EFECTIVO_EN_MANO'?'Efectivo':'Compensación de efectivo'}${m.reference?` · ${m.reference}`:''}`).join(' / ')}</p>)}</details></>}</section>;
}
export { OperationContactPanel as AffiliateEngagementPanel } from './OperationContactPanel';
