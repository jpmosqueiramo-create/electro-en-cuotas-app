"use client";

import { readCatalogHighlights, type CatalogHighlights } from "@/lib/catalogHighlights";
import {CatalogRenewalDialog} from "./CatalogRenewalDialog";
import {SupplierDirectory} from './SupplierDirectory';
import type {CatalogSupplier} from '@/lib/catalogSupplier';
import {CatalogOffer} from '../../CatalogOffer';
import type {OfferDetails} from '@/lib/catalogOfferProjection';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Pencil, Eye, Package, ArrowUpRight } from "lucide-react";
import { addDoc, collection, deleteDoc, doc, getDoc, serverTimestamp } from "firebase/firestore";
import { useAuth } from "@/components/AuthProvider";
import { PageHeader } from "@/components/PageHeader";
import { db } from "@/lib/firebase";
import { referenceConfiguratorReducer } from "@/lib/referenceConfigurator";
import { ReferenceConfigurator, Field, Section } from "../references/ReferenceConfigurator";
import { buildCatalogReferencePrivatePatch, catalogPublicationLabel, createCatalogReferenceDraft, type CatalogPublicationPreview as BasePublicationPreview, type CatalogReferenceDraft } from "@/lib/catalogReferenceEditor";
import { formatCatalogPriceDate } from "@/lib/catalogPriceDate";
import { uploadCatalogReferenceImage } from "@/lib/catalogReferenceImages";
import { CatalogReferencePreview, money } from "./CatalogReferencePreview";
import { CatalogDialog, ConfirmDialog } from "./CatalogDialog";
import { LoopServiceTariffsEditor } from "./LoopServiceTariffsEditor";
import { catalogEligibility } from "@/lib/catalogPlanEligibility";
import { activeProductTariff, type ProductTariffRevision } from "@/lib/productTariff";
import { CatalogEconomicPanel } from "./CatalogEconomicPanel";
import type { LoopTariffConfiguration } from "@/lib/loopServiceTariffs";
import { CatalogCashList } from "./CatalogCashList";
import { CatalogPriceListExport } from "./CatalogPriceListExport";
import { CatalogBulkPublishPlans } from "./CatalogBulkPublishPlans";
import { CatalogBulkPlanEditor } from "./CatalogBulkPlanEditor";
import { CatalogBulkImport } from "./CatalogBulkImport";
import { KanjiPrivateApprovalForm } from "./KanjiPrivateApprovalForm";
import { catalogFilterOptions, catalogListRows, filterSortCatalog, type CatalogSort } from "@/lib/catalogAdminList";
import type { Producto } from "./catalogStockTypes";

// El editor conserva datos privados sin exigir campos financieros legacy.
type CatalogPublicationPreview = BasePublicationPreview & {canPublish?:boolean};
type CatalogReferenceOriginal = Readonly<Record<string, unknown>> & {
  id: string;
  codigoProducto?: string;
};

