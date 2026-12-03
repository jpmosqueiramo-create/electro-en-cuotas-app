'use client';
import {contractAmountCents} from '@/lib/contractCommercialPreparation';
import {activeProductTariff,type ProductTariffRevision} from "@/lib/productTariff";
import { useState } from 'react';
import { contractEconomics } from '@/lib/contractV2';
import { modalPrice } from '@/lib/loopContractDisclosure';
import { createCatalogReferenceDraft } from '@/lib/catalogReferenceEditor';
import type { LoopTariffConfiguration } from '@/lib/loopServiceTariffs';
import type { Producto } from './catalogStockTypes';

const ars=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'});
export function CatalogCashList({products,config,overrides}:{overrides:Record<string,ProductTariffRevision>;products:Producto[];config:LoopTariffConfiguration|null}){
 const [search,setSearch]=useState(''),[category,setCategory]=useState(''),[supplier,setSupplier]=useState(''),[status,setStatus]=useState('');
 const [open,setOpen]=useState(false);
 return <details className="rounded-2xl border p-4" onToggle={e=>setOpen(e.currentTarget.open)}><summary className="cursor-pointer font-bold">Lista administrativa de precios de contado y cuotas</summary>
 {open&&<><div className="my-3 flex flex-wrap gap-3">
 <label>Producto <input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
 <label>Proveedor <input type="search" value={supplier} onChange={e=>setSupplier(e.target.value)}/></label>
 <label>Categoría <select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todas</option>{['A','B','C','D'].map(v=><option key={v}>{v}</option>)}</select></label>
 <label>Estado del contado <select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Todos</option><option>Calculado</option><option>Pendiente</option></select></label></div>
 <ul className="divide-y">{products.map(product=>{
 const d=createCatalogReferenceDraft(product);
 if(!d.nombre.toLowerCase().includes(search.toLowerCase())||!d.proveedor.toLowerCase().includes(supplier.toLowerCase())||(category&&category!==d.categoriaLogistica))return null;
 const tariff=d.categoriaLogistica&&config?.tariffs?.[d.categoriaLogistica];
 let services='Pendientes de validación';
 let cash:number|undefined, label="Tarifa general, revisión "+config?.revision;
 try{const saved=activeProductTariff(overrides[product.id],d.categoriaLogistica);
 if(saved)label='Tarifa particular, revisión '+saved.revision;
 if(tariff){const applied=saved?.tariff??tariff;
 services=[applied.managementCents&&'Gestión de compra',applied.deliveryCents&&'Recepción, depósito y entrega',applied.assistanceCents&&'Asistencia logística técnica',saved?.extra.cents&&saved.extra.description].filter(Boolean).join(', ')||'Sin cargos de servicios identificados';
 cash=modalPrice(contractAmountCents(Number(d.costoProveedor)),saved?.tariff??tariff,'cash',saved?.extra.appliesTo==='BOTH'?saved.extra.cents:0).priceCents;}}catch{/* Sin precio utilizable */}
 if(status&&status!==(cash===undefined?'Pendiente':'Calculado'))return null;
 return <li key={product.id} className="py-2"><strong>{d.nombre}</strong> · {d.proveedor} · Categoría {d.categoriaLogistica??'pendiente'}
 <p>{cash===undefined?'Contado pendiente de cálculo':ars.format(cash/100)+' · '+label}</p>
 {Object.entries(d.planesActivos).filter(([,on])=>on).map(([n])=>{
 try{const t=contractEconomics({costoProveedorSnapshot:Number(d.costoProveedor),factoresSnapshot:d.factoresPlanes},Number(n));return <span className="mr-3 inline-block" key={n}>{n} × {ars.format(t.contractInstallmentAmount)} · Total {ars.format(t.contractTotal)} · CFTEA pendiente de aprobación · Información fiscal pendiente · Servicios del plan: {services} · Publicación pendiente de validación</span>;}
 catch{return <span key={n}>{n} cuotas · revisar factor</span>;}
 })}</li>;
 })}</ul></>}</details>;
}
