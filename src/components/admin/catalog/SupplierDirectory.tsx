'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { supplierKey, type CatalogSupplier } from '@/lib/catalogSupplier';

const empty: CatalogSupplier = {name:'', taxId:'', address:'', revision:0};
const field = 'block w-full rounded-xl border p-2';
export function SupplierDirectory({names, onList}:{names:string[];onList:(list:CatalogSupplier[])=>void}) {
  const {user}=useAuth();
  const [list,setList]=useState<CatalogSupplier[]>([]), [draft,setDraft]=useState(empty);
  const [message,setMessage]=useState(''), [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    if(user) void (async()=>{
      const token=await user.getIdToken();
      const res=await fetch('/api/admin/catalogo/proveedores',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
      if(!res.ok) throw Error();
      const {suppliers}=await res.json();
      if(active){setList(suppliers);onList(suppliers);}
    })().catch(()=>{if(active)setMessage('No se pudo cargar el listado de proveedores.');});
    return ()=>{active=false;};
  },[user,onList]);
  return <details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">Proveedores</summary>
    <form className="mt-4 space-y-3" onSubmit={async e=>{
      e.preventDefault();if(!user||busy)return;setBusy(true);setMessage('');
      try {
        const res=await fetch('/api/admin/catalogo/proveedores',{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify(draft)});
        const result=await res.json();if(!res.ok)throw Error(result.error);
        const updated=[...list.filter(s=>supplierKey(s.name)!==supplierKey(result.supplier.name)),result.supplier].sort((a,b)=>a.name.localeCompare(b.name,'es'));
        setList(updated);onList(updated);setDraft(result.supplier);setMessage('Proveedor guardado.');
      }catch(error){setMessage(error instanceof Error?error.message:'No se pudo guardar.');}finally{setBusy(false);}
    }}><fieldset disabled={busy} className="space-y-3">
      <label>Ficha del proveedor<select className={field} value={draft.revision?draft.name:''} onChange={e=>{setDraft(list.find(s=>s.name===e.target.value)??empty);setMessage('');}}><option value="">Nuevo proveedor</option>{list.map(s=><option key={s.name}>{s.name}</option>)}</select></label>
      <label>Nombre del proveedor<input className={field} list="catalog-supplier-names" required readOnly={!!draft.revision} maxLength={200} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
      <datalist id="catalog-supplier-names">{Array.from(new Set([...names,...list.map(s=>s.name)])).map(name=><option key={name} value={name}/>)}</datalist>
      <label>CUIT<input className={field} required value={draft.taxId} onChange={e=>setDraft({...draft,taxId:e.target.value})}/></label>
      <label>Dirección<input className={field} required maxLength={300} value={draft.address} onChange={e=>setDraft({...draft,address:e.target.value})}/></label>
      <button type="submit" className="rounded-xl border px-4 py-2">Guardar proveedor</button>
    </fieldset><p role="status">{message}</p></form></details>;
}
