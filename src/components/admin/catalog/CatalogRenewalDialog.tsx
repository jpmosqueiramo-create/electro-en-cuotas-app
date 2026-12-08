"use client";
import {useState} from "react";
import {useAuth} from "@/components/AuthProvider";
import {todayArgentina} from "@/lib/catalogOfferProjection";
import {CatalogDialog} from "./CatalogDialog";

type Item={id:string;name:string};
type Row=Item & {status:"ready"|"current"|"review"|"updated";reason:string;source?:string};

export function CatalogRenewalDialog({items,onClose}:{items:Item[]|null;onClose:()=>void}){
  const {user}=useAuth();
  const [until,setUntil]=useState("");
  const [rows,setRows]=useState<Row[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function run(apply:boolean){
    if(!user || busy)return;
    setBusy(true);setError("");
    try{
      const token=await user.getIdToken();
      const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
      const path="/api/admin/catalogo/renovar";
      let targets:Item[]=items??[];
      if(apply) targets=rows.filter(r=>r.status==="ready");
      else if(!items){
        const list=await fetch(path,{headers,cache:"no-store"});
        if(!list.ok)throw Error("No se pudo leer el catálogo publicado.");
        targets=await list.json();
      }
      const results=new Map(rows.map(row=>[row.id,row]));
      if(!apply)results.clear();
      for(let start=0;start<targets.length;start+=5){
        await Promise.all(targets.slice(start,start+5).map(async item=>{
          try{
            const r=await fetch(path,{method:"POST",headers,body:JSON.stringify({id:item.id,until,action:apply?"apply":"preview",source:results.get(item.id)?.source})});
            if(!r.ok)throw Error();
            results.set(item.id,await r.json());
          }catch{results.set(item.id,{...item,status:"review",reason:"No se pudo verificar el resultado. Volvé a revisar la vigencia."});}
        }));
      }
      setRows([...results.values()].sort((a,b)=>a.name.localeCompare(b.name,"es")));
      if(!targets.length)setError("No hay fichas publicadas en la selección.");
    }finally{setBusy(false);}
  }
  const count=(status:Row["status"])=>rows.filter(r=>r.status===status).length;
  return <CatalogDialog title="Renovar vigencia" onClose={onClose} closeDisabled={busy}>
    <form className="grid gap-3" onSubmit={e=>{e.preventDefault();void run(false);}}>
      <p>{items ? items.length+" referencias seleccionadas" : "Todas las referencias publicadas"}</p>
      <label>Vigente hasta inclusive (Argentina) <input required type="date" min={todayArgentina()} value={until} disabled={busy} onChange={e=>{setUntil(e.target.value);setRows([]);}}/></label>
      <button disabled={busy} className="min-h-11 rounded border">{busy?"Procesando…":"Revisar vigencias"}</button>
    </form>
    {error&&<p role="alert">{error}</p>}
    {!!rows.length&&<><p role="status" className="my-3 font-semibold">{count("ready")} para renovar · {count("current")} ya cumplen · {count("review")} requieren revisión · {count("updated")} renovadas</p>
      <ul>{rows.filter(r=>r.status==="review").map(r=><li key={r.id}>{r.name} ({r.id}) · {r.reason}</li>)}</ul>
      {!!count("ready")&&<button className="mt-3 min-h-11 rounded border px-4" disabled={busy} onClick={()=>void run(true)}>Confirmar renovación de {count("ready")}</button>}
    </>}
  </CatalogDialog>;
}
