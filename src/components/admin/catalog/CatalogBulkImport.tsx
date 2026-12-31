'use client';
import { catalogCategoryLabel } from "@/lib/catalogProductType";
import {ars} from "@/lib/storePrices";
import { useRef, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { BULK_TEMPLATE, exportBulk, type BulkRow } from '@/lib/catalogBulk';
import { catalogSheetText, readCatalogExcel, type CatalogSheet } from '@/lib/catalogSpreadsheet';
import { loopCategories, loopCategoryLabels } from '@/lib/loopServiceTariffs';
interface Product { id:string; [key:string]:unknown }
interface Preview { rows:BulkRow[];digest:string;valid:boolean;publishedUpdates:number }
const button='min-h-11 rounded-xl border border-border-color bg-surface px-4 py-2 text-sm font-semibold text-brand-primary disabled:opacity-50';
const money=(value:number|null)=>value===null?'Sin costo anterior':new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(value);
function download(text:string,name:string){const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function CatalogBulkImport(props:{products:Product[];onSaved:(ids:string[])=>Promise<void>;disabled?:boolean;onBusyChange:(busy:boolean)=>void;editingOpen?:boolean}){const{user}=useAuth();return <BulkSession key={user?.uid??'anonymous'} {...props}/>;}
function BulkSession({products,onSaved,disabled,onBusyChange,editingOpen}:{products:Product[];onSaved:(ids:string[])=>Promise<void>;disabled?:boolean;onBusyChange:(busy:boolean)=>void;editingOpen?:boolean}){
 const {user}=useAuth(),[open,setOpen]=useState(false),[text,setText]=useState(''),[updatePublished,setPublished]=useState(false),[preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [fileName,setFileName]=useState(''),[sheets,setSheets]=useState<CatalogSheet[]>([]),[sheetName,setSheetName]=useState('');
 const flight=useRef(false),commandId=useRef('');
 const reset=()=>{setPreview(null);commandId.current='';setMessage('');setError('');};
 function chooseSheet(name:string, available=sheets){
  reset();setSheetName(name);setText('');
  const sheet=available.find(s=>s.sheet===name);if(!sheet)return;
  try{setText(catalogSheetText(sheet));}catch(e){setError(e instanceof Error?e.message:'No se pudo leer la hoja.');}
 }
 async function loadFile(file:File){
  if(flight.current)return;
  reset();setText('');setFileName(file.name);setSheets([]);setSheetName('');
  if(file.size>400000){setError('El archivo es demasiado grande. Separalo en cargas de hasta 100 productos.');return;}
  flight.current=true;setBusy(true);onBusyChange(true);
  try{
   if(/\.xlsx$/i.test(file.name)){
    const loaded=await readCatalogExcel(file);setSheets(loaded);
    if(loaded.length===1)chooseSheet(loaded[0].sheet,loaded);
   }else if(/\.(csv|tsv)$/i.test(file.name)){setText(await file.text());}
   else throw Error('Usá un archivo Excel .xlsx, CSV o TSV. Los archivos .xls deben guardarse como .xlsx.');
  }catch(e){setError(e instanceof Error?e.message:'No se pudo leer el archivo.');}
  finally{flight.current=false;setBusy(false);onBusyChange(false);}
 }
 async function request(action:'PREVIEW'|'APPLY'){
  if(!user||flight.current)return;flight.current=true;setBusy(true);onBusyChange(true);setError('');setMessage('');
  try{
   if(action==='APPLY'&&!preview?.valid)throw Error('Revisá las filas antes de guardar.');
   const r=await fetch('/api/admin/catalogo/carga-masiva',{method:'POST',cache:'no-store',headers:{Authorization:`Bearer ${await user.getIdToken()}`,'Content-Type':'application/json'},body:JSON.stringify({action,text,updatePublished,...(action==='APPLY'?{digest:preview!.digest,commandId:commandId.current}:{})})});
   const data=await r.json();if(!r.ok){if(r.status===409){setPreview(null);commandId.current='';}throw Error(data.error||'No se pudo completar la carga.');}
   if(action==='PREVIEW'){setPreview(data);commandId.current=crypto.randomUUID();}
   else{setPreview(null);setText('');setFileName('');setSheets([]);setSheetName('');commandId.current='';setMessage(`${data.count} productos guardados. ${data.publishedUpdates} publicaciones actualizadas. La carga quedó seleccionada para revisar su publicación en lote.`);await onSaved(preview!.rows.map(row=>row.id));}
  }catch(e){setError(e instanceof Error?e.message:'No se pudo completar la carga.');}finally{flight.current=false;setBusy(false);onBusyChange(false);}
 }
 return <section data-testid="catalog-bulk" className="min-w-0 space-y-4 rounded-2xl border border-border-color bg-surface p-4 text-text-primary sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold text-brand-primary">Carga masiva de precios</h2><p className="text-sm text-text-secondary">Importá Excel (.xlsx), CSV o pegá las celdas. Revisá todos los productos antes de guardar.</p></div><button className={button} disabled={busy||disabled} onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?'Cerrar carga masiva':'Abrir carga masiva'}</button></div>
  {editingOpen&&<p className="text-sm text-text-secondary">Cerrá el editor individual para usar la carga masiva.</p>}
  {open&&<div className="min-w-0 space-y-4"><fieldset disabled={busy||disabled} className="min-w-0 space-y-4 disabled:opacity-60">
   <p className="text-sm font-semibold">1. Cargá la planilla → 2. Revisá los productos → 3. Confirmá el guardado</p>
   <div className="flex flex-wrap gap-2"><a className={button} href="/plantilla-catalogo.xlsx" download="plantilla-catalogo.xlsx" onClick={e=>{if(busy||disabled)e.preventDefault();}}>Descargar plantilla Excel</a><button type="button" className={button} onClick={()=>download('\uFEFF'+BULK_TEMPLATE,'plantilla-catalogo.csv')}>Plantilla CSV</button><button type="button" className={button} disabled={!products.length} onClick={()=>download(exportBulk(products),'catalogo-para-actualizar.csv')}>Exportar catálogo para actualizar</button></div>
   <p className="text-sm">Una fila por producto, máximo 100 por carga. <strong>Conservá el ID de los productos existentes.</strong> Para nuevos productos, completá un SKU único. El costo se expresa en pesos; no se agregan impuestos ni recargos al valor ingresado.</p>
   <p className="break-words text-sm text-text-secondary">Columnas: id, sku, nombre, costo, proveedor, cuotas y factor por plazo (factor_8, factor_12, etc.). Cuotas: 8|12. También podés incluir categoria_logistica, marca, tipo_producto, descripción, código de barras e imagen_url. En productos existentes, las celdas opcionales vacías conservan sus datos.</p>
   <p className="text-sm text-text-secondary">Categoría de servicios (categoria_logistica): {loopCategories.map(category=>`${category}: ${loopCategoryLabels[category]}`).join(' · ')}. Si la celda está vacía, conserva la categoría del producto; en un alta queda sin asignar.</p>
   <p className="text-sm text-text-secondary">Para la web, completá un_pago, transferencia, sin_impuestos, cuota_visa (cada una de las tres) y cftea_visa (%). Si transferencia difiere, completá transferencia_sin_impuestos. Dejá todo el grupo vacío para conservar los precios. Usá importes sin separador de miles.</p>
   <label className="block min-w-0 text-sm font-semibold">Importar Excel o CSV<input className="mt-2 block min-h-11 w-full min-w-0 rounded-xl border border-border-color p-2 font-normal" type="file" accept=".xlsx,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/tab-separated-values" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void loadFile(file);}}/></label>
   {fileName&&<p role="status" className="break-words text-sm">Archivo: <strong>{fileName}</strong>{text.trim()?' · Listo para revisar.':''}</p>}
   {sheets.length>1&&<label className="block text-sm font-semibold">Hoja para importar<select className="mt-2 min-h-11 w-full rounded-xl border border-border-color bg-white p-2 text-stone-900" value={sheetName} onChange={e=>chooseSheet(e.target.value)}><option value="">Seleccioná una hoja</option>{sheets.map(s=><option key={s.sheet} value={s.sheet}>{s.sheet}</option>)}</select></label>}
   <label className="block text-sm font-semibold">Planilla para importar<textarea className="mt-2 min-h-44 w-full min-w-0 rounded-xl border border-border-color bg-white p-3 font-mono text-sm text-stone-900" value={text} onChange={e=>{setText(e.target.value);setFileName('');setSheets([]);setSheetName('');reset();}} placeholder="Pegá las columnas con sus encabezados, o seleccioná un archivo Excel .xlsx o CSV." spellCheck={false}/></label>
   <label className="flex min-h-11 items-start gap-3 text-sm"><input className="mt-1 size-5 shrink-0" type="checkbox" checked={updatePublished} onChange={e=>{setPublished(e.target.checked);reset();}}/><span><strong>Actualizar también las publicaciones existentes</strong><span className="block text-text-secondary">Actualiza los precios de la web después de confirmar. Las cuotas del vendedor afiliado se actualizan al guardar los factores. Los productos nuevos no se publican automáticamente.</span></span></label>
   <button className={`${button} bg-brand-primary! text-white!`} disabled={!text.trim()} onClick={()=>void request('PREVIEW')}>{busy?'Procesando…':'Revisar carga'}</button>
  </fieldset>
  {preview&&<div className="space-y-3"><p role="status" className="font-semibold">{preview.rows.length} productos · {preview.rows.filter(r=>r.errors.length).length} filas con errores · {preview.publishedUpdates} publicaciones a actualizar</p>
   {preview.rows.map(r=><article key={r.row} data-testid="catalog-bulk-row" className={`min-w-0 rounded-xl border p-3 ${r.errors.length?'border-red-300 bg-red-50':'border-border-color bg-background-main'}`}><div className="flex flex-wrap justify-between gap-2"><h3 className="min-w-0 break-words font-bold">Fila {r.row}: {r.name}</h3><span className="text-sm">{r.action==='CREATE'?'Nuevo producto':'Actualizar producto'}</span></div>{r.errors.length?<ul className="list-inside list-disc text-red-900">{r.errors.map(e=><li key={e}>{e}</li>)}</ul>:<><p className="break-words text-sm">Proveedor: {r.supplier}</p><p className="break-words text-sm">Marca: {r.marca||'Sin marca'} · Tipo: {catalogCategoryLabel(r.tipoProducto)||'Sin clasificar'}</p><p className="text-sm">Categoría de servicios: {r.categoriaLogistica?`${r.categoriaLogistica} · ${loopCategoryLabels[r.categoriaLogistica]}`:'Sin asignar'}</p><p className="text-sm">Costo: {money(r.previousCost)} → <strong>{money(r.cost)}</strong></p>{r.storePrices&&<p className="text-sm">Web · Un pago {ars(r.storePrices.single)} · Transferencia {ars(r.storePrices.transfer)} · Neto {ars(r.storePrices.net)} / {ars(r.storePrices.transferNet)} · Visa 3 × {ars(r.storePrices.visaPayment)} · CFTEA {r.storePrices.visaCfteaBps/100}%</p>}<div className="mt-2 flex flex-wrap gap-2">{r.plans.map(p=><span key={p.cuotas} className="rounded-lg bg-white p-2 text-sm">{p.cuotas} cuotas de <strong>{money(p.cuotaEstimada)}</strong> · Factor {p.factor}</span>)}</div></>}</article>)}
   <p className="text-sm text-text-secondary">Se guarda la carga completa. Si hay errores o un producto cambió desde esta revisión, no se guarda ninguna fila. Imágenes, stock y presupuestos anteriores se conservan.</p>
   <button className={`${button} bg-brand-primary! text-white!`} disabled={busy||!preview.valid||disabled} onClick={()=>void request('APPLY')}>{busy?'Guardando…':`Confirmar carga de ${preview.rows.length} productos`}</button>
  </div>}</div>}
  {message&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-emerald-900">{message}</p>}{error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">{error}</p>}
 </section>;
}
