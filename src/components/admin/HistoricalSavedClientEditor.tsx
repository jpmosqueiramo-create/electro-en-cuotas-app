'use client';
import {useState} from 'react';
import {HistoricalClientPicker} from './HistoricalClientPicker';
import type {ClientFields} from '@/lib/historicalClientLookup';
import type {HistoricalSale} from '@/lib/historicalSales';
const button='min-h-11 rounded-xl border border-border-color bg-surface px-4 py-2 text-sm font-semibold text-brand-primary disabled:opacity-40';
const fields=[['clientName','Nombre y apellido',200],['clientDocument','DNI o referencia',50],['phone','Teléfono',50],['locality','Localidad',120]] as const;
export function HistoricalSavedClientEditor({sale,disabled,onSave}:{sale:HistoricalSale;disabled:boolean;onSave:(data:ClientFields)=>Promise<void>}){
 const initial:ClientFields={clientName:sale.clientName,clientDocument:sale.clientDocument,phone:sale.phone,locality:sale.locality??''};
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState(initial);
 const changed=fields.some(([key])=>draft[key].trim()!==initial[key]);
 return <section data-testid="historical-saved-client" className="space-y-3 rounded-xl border border-border-color p-4"><h3 className="font-semibold">Datos del cliente</h3>
 {!editing?<><p className="break-words">{initial.clientName} · DNI: {initial.clientDocument||'Sin dato'} · Teléfono: {initial.phone||'Sin dato'} · Localidad: {initial.locality||'Sin dato'}</p><button type="button" className={button} disabled={disabled} onClick={()=>{setDraft(initial);setEditing(true);}}>Completar datos del cliente</button></>:<form className="space-y-3" onSubmit={event=>{
  event.preventDefault();if(disabled||!changed||!draft.clientName.trim())return;
  const changes=fields.filter(([key])=>draft[key].trim()!==initial[key]).map(([key,label])=>`${label}: ${initial[key]||'Sin dato'} → ${draft[key].trim()||'Sin dato'}`).join('\n');
  if(window.confirm(`¿Guardar estos datos del cliente en esta venta anterior?\n\n${changes}\n\nNo se modifican cuotas, pagos, producto ni vendedor afiliado. Los nuevos datos se mostrarán en el seguimiento de esta venta. La ficha de origen no cambia.`))void onSave(draft);
 }}><HistoricalClientPicker disabled={disabled} onSelect={setDraft}/><div className="grid gap-3 sm:grid-cols-2">{fields.map(([key,label,max])=><label key={key} className="min-w-0">{label}<input name={'savedClient_'+key} className="min-h-11 w-full rounded-xl border border-border-color bg-surface p-3" value={draft[key]} required={key==='clientName'} maxLength={max} disabled={disabled} onChange={event=>setDraft(old=>({...old,[key]:event.target.value}))}/></label>)}</div><p className="text-sm">Revisá los datos antes de guardar. Los campos que falten pueden completarse manualmente.</p><div className="flex flex-wrap gap-2"><button type="submit" className={button} disabled={disabled||!changed||!draft.clientName.trim()}>Guardar datos del cliente</button><button type="button" className={button} disabled={disabled} onClick={()=>setEditing(false)}>Cancelar edición del cliente</button></div></form>}
 </section>;
}