const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-color bg-surface px-3 text-sm font-semibold text-brand-primary hover:bg-background-main disabled:opacity-50";
const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-[#123230] disabled:opacity-50";
const input = "min-h-11 w-full min-w-0 rounded-xl border border-border-color bg-surface px-3 py-2 text-base text-text-primary focus:outline-2 focus:outline-brand-primary";
type ReferencePreview = CatalogPublicationPreview & {
  initialOffer?: OfferDetails;
  privateOnly?: boolean;
  schedule?: {active: OfferDetails; start: string; next?: OfferDetails; source: string};
  review?: {source: string; cashStatus: string; planStatus: Record<number, string>; consultation?: boolean; offer?: OfferDetails; privateApprovalAvailable?: boolean};
};

function publicationPreviewLabel(state?: CatalogPublicationPreview): string {
  if (!state?.hasPublicProjection) return "Previsualizar publicación";
  return state.hasUnpublishedChanges ? "Previsualizar cambios" : "Ver publicación";
}

function planMinimums(draft: CatalogReferenceDraft, config: LoopTariffConfiguration | null, saved?: ProductTariffRevision) {
  const minimums: Record<number,number> = {};
  const category = draft.categoriaLogistica;
  if (!category || !config?.tariffs || (saved?.mode === "PARTICULAR" && saved.category !== category)) return minimums;
  const override = activeProductTariff(saved,category);
  const tariff = override?.tariff ?? config.tariffs[category];
  for (const [term,enabled] of Object.entries(draft.planesActivos)) {
    if (!enabled) continue;
    const count = Number(term);
    const plan = catalogEligibility(Number(draft.costoProveedor),count,draft.factoresPlanes[count],tariff,override?.extra.cents);
    if (plan.minimum) minimums[count] = plan.minimum.payment;
  }
  return minimums;
}

export function CatalogReferenceWorkspace({ productos, fetching, loadError, onRefresh, onStock, onTransfer }: {
  productos: Producto[]; fetching: boolean; loadError: string; onRefresh: () => Promise<void>;
  onStock: (product: Producto) => void; onTransfer: () => void;
}) {
  const [tariffConfig,setTariffConfig]=useState<LoopTariffConfiguration|null>(null);
  const { user } = useAuth();
  const [supplierDirectory,setSupplierDirectory]=useState<CatalogSupplier[]>([]);
  const [overrides,setOverrides]=useState<Record<string,ProductTariffRevision>|null>(null);
  const [overrideError,setOverrideError]=useState('');
  useEffect(()=>{
    let live=true;
    if(user)void user.getIdToken().then(token=>fetch('/api/admin/catalogo/tarifas-producto',{headers:{Authorization:'Bearer '+token},cache:'no-store'})).then(async r=>{
      if(!r.ok)throw Error('No se pudieron cargar las tarifas particulares.');
      const rows:ProductTariffRevision[]=await r.json();
      if(live)setOverrides(Object.fromEntries(rows.map(row=>[row.productId,row])));
    }).catch(()=>{if(live)setOverrideError('Error al cargar tarifas particulares. Recargá el catálogo.');});
    return ()=>{live=false;};
  },[user]);
  function updatedTariff(row:ProductTariffRevision){setOverrides(previous=>({...previous,[row.productId]:row}));}

  const [editing, setEditing] = useState<{ id: string | null; original: CatalogReferenceOriginal | null } | null>(null);
  const [highlights, setHighlights] = useState<CatalogHighlights>({});
  const [draft, setDraft] = useState(createCatalogReferenceDraft);
  const [dirty, setDirty] = useState(false);
  const [editorBusy, setBusy] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const busy = editorBusy || (bulkBusy ? "bulk" : "");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [statuses, setStatuses] = useState<Record<string, CatalogPublicationPreview>>({});
  const [preview, setPreview] = useState<ReferencePreview | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "unpublish" | "delete"; product: Producto } | null>(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [search, setSearch] = useState("");
  const [brandFilter,setBrandFilter]=useState(''),[kindFilter,setKindFilter]=useState('');
  const [renewal,setRenewal]=useState<{id:string;name:string}[]|null|undefined>(undefined);
  const [publicationFilter,setPublicationFilter]=useState('');
  type BatchRow = {id:string;name:string;fingerprint:string|null;skip:string;needsTerms?:boolean;initialTerms?:Record<string,string>};
  const [publicationBatch,setPublicationBatch]=useState<{publish:boolean;rows:BatchRow[]}|null>(null);
  const [batchProgress,setBatchProgress]=useState(0);
  const publicationFlight=useRef(false);
  const [supplierFilter,setSupplierFilter]=useState('');
  const [sort,setSort]=useState<CatalogSort>('name'),[descending,setDescending]=useState(false);
  const listRows=useMemo(()=>catalogListRows(productos),[productos]);
  const brands=useMemo(()=>catalogFilterOptions(listRows,'brand'),[listRows]);
  const kinds=useMemo(()=>catalogFilterOptions(listRows,'kind'),[listRows]);
  const [publishPlanIds, setPublishPlanIds] = useState<string[] | null>(null);
  const [bulkPlansMode, setBulkPlansMode] = useState<"choose" | "all" | null>(null);
  const suppliers=useMemo(()=>catalogFilterOptions(listRows,'supplier'),[listRows]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletePreview, setDeletePreview] = useState<{rows:{id:string;name:string}[];digest:string}|null>(null);
  const deleteFlight = useRef(false);
  const closeDelete = useCallback(() => { if (!deleteFlight.current) setDeletePreview(null); }, []);
  async function deleteSelected(apply=false){
    if(!user||busy||editing||deleteFlight.current)return;
    const ids=apply?deletePreview?.rows.map(row=>row.id):selectedIds.filter(id=>productos.some(p=>p.id===id));
    if(!ids?.length)return;
    deleteFlight.current=true;setBusy("deleteBulk");setError("");setMessage("");
    try{
      const response=await fetch('/api/admin/catalogo/eliminar-masivo',{method:'POST',cache:'no-store',headers:{Authorization:`Bearer ${await user.getIdToken()}`,'Content-Type':'application/json'},body:JSON.stringify({action:apply?'APPLY':'PREVIEW',ids,...(apply?{digest:deletePreview!.digest}:{})})});
      const data=await response.json();if(!response.ok)throw Error(data.error||'No se pudo eliminar la selección.');
      if(!apply)setDeletePreview(data);
      else{setDeletePreview(null);setSelectedIds([]);setMessage(data.alreadyDeleted?'Los productos seleccionados ya no están en el catálogo.':`${data.count} productos eliminados del catálogo.`);await onRefresh();}
    }catch(failure){setDeletePreview(null);setError(failure instanceof Error?failure.message:'No se pudo eliminar la selección.');}
    finally{deleteFlight.current=false;setBusy("");}
  }


  const [initialTerms,setInitialTerms] = useState<Record<string,string> | null>(null);
  const [initialError,setInitialError] = useState("");
  const [scheduleError, setScheduleError] = useState("");
  const request = useCallback(async <T,>(id: string, action: string, body?: unknown): Promise<T> => {
    if (!user) throw new Error("Tu sesión no está disponible. Volvé a ingresar.");
    const response = await fetch(`/api/admin/catalogo/referencias/${encodeURIComponent(id)}/${action}`, {
      method: action === "preview" && body === undefined ? "GET" : "POST", cache: "no-store",
      headers: { Authorization: `Bearer ${await user.getIdToken()}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json();
    if (!response.ok && !(action === "preview" && response.status === 400 && data.validation)) {
      if (data.error === "INITIAL_OFFER_UNAVAILABLE") throw new Error("Esta referencia ya tiene una publicación, revisión o tarifa particular. Revisá sus condiciones específicas.");
      if (data.error === "INVALID_INITIAL_TERMS") throw new Error("Revisá la vigencia, la cobertura y la disponibilidad.");
      if (data.error === "INITIAL_REFERENCE_INCOMPLETE") throw new Error("Revisá la categoría, su tarifa, el costo y los factores de los planes activos.");
      if (typeof data.error === "string" && data.error.startsWith("El plan de ")) throw new Error(data.error);
      if (data.error === "OFFER_RENEWAL_CHANGED") throw new Error("La oferta cambió. Cerrá y volvé a abrir la vista previa.");
      if (data.error === "INVALID_OFFER_RENEWAL") throw new Error("Ingresá una fecha de finalización igual o posterior al inicio.");
      if (data.error === "OFFER_RENEWAL_TERMS_INVALID") throw new Error("El calendario y los importes no son compatibles con esta vigencia.");
      if ((action === "aprobacion-privada" || action === "guardar") && response.status === 400 && typeof data.error === "string") throw new Error(data.error);
      if (data.error === "OFFER_PUBLICATION_REVIEW_REQUIRED" || data.error === "FINANCED_PUBLICATION_DISCLOSURES_INCOMPLETE") throw new Error("La oferta requiere revisión antes de publicarse.");
      if (data.error === "REFERENCE_CHANGED_SINCE_PREVIEW") throw new Error("La referencia cambió desde la vista previa. Revisá nuevamente antes de publicar.");
      throw new Error(response.status === 401 || response.status === 403 ? "No tenés autorización para esta acción." : "No pudimos completar la acción. Reintentá la consulta.");
    }
    return data as T;
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let current = true;
    void Promise.all(productos.map(async product => {
      try { return [product.id, await request<CatalogPublicationPreview>(product.id, "preview")] as const; }
      catch { return [product.id, undefined] as const; }
    })).then(entries => { if (current) setStatuses(Object.fromEntries(entries.filter((entry): entry is readonly [string, CatalogPublicationPreview] => entry[1] !== undefined))); });
    return () => { current = false; };
  }, [productos, request, user]);

  function change(patch: Partial<CatalogReferenceDraft>) { setDraft(value => referenceConfiguratorReducer(value, { type: "patch", patch })); setDirty(true); }
  function edit(product?: Producto) {
    if (dirty && !window.confirm("Hay cambios sin guardar. ¿Querés descartarlos?")) return;
    setEditing({ id: product?.id ?? null, original: product ?? null });
    setHighlights(readCatalogHighlights(product ?? {}));
    setDraft(createCatalogReferenceDraft(product)); setDirty(false); setFiles([]); setExternalUrl(""); setError(""); setMessage("");
  }
  function closeEditor() {
    if (busy) return;
    if (dirty && !window.confirm("Hay cambios sin guardar. ¿Querés descartarlos?")) return;
    setEditing(null); setDirty(false); setFiles([]);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!editing || busy) return;
    setError(""); setMessage(""); setBusy("save");
    try {
      const urls = [...draft.imagenUrls];
      if (externalUrl.trim() && !urls.includes(externalUrl.trim())) urls.push(externalUrl.trim());
      if (urls.length + files.length > 4) throw new Error("Usá hasta 4 imágenes por referencia.");
      // Validar antes de iniciar uploads o escrituras.
      buildCatalogReferencePrivatePatch({ ...draft, imagenUrls: urls }, editing.original ?? {});
      const uploaded: string[] = [];
      for (const file of files) uploaded.push(await uploadCatalogReferenceImage(file));
      const nextDraft = { ...draft, imagenUrls: [...urls, ...uploaded] };
      const patch = buildCatalogReferencePrivatePatch(nextDraft, editing.original ?? {});
      let id = editing.id;
      let published = false;
      let offerPending = false;
      let minimum: {count:number; payment:number}[] = [];
      if (id) {
        const result = await request<{published:boolean;offerPending:boolean;minimum?:{count:number;payment:number}[]}>(id,"guardar",{draft:nextDraft,highlights});
        ({published,offerPending} = result);
        minimum = result.minimum ?? [];
      } else {
        const created = await addDoc(collection(db, "productos"), {
          ...patch, ...readCatalogHighlights(highlights), activo: false, publicado: false, fechaCreacion: new Date(), fechaActualizacionPrecio: serverTimestamp(),
        });
        id = created.id;
        // Conservar identidad confirmada aunque falle la lectura posterior al alta.
        setEditing({ id, original: { ...patch, id } });
      }
      const saved = await getDoc(doc(db, "productos", id));
      const original: CatalogReferenceOriginal = { ...saved.data(), id };
      setEditing({ id, original }); setDraft(createCatalogReferenceDraft(original)); setDirty(false); setFiles([]); setExternalUrl("");
      const minimumLabel = minimum.map(({count,payment}) => `${count} cuotas de ${money(payment)}`).join(", ");
      setMessage(offerPending
        ? `Cambios guardados en la ficha interna. La actualización de la oferta pública queda pendiente.${minimumLabel ? ` Mínimo para cubrir el producto y los servicios: ${minimumLabel}.` : ""}`
        : published ? "Cambios guardados en el catálogo público." : "Ficha privada guardada.");
      await onRefresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "No pudimos guardar la referencia."); }
    finally { setBusy(""); }
  }
  async function openPreview(id: string) {
    setInitialTerms(null); setInitialError("");
    setScheduleError("");
    if (dirty && editing?.id === id) { setError("Guardá los cambios privados antes de previsualizar su publicación."); return; }
    setError(""); setMessage(""); setBusy("preview");
    try {
      const value = await request<ReferencePreview>(id, "preview");
      setStatuses(previous => ({ ...previous, [id]: value })); setPreview(value);
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(""); }
  }
  const closePreview = useCallback(() => { if (!busy) setPreview(null); }, [busy]);
  async function savePrivateApproval(evidence: Record<string, FormDataEntryValue>) {
    if (!preview?.privateOnly || !preview.review?.privateApprovalAvailable || busy) return;
    const id = preview.referenciaId;
    setBusy("private-approval");
    try {
      await request(id, "aprobacion-privada", {...evidence, source: preview.review.source});
      const fresh = await request<ReferencePreview>(id, "preview");
      setStatuses(previous => ({...previous, [id]: fresh}));
      setPreview(fresh);
    } finally {
      setBusy("");
    }
  }
  async function scheduleNextOffer(until: FormDataEntryValue | null) {
    if (!preview?.schedule || busy || typeof until !== "string") return;
    const {referenciaId, schedule} = preview;
    setBusy("schedule"); setScheduleError("");
    try {
      await request(referenciaId, "programar-vigencia", {source:schedule.source,until});
      const value = await request<ReferencePreview>(referenciaId, "preview");
      setPreview(value);
      setStatuses(previous => ({...previous,[referenciaId]:value}));
    } catch (failure) {
      setScheduleError(failure instanceof Error ? failure.message : "No se pudo programar la vigencia.");
    } finally { setBusy(""); }
  }
  async function publish() {
    if (!preview?.fingerprint || !preview.dto || busy) return;
    const id = preview.referenciaId;
    setBusy("publish"); setError("");
    try {
      await request(id, "publicar", { expectedFingerprint: preview.fingerprint, ...(preview.initialOffer && initialTerms ? {initialTerms} : {}) });
      const value = await request<CatalogPublicationPreview>(id, "preview");
      setStatuses(previous => ({ ...previous, [id]: value })); setPreview(null); setMessage("Referencia publicada.");
    } catch (failure) {
      setError((failure as Error).message);
      // Una preview obsoleta nunca queda lista para reintentar automáticamente.
      setPreview(null);
    } finally { setBusy(""); }
  }
  const closeConfirm = useCallback(() => { if (!busy) setConfirm(null); }, [busy]);
  async function confirmAction() {
    if (!confirm || busy) return;
    setBusy(confirm.kind); setError("");
    try {
      const id = confirm.product.id;
      if (confirm.kind === "unpublish") {
        await request(id, "despublicar"); setMessage("Referencia despublicada. La ficha privada se conserva.");
      } else {
        const fresh = await request<CatalogPublicationPreview>(id, "preview");
        if (fresh.hasPublicProjection) throw new Error("La referencia está publicada. Despublicá primero antes de eliminar la ficha privada.");
        await deleteDoc(doc(db, "productos", id));
        if (editing?.id === id) { setEditing(null); setDirty(false); }
        setMessage("Ficha privada eliminada.");
      }
      setConfirm(null); await onRefresh();
    } catch (failure) { setError((failure as Error).message); setConfirm(null); }
    finally { setBusy(""); }
  }
  function addUrl() {
    if (!externalUrl.trim()) return;
    if (draft.imagenUrls.includes(externalUrl.trim())) { setExternalUrl(""); return; }
    if (draft.imagenUrls.length + files.length >= 4) { setError("Usá hasta 4 imágenes por referencia."); return; }
    change({ imagenUrls: [...draft.imagenUrls, externalUrl.trim()] }); setExternalUrl("");
  }
  const selected = selectedIds.filter(id=>productos.some(p=>p.id===id));
  const selectionDisabled = !!busy || !!editing || fetching || !!loadError;
  const canDelete = (p:Producto) => !!statuses[p.id] && !statuses[p.id].hasPublicProjection && p.publicado!==true && p.activo!==true && (!p.stock || (Array.isArray(p.stock)&&p.stock.length===0));
  const visibleRows = filterSortCatalog(listRows,{search,brand:brandFilter,kind:kindFilter,supplier:supplierFilter,sort,descending}).filter(row=>!publicationFilter || statuses[row.product.id]?.hasPublicProjection===(publicationFilter==='published'));
  const visible = visibleRows.map(row=>row.product);
  const visibleIds=visible.map(product=>product.id);
  const selectedProducts=productos.filter(product=>selectedIds.includes(product.id));
  const deleteEnabled=selectedProducts.length>0 && selectedProducts.length<=100 && selectedProducts.every(canDelete);
  async function reviewSelection(publish:boolean){
    if (publicationFlight.current) return;
    publicationFlight.current=true; setBusy("reviewBatch");
    try {
    const rows:BatchRow[]=[];
    for(const {id,nombre:name} of selectedProducts){
      let state:CatalogPublicationPreview | undefined;
      try {state=await request<CatalogPublicationPreview>(id,"preview");}
      catch {rows.push({id,name,fingerprint:null,skip:"No se pudo verificar la referencia."}); continue;}
      let skip='';
      if(!state)skip='Estado pendiente de verificar';
      else if(!publish && !state.hasPublicProjection)skip='Ya está sin publicar';
      else if(publish && state.hasPublicProjection && !state.hasUnpublishedChanges)skip='Ya está publicada sin cambios';
      else if(publish && (!state.canPublish || !state.dto || !state.fingerprint))skip=state.validation.errors.join(' · ') || 'Requiere revisión antes de publicar';
      rows.push({id,name,fingerprint:state?.fingerprint??null,skip,needsTerms:publish && !!state?.dto && !state.hasPublicProjection && !state.canPublish});
    }
    setBatchProgress(0);setPublicationBatch({publish,rows});
    } finally {publicationFlight.current=false;setBusy("");}
  }
  async function prepareBatchTerms(terms:Record<string,string>) {
    if (!publicationBatch || publicationFlight.current) return;
    publicationFlight.current=true; setBusy("prepareBatch");
    try {
      const rows:BatchRow[]=[];
      for (const row of publicationBatch.rows) {
        if (!row.needsTerms) { rows.push(row); continue; }
        try {
          const value=await request<ReferencePreview>(row.id,"preview",terms);
          rows.push({...row,needsTerms:false,skip:"",fingerprint:value.fingerprint,initialTerms:terms});
        } catch (failure) {
          rows.push({...row,needsTerms:false,skip:failure instanceof Error ? failure.message : "Revisá la referencia."});
        }
      }
      setPublicationBatch({publish:true,rows});
    } finally {publicationFlight.current=false;setBusy("");}
  }
  async function applyPublicationBatch(){
    if(!publicationBatch || publicationFlight.current)return;
    const {publish,rows}=publicationBatch;
    const targets=rows.filter(row=>!row.skip);
    publicationFlight.current=true;setBusy('publicationBatch');setError('');setMessage('');
    const successes=new Set<string>(),failures:string[]=[];
    try{
      for(const row of targets){
        try{
          if(publish)await request(row.id,'publicar',{expectedFingerprint:row.fingerprint,...(row.initialTerms ? {initialTerms:row.initialTerms} : {})});
          else await request(row.id,'despublicar');
          successes.add(row.id);
        }catch(err){failures.push(row.name+' — '+(err instanceof Error?err.message:'Revisá el estado antes de reintentar.'));}
        setBatchProgress(successes.size+failures.length);
      }
      setSelectedIds(previous=>previous.filter(id=>!successes.has(id)));
      setMessage(`${successes.size} referencias ${publish?'publicadas':'despublicadas'}. Omitidas: ${rows.length-targets.length}.`);
      if(failures.length)setError(failures.join(' · '));
      setStatuses(previous=>Object.fromEntries(Object.entries(previous).filter(([id])=>!targets.some(row=>row.id===id))));
      await onRefresh();
    }catch{setError(previous=>[previous,'Actualizá el catálogo para verificar los estados.'].filter(Boolean).join(' '));}
    finally{publicationFlight.current=false;setPublicationBatch(null);setBusy('');}
  }
  const feedback = <>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-[#B42318]">{error}</div>}
    {message && <p role="status" className="rounded-xl border border-border-color bg-surface p-4 text-sm text-brand-primary">{message}</p>}
    {busy === "preview" && <p role="status" className="text-sm text-text-secondary">Preparando vista previa…</p>}
  </>;
  return <div className="mx-auto max-w-[1500px] space-y-6 px-4 py-6 sm:px-7 sm:py-8">
    <PageHeader title="Catálogo de referencias" subtitle="Gestioná las referencias de bienes utilizadas para preparar propuestas de gestión de compra." actions={<div className="flex flex-wrap items-start gap-2"><CatalogPriceListExport products={productos} disabled={!!busy || !!editing || fetching || !!loadError} onBusyChange={setBulkBusy} /><button type="button" disabled={!!busy} className={primary} onClick={() => edit()}><Plus size={18} aria-hidden="true" />Nueva referencia</button></div>} />
    <p className="text-sm text-text-secondary">Referencias para gestión de compra mediante mandato. La disponibilidad se confirma durante la cotización.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={primary} disabled={selectionDisabled || !visible.length}
        onClick={() => setBulkPlansMode("all")}>Editar planes de todos los productos visibles ({visible.length})</button>
      <button type="button" className={secondary} disabled={selectionDisabled || !visible.length}
        onClick={() => setBulkPlansMode("choose")}>Editar planes y factores en lote</button>
      <button type="button" className={secondary} disabled={selectionDisabled || !visible.length}
        onClick={() => setPublishPlanIds(visible.map(product => product.id))}>Publicar retiro de planes en lote</button>
    </div>
    <SupplierDirectory names={suppliers} onList={setSupplierDirectory}/>
    <LoopServiceTariffsEditor onRead={setTariffConfig} />
    {overrideError&&<p role="alert">{overrideError}</p>}
    <CatalogCashList products={productos} config={overrides?tariffConfig:null} overrides={overrides??{}}/>
    <CatalogBulkImport products={productos} onSaved={async ids=>{await onRefresh();setSelectedIds(ids);}} onBusyChange={setBulkBusy} editingOpen={!!editing} disabled={!!busy || !!editing || fetching || !!loadError} />
    {!editing && feedback}
    <div className="min-w-0">
      <section className="min-w-0 space-y-4" aria-label="Listado de referencias">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-heading text-lg font-bold text-brand-primary">Referencias <span className="text-sm font-normal text-text-secondary">({visible.length} visibles)</span></h2><button type="button" className={secondary} onClick={onTransfer}><Package size={16} aria-hidden="true" />Traslado interno</button></div>
        <div data-testid="catalog-filters" className="grid min-w-0 gap-3 rounded-2xl border border-border-color bg-surface p-3 sm:grid-cols-2 xl:grid-cols-3">
          <Field label="Buscar referencia"><input type="search" className={input} value={search} onChange={e => setSearch(e.target.value)} placeholder="Nombre, marca, tipo o SKU" /></Field>
          <Field label="Tipo de producto"><select className={input} value={kindFilter} onChange={e=>setKindFilter(e.target.value)}><option value="">Todos los tipos</option><option value="missing">Sin clasificar</option>{kinds.map(value=><option key={value} value={JSON.stringify(value)}>{value}</option>)}</select></Field>
          <Field label="Marca"><select className={input} value={brandFilter} onChange={e=>setBrandFilter(e.target.value)}><option value="">Todas las marcas</option><option value="missing">Sin marca</option>{brands.map(value=><option key={value} value={JSON.stringify(value)}>{value}</option>)}</select></Field>
          <Field label="Proveedor"><select className={input} value={supplierFilter} onChange={e=>setSupplierFilter(e.target.value)}><option value="">Todos los proveedores</option><option value="missing">Sin proveedor</option>{suppliers.map(value=><option key={value} value={JSON.stringify(value)}>{value}</option>)}</select></Field>
          <Field label="Estado de publicación"><select name="publicationFilter" className={input} value={publicationFilter} onChange={e=>setPublicationFilter(e.target.value)}><option value="">Todos los productos</option><option value="published">Publicados</option><option value="unpublished">No publicados</option></select></Field>
          <Field label="Ordenar por"><select className={input} value={sort} onChange={e=>setSort(e.target.value as CatalogSort)}><option value="name">Nombre</option><option value="brand">Marca</option><option value="kind">Tipo de producto</option><option value="cost">Costo del producto</option><option value="installment12">Valor de la cuota en 12 pagos</option></select></Field>
          <div className="flex flex-wrap items-end gap-2"><button type="button" className={secondary} aria-label="Invertir orden del catálogo" onClick={()=>setDescending(value=>!value)}>{sort==='cost'||sort==='installment12'?(descending?'Mayor a menor ↓':'Menor a mayor ↑'):(descending?'Z → A':'A → Z')}</button><button type="button" className={secondary} onClick={()=>{setSearch('');setBrandFilter('');setKindFilter('');setSupplierFilter('');setPublicationFilter('');setSort('name');setDescending(false);}}>Restablecer filtros</button></div>
          <p className="self-end text-xs text-text-secondary">Cuotas estimadas con el costo y los factores guardados. Los productos sin plan de 12 cuotas habilitado se muestran al final de ese orden.</p>
        </div>
        <div data-testid="catalog-selection" className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-border-color bg-surface p-3">
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-5 shrink-0" disabled={selectionDisabled||!visibleIds.length} checked={!!visibleIds.length&&visibleIds.every(id=>selected.includes(id))} onChange={e=>setSelectedIds(e.target.checked?[...new Set([...selected,...visibleIds])]:selected.filter(id=>!visibleIds.includes(id)))}/>Seleccionar todos los visibles</label>
          <span role="status" className="text-sm">{selected.length} seleccionados</span>
          <button type="button" className={secondary} disabled={selectionDisabled||!selected.length} onClick={()=>setSelectedIds([])}>Limpiar selección</button>
          <button type="button" className={secondary} disabled={selectionDisabled} onClick={()=>setRenewal(null)}>Renovar todas las publicadas</button>
          <button type="button" className={secondary} disabled={selectionDisabled||!selected.length} onClick={()=>setRenewal(selectedProducts.map(p=>({id:p.id,name:p.nombre})))}>Renovar vigencia de la selección</button>
          <button type="button" className={primary} disabled={selectionDisabled||!selected.length} onClick={()=>reviewSelection(true)}>Publicar seleccionados</button>
          <button type="button" className={secondary} disabled={selectionDisabled||!selected.length} onClick={()=>reviewSelection(false)}>Despublicar seleccionados</button>
          <button type="button" className="min-h-11 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-40" disabled={selectionDisabled||!deleteEnabled} onClick={()=>void deleteSelected()}>Eliminar seleccionados</button>
          <p className="w-full text-xs text-text-secondary">La selección se conserva al filtrar. Para eliminar, elegí hasta 100 fichas sin publicar y sin unidades registradas.</p>
        </div>
        {loadError && <div role="alert" className="rounded-xl border border-border-color bg-surface p-4 text-sm"><p>{loadError}</p><button type="button" className={`${secondary} mt-3`} onClick={() => void onRefresh()}>Reintentar carga</button></div>}
        {fetching && <p role="status" className="p-4 text-sm text-text-secondary">Cargando referencias…</p>}
        {!fetching && !loadError && !visible.length && <div className="rounded-2xl border border-border-color bg-surface p-6"><p className="font-heading font-semibold text-brand-primary">{search || brandFilter || kindFilter || supplierFilter || publicationFilter ? "No hay coincidencias" : "Tu catálogo de referencias empieza acá"}</p><p className="mt-2 text-sm text-text-secondary">{search || brandFilter || kindFilter || supplierFilter || publicationFilter ? "Probá con otro nombre o restablecé los filtros." : "Creá una ficha privada, configurá sus planes y publicala cuando esté lista."}</p></div>}
        <div role="list" aria-label="Productos del catálogo" className="space-y-2">{visibleRows.map(row => {
          const product=row.product,state=statuses[product.id],saved=createCatalogReferenceDraft(product);
          const plans=Object.entries(saved.planesActivos).filter(([,active])=>active).map(([n])=>n);
          const minimums = planMinimums(saved,overrides ? tariffConfig : null,overrides?.[product.id]);
          const priceDate = formatCatalogPriceDate(product.fechaActualizacionPrecio);
          return <article role="listitem" key={product.id} data-reference-row={product.id} className="grid min-w-0 grid-cols-[24px_minmax(0,1fr)] items-start gap-3 rounded-xl border border-border-color bg-surface p-3 sm:p-4 lg:grid-cols-[24px_minmax(180px,1.5fr)_minmax(100px,.6fr)_minmax(100px,.6fr)_minmax(220px,1fr)]">
            <input type="checkbox" className="mt-2 size-5 shrink-0 accent-brand-primary" aria-label={`Seleccionar ${product.nombre}`} disabled={selectionDisabled} checked={selected.includes(product.id)} onChange={e=>setSelectedIds(previous=>e.target.checked?[...new Set([...previous,product.id])]:previous.filter(id=>id!==product.id))}/>
            <div className="flex min-w-0 items-start gap-3"><div className="size-14 shrink-0 rounded-lg bg-background-main p-1">{/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" onError={event=>{if(!event.currentTarget.src.endsWith('/logo-cuenta-hogar-oficial.png'))event.currentTarget.src='/logo-cuenta-hogar-oficial.png';}} src={saved.imagenUrls[0]||'/logo-cuenta-hogar-oficial.png'} alt="" className="h-full w-full object-contain" /></div>
              <div className="min-w-0"><h3 className="break-words text-sm font-bold text-brand-primary">{product.nombre}</h3><p data-product-classification className="mt-1 break-words text-xs text-text-secondary">{row.brand||'Sin marca'} · {row.kind||'Sin clasificar'}</p><p data-publication-status className="mt-1 text-xs font-semibold text-text-secondary">{catalogPublicationLabel(state)}</p><p className="mt-1 text-xs text-text-secondary">Categoría de servicios: {saved.categoriaLogistica||'Sin asignar'} · Planes: {plans.join(', ')||'Ninguno habilitado'}</p>{Object.entries(minimums).map(([count,payment]) => <p key={count} data-minimum-term={count} className="mt-2 text-sm font-semibold text-amber-900">{count} cuotas · Mínimo por cuota {money(payment)}. Ajustá el factor de este plazo en Editar.</p>)}</div>
            </div>
            <div className="col-start-2 grid min-w-0 grid-cols-2 gap-3 lg:contents"><dl className="min-w-0 text-sm"><dt className="text-xs text-text-secondary">Costo producto · Admin</dt><dd data-catalog-cost className="mt-1 break-words font-semibold tabular-nums">{row.cost===null?'Sin configurar':money(row.cost)}</dd><dd className="mt-1 text-xs text-text-secondary">Última actualización de precio: {priceDate ?? "Sin fecha registrada"}</dd><dt className="mt-2 text-xs text-text-secondary">Proveedor</dt><dd className="break-words text-xs">{saved.proveedor||'Sin registrar'}</dd></dl>
            <div className="min-w-0 text-sm"><p className="text-xs text-text-secondary">Cuota estimada × 12</p><p data-catalog-installment12 className="mt-1 break-words font-bold tabular-nums text-brand-primary">{row.installment12===null?'No disponible':money(row.installment12)}</p>{row.installment12===null&&<p className="mt-1 text-xs text-text-secondary">{saved.planesActivos[12]?'Revisá costo y factor':'Plan no habilitado'}</p>}</div></div>
            <div className="col-start-2 min-w-0 lg:col-start-auto"><div className="flex flex-wrap gap-2"><button type="button" className={secondary} disabled={!!busy} onClick={()=>edit(product)}><Pencil size={15} aria-hidden="true"/>Editar</button><button type="button" className={secondary} disabled={!!busy} onClick={()=>void openPreview(product.id)}><Eye size={15} aria-hidden="true"/>{publicationPreviewLabel(state)}</button>
              {state?.hasPublicProjection&&<button type="button" className={secondary} disabled={!!busy} onClick={()=>setRenewal([{id:product.id,name:product.nombre}])}>Renovar vigencia</button>}
              {state?.hasPublicProjection&&<button type="button" className={secondary} disabled={!!busy} onClick={()=>setConfirm({kind:'unpublish',product})}>Despublicar</button>}
              <button type="button" className={secondary} onClick={()=>onStock(product)}>Stock / unidades</button><button type="button" className="min-h-11 px-2 text-sm text-[#B42318] disabled:opacity-40" disabled={!!busy||!state||state.hasPublicProjection} onClick={()=>setConfirm({kind:'delete',product})}>Eliminar</button>
            </div>{state?.hasPublicProjection&&<p className="mt-2 text-xs text-text-secondary">Despublicá antes de eliminar.</p>}</div>
          </article>;
        })}</div>
      </section>
    </div>
    {renewal!==undefined && <CatalogRenewalDialog items={renewal} onClose={()=>{setRenewal(undefined);void onRefresh();}}/>}
    {publicationBatch && <CatalogDialog title={publicationBatch.publish?'Publicar productos seleccionados':'Despublicar productos seleccionados'} closeDisabled={!!busy} onClose={()=>setPublicationBatch(null)}>
      {publicationBatch.rows.some(row=>row.needsTerms) && <form className="grid gap-3" onSubmit={event=>{
        event.preventDefault();
        const data=new FormData(event.currentTarget);
        void prepareBatchTerms(Object.fromEntries(["until","territory","availability"].map(key=>[key,String(data.get(key) ?? "")])));
      }}>
        <h3 className="font-semibold">Condiciones para todas las ofertas nuevas del lote</h3>
        <label>Vigente desde hoy hasta<input className={input} name="until" type="date" required/></label>
        <label>Zona de cobertura<input className={input} name="territory" maxLength={300} required/></label>
        <label>Disponibilidad<input className={input} name="availability" maxLength={300} required/></label>
        <button className={secondary} disabled={!!busy}>Calcular ofertas del lote</button>
      </form>}
      <ul className="divide-y divide-border-color">{publicationBatch.rows.map(row=><li key={row.id} className="py-2"><strong>{row.name}</strong> · {row.skip || (publicationBatch.publish?'Se publicará':'Se retirará del catálogo público')}</li>)}</ul>
      <button type="button" className={primary} disabled={!!busy||publicationBatch.rows.some(row=>row.needsTerms)||publicationBatch.rows.every(row=>!!row.skip)} onClick={()=>void applyPublicationBatch()}>{busy ? `Procesando · ${batchProgress} de ${publicationBatch.rows.filter(row=>!row.skip).length}` : publicationBatch.publish?'Confirmar publicación':'Confirmar despublicación'}</button>
    </CatalogDialog>}
    {publishPlanIds && <CatalogBulkPublishPlans ids={publishPlanIds} onClose={() => setPublishPlanIds(null)} onPublished={onRefresh} />}
    {bulkPlansMode && <CatalogBulkPlanEditor products={visible} selectAll={bulkPlansMode === "all"} onRefresh={onRefresh} onClose={() => setBulkPlansMode(null)} />}
    {editing && <CatalogDialog
      title={editing.id ? "Editar referencia" : "Nueva referencia"}
      closeLabel="Cerrar editor"
      closeDisabled={!!busy}
      onClose={closeEditor}
      wide
    >
      <form id="reference-editor" data-testid="reference-editor" onSubmit={save} className="min-w-0 space-y-4">
        {(error || message || busy === "preview") && <div className="sticky top-0 z-10 space-y-2 bg-surface">{feedback}</div>}
        <fieldset disabled={!!busy} className="min-w-0 space-y-4 disabled:opacity-70">
          <ReferenceConfigurator minimums={planMinimums(draft,overrides ? tariffConfig : null,editing.id ? overrides?.[editing.id] : undefined)} supplierDirectory={supplierDirectory} draft={draft} onChange={change} legacyCode={editing.original?.codigoProducto}
            externalUrl={externalUrl} files={files} onAddUrl={addUrl}
            onExternalUrlChange={value => { setExternalUrl(value); setDirty(true); }}
            onRemoveFile={index => { setFiles(values => values.filter((_, i) => i !== index)); setDirty(true); }}
            onAddFiles={selected => {
              const pendingUrl = externalUrl.trim() && !draft.imagenUrls.includes(externalUrl.trim()) ? 1 : 0;
              if (draft.imagenUrls.length + files.length + selected.length + pendingUrl > 4) setError("Usá hasta 4 imágenes por referencia.");
              else { setFiles(previous => [...previous, ...selected]); setDirty(true); }
            }} />
          <CatalogEconomicPanel productId={editing.id} saved={editing.id?overrides?.[editing.id]:undefined} updated={updatedTariff} draft={draft} config={overrides?tariffConfig:null} dirty={dirty}/>
          <Section number="06" title="Publicación"><p className="text-sm font-semibold text-brand-primary">{dirty ? "Cambios locales sin guardar" : editing.id ? catalogPublicationLabel(statuses[editing.id]) : "Borrador / No publicada"}</p>
            <fieldset className="mt-4 flex flex-wrap gap-4">
              <legend className="mb-2 text-sm font-semibold">Exhibición en el catálogo público</legend>
              <label className="flex items-center gap-2"><input type="checkbox" checked={highlights.destacado === true} onChange={event => {setHighlights({...highlights,destacado:event.target.checked}); setDirty(true);}} />Destacado</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={highlights.oportunidad === true} onChange={event => {setHighlights({...highlights,oportunidad:event.target.checked}); setDirty(true);}} />Oportunidad</label>
            </fieldset>
            <p className="mt-2 text-sm text-text-secondary">En fichas publicadas, los cambios comerciales se reflejan cuando la oferta los admite.</p>
            <div className="mt-4 flex flex-wrap gap-3"><button type="submit" className={primary}>{busy === "save" ? "Guardando…" : editing.id ? "Guardar cambios" : "Guardar referencia"}</button><button type="button" className={secondary} disabled={!editing.id || dirty} onClick={() => editing.id && void openPreview(editing.id)}><Eye size={16} aria-hidden="true" />{publicationPreviewLabel(editing.id ? statuses[editing.id] : undefined)}</button></div>
          </Section>
        </fieldset>
      </form>
    </CatalogDialog>}
    {preview && <CatalogDialog title={preview.privateOnly ? "Vista previa privada de la Kanji" : "Vista previa de publicación"} onClose={closePreview} closeDisabled={!!busy}>
      {preview.initialOffer && <CatalogOffer name={preview.dto?.nombre ?? "Referencia"} {...preview.initialOffer} preview/>}
      {!preview.privateOnly && !preview.hasPublicProjection && preview.dto && !preview.canPublish && <form className="grid gap-3" onSubmit={async event=>{
        event.preventDefault();
        if (busy) return;
        const data = new FormData(event.currentTarget);
        const terms = Object.fromEntries(["until","territory","availability"].map(key=>[key,String(data.get(key) ?? "")]));
        setBusy("initial"); setInitialError("");
        try {
          const value = await request<ReferencePreview>(preview.referenciaId,"preview",terms);
          setInitialTerms(terms); setPreview(value);
        } catch (failure) { setInitialError((failure as Error).message); }
        finally { setBusy(""); }
      }}>
        <h3 className="font-semibold">Preparar oferta inicial en cuotas</h3>
        <label>Vigente desde hoy hasta<input className={input} type="date" name="until" required/></label>
        <label>Zona de cobertura<input className={input} name="territory" maxLength={300} required/></label>
        <label>Disponibilidad<input className={input} name="availability" maxLength={300} required/></label>
        <button className={secondary} disabled={!!busy}>Calcular cuotas y CFTEA</button>
        {initialError && <p role="alert">{initialError}</p>}
      </form>}
      {preview.schedule && <section className="mb-4 rounded-xl border border-border-color p-4" aria-label="Próxima vigencia">
        <h3 className="font-semibold">Próxima vigencia</h3>
        <p className="text-sm">Oferta actual hasta el <time dateTime={preview.schedule.active.until}>{preview.schedule.active.until}</time>.</p>
        {preview.schedule.next && <p role="status" className="text-sm font-semibold">Vigencia programada del {preview.schedule.next.from} al {preview.schedule.next.until}.</p>}
        <form key={preview.schedule.source} onSubmit={event => {
          event.preventDefault();
          void scheduleNextOffer(new FormData(event.currentTarget).get("until"));
        }}>
          <fieldset disabled={!!busy} className="mt-2 space-y-2">
            <p className="text-sm">Inicio el {preview.schedule.start}. Se conservan las condiciones de la oferta.</p>
            <label className="block text-sm">Fecha de finalización
              <input className={input} name="until" type="date" min={preview.schedule.start} defaultValue={preview.schedule.next?.until ?? preview.schedule.start} required/>
            </label>
            <button type="submit" className={secondary}>{busy === "schedule" ? "Guardando…" : preview.schedule.next ? "Actualizar próxima vigencia" : "Programar próxima vigencia"}</button>
          </fieldset>
        </form>
        {scheduleError && <p role="alert" className="text-sm text-red-700">{scheduleError}</p>}
      </section>}
      {preview.privateOnly ? <>
        <p className="text-sm font-semibold">{preview.review?.planStatus[8] === "Completa" ? "8 cuotas · Completa" : "8 cuotas · Pendiente de validación"}</p>
        {preview.review?.offer && <CatalogOffer name={preview.dto?.nombre ?? "Kanji KJH-204"} {...preview.review.offer} preview/>}
        {preview.review?.privateApprovalAvailable && <KanjiPrivateApprovalForm key={preview.review.source} busy={!!busy} onSave={savePrivateApproval}/>}
        {!preview.review?.privateApprovalAvailable && <p className="text-sm">Guardá la tarifa particular y verificá que el plan habilitado sea de 8 cuotas de $3.890.</p>}
      </> : <>
      {preview.review&&<><p>Contado · {preview.review.cashStatus}</p>{Object.entries(preview.review.planStatus).map(([n,state])=><p key={n}>{n} cuotas · {state}</p>)}<CatalogOffer name={preview.dto?.nombre??"Referencia"} {...preview.review.offer} preview/></>}{preview.dto ? <><p className="mb-4 text-sm font-semibold text-brand-primary">{preview.hasPublicProjection && !preview.hasUnpublishedChanges ? "Publicación actual" : preview.review?.consultation?"Lista para publicar · Consultar condiciones":preview.canPublish===false?"Pendiente de validación":"Lista para publicar"}</p>{!preview.review&&!preview.initialOffer&&<CatalogReferencePreview reference={preview.dto} />}{(!preview.hasPublicProjection || preview.hasUnpublishedChanges) && <button type="button" disabled={!!busy||preview.canPublish===false} className={`${primary} mt-5 w-full`} onClick={() => void publish()}><ArrowUpRight size={18} aria-hidden="true" />{busy === "publish" ? "Publicando…" : preview.hasPublicProjection ? "Publicar cambios" : "Publicar"}</button>}</> : <div><p className="font-semibold">No válida para publicar</p><ul className="mt-3 list-inside list-disc space-y-2 text-sm text-text-secondary">{preview.validation.errors.map(value => <li key={value}>{value}</li>)}</ul></div>}
      </>}
    </CatalogDialog>}
    {deletePreview && <CatalogDialog title={`Eliminar ${deletePreview.rows.length} productos`} onClose={closeDelete} closeDisabled={!!busy}>
      <p className="text-sm text-text-secondary">Se eliminarán permanentemente estas fichas del catálogo. Se verificó que no estén publicadas y que no tengan unidades registradas. Los presupuestos, las operaciones anteriores y los archivos de imágenes se conservan.</p>
      <ul className="my-4 max-h-64 space-y-2 overflow-y-auto rounded-xl bg-background-main p-3 text-sm">{deletePreview.rows.map(row=><li key={row.id} className="break-words"><strong>{row.name}</strong></li>)}</ul>
      <div className="flex flex-wrap justify-end gap-3"><button type="button" className={secondary} disabled={!!busy} onClick={closeDelete}>Cancelar</button><button type="button" className="min-h-11 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={!!busy} onClick={()=>void deleteSelected(true)}>{busy==='deleteBulk'?'Eliminando…':'Confirmar eliminación'}</button></div>
    </CatalogDialog>}
    {confirm && <ConfirmDialog title={confirm.kind === "unpublish" ? "Despublicar referencia" : "Eliminar referencia"} message={confirm.kind === "unpublish" ? "Se retirará la proyección pública. La ficha privada y sus unidades se conservan." : "La ficha privada se eliminará permanentemente, incluido su registro de unidades. Esta acción legacy no elimina archivos de Storage ni otras operaciones."} onClose={closeConfirm} onConfirm={() => void confirmAction()} busy={!!busy} />}
  </div>;
}
