'use client';
import { useCallback,useEffect,useRef,useState } from 'react';
import type { BudgetV2 } from '@/lib/budgetV2';
import { useAuth } from '@/components/AuthProvider';
import { BudgetAcceptanceDocumentation } from '@/components/admin/budgets/BudgetAcceptanceDocumentation';
import { type DocumentType } from '@/lib/budgetAcceptanceV2';
import { creditLabels,creditStates,type CreditState } from '@/lib/creditReviewV2';
import type { readCreditReview } from '@/lib/creditReviewV2Server';
import type { OperationIdentityReview } from '@/lib/operationIdentityReview';
import { OperationIdentityNotice } from './OperationIdentityNotice';
import {RequestClientDocuments} from './RequestClientDocuments';
import { btn,control } from './ContractDataFields';
type View=Awaited<ReturnType<typeof readCreditReview>>;
export type CreditPreparation={identityReview?:OperationIdentityReview|null;allowed:boolean;state:CreditState|null;requiresFreshReview:boolean;checkedRevision:number};
export function CreditReviewWorkspace({budget,onUpdated,refreshKey=0}:{budget:BudgetV2;onUpdated:(status:CreditPreparation)=>void;refreshKey?:number}){
 const {user}=useAuth(),[view,setView]=useState<View|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[evidence,setEvidence]=useState(''),[resolution,setResolution]=useState(''),[notes,setNotes]=useState(''),[decision,setDecision]=useState<CreditState>('IN_REVIEW');
 const [profiles,setProfiles]=useState<{budgetId:string;version:number;name:string;verifiedAt:string}[]>([]),[selected,setSelected]=useState('');
 const [reviews,setReviews]=useState<Partial<Record<DocumentType,{attachmentId:string;status:string;validUntil:string;note:string}>>>({});
 const pending=useRef<{key:string;commandId:string}|null>(null),flight=useRef(false);
 const base=`/api/admin/presupuestos-v2/${encodeURIComponent(budget.id)}/versions/${budget.version}`;
 const request=useCallback(async(path:string,init:RequestInit={})=>{if(!user)throw Error('Ingresá nuevamente.');const h=new Headers(init.headers);h.set('Authorization',`Bearer ${await user.getIdToken()}`);const r=await fetch(base+'/'+path,{...init,headers:h,cache:'no-store'});if(!r.ok){const e=await r.json();throw Error(e.error||'No se pudo completar la revisión.');}return r;},[base,user]);
 const sequence=useRef({value:0});
 const load=useCallback(async()=>{const current=++sequence.current.value;try{const data:View=await(await request('credit-review')).json();if(current!==sequence.current.value)return;setView(data);setError('');onUpdated({identityReview:data.identityReview,allowed:!data.identityReview.requiresClarification&&(!data.review||data.approved),state:data.state,requiresFreshReview:data.requiresFreshReview,checkedRevision:refreshKey});}catch(error){if(current===sequence.current.value){setError('No se pudo consultar la evaluación. Reintentá.');onUpdated({allowed:false,state:null,requiresFreshReview:false,checkedRevision:refreshKey});}throw error;}},[request,onUpdated,refreshKey]);
 useEffect(()=>{const requests=sequence.current;const refresh=()=>{if(document.visibilityState==='visible')void load().catch(()=>{});};void load().catch(()=>{});window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);const timer=setInterval(refresh,60000);return()=>{requests.value++;clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[load]);
 async function act(work:()=>Promise<void>){if(flight.current)return;flight.current=true;setBusy(true);setError('');try{await work();}catch(e){setError(e instanceof Error?e.message:'No se pudo guardar.');}finally{flight.current=false;setBusy(false);}}
 async function command(action:string,extra:Record<string,unknown>){if(!view)return;const payload={action,expectedRevision:view.review?.revision??0,expectedProfileRevision:view.profile?.revision??0,...extra},key=JSON.stringify(payload);if(pending.current?.key!==key)pending.current={key,commandId:crypto.randomUUID()};await request('credit-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,commandId:pending.current.commandId})});pending.current=null;await load();}
 const documentReview=(type:DocumentType)=>{const d=view!.documents.find(document=>document.type===type)!;const reused=!!d.attachmentId&&!d.fromThisOperation;const form=reviews[d.type]??{attachmentId:d.attachmentId??(d.choices.length===1?d.choices[0].id:''),status:'VERIFIED',validUntil:d.validUntil??'',note:''};const change=(patch:Partial<typeof form>)=>setReviews({...reviews,[d.type]:{...form,...patch}});return <div className="space-y-2 border-t border-border-color pt-3" data-testid="document-review-controls">
 {(d.status==='OBSERVED'||d.status==='EXPIRED')&&<p className="text-sm text-amber-900">{statuses[d.status]}</p>}
 {reused&&d.originalName&&!d.choices.some(a=>a.id===d.attachmentId)&&<button disabled={busy||view!.identityMismatch||view!.identityReview.requiresClarification} className={btn} onClick={()=>void act(async()=>{const response=await request('credit-document/'+d.type),url=URL.createObjectURL(await response.blob()),a=document.createElement('a');a.href=url;a.download='documento';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);})}>Consultar archivo de la carpeta</button>}
 <details><summary className="min-h-11 cursor-pointer">Revisión administrativa</summary>{!view!.profile&&<p className="mb-2 text-sm text-text-secondary">Para registrar una verificación, primero vinculá la identidad en «Evaluación y carpeta del cliente».</p>}<fieldset disabled={busy||!view!.profile||view!.identityMismatch||view!.identityReview.requiresClarification} className="min-w-0 space-y-2">
 <label className="block">Archivo a revisar<select className={control} value={form.attachmentId} onChange={e=>change({attachmentId:e.target.value})}><option value="">Seleccionar archivo cargado</option>{reused&&d.attachmentId&&!d.choices.some(a=>a.id===d.attachmentId)&&<option value={d.attachmentId}>Documento reutilizado</option>}{d.choices.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
 <label className="block">Resultado<select className={control} value={form.status} onChange={e=>change({status:e.target.value})}><option value="VERIFIED">Verificado</option><option value="OBSERVED">Observado: requiere actualización</option></select></label>
 <label className="block">Vigente hasta (si se verifica)<input type="date" className={control} value={form.validUntil} onChange={e=>change({validUntil:e.target.value})}/></label>
 <label className="block">Observación interna<textarea className={control} maxLength={1000} value={form.note} onChange={e=>change({note:e.target.value})}/></label>
 <button className={btn} disabled={!form.attachmentId||(!reused&&!d.choices.some(a=>a.id===form.attachmentId))||(form.status==='VERIFIED'&&!form.validUntil)||!form.note.trim()} onClick={()=>void act(()=>command('REVIEW_DOCUMENT',{type:d.type,...form,validUntil:form.validUntil||null}))}>Guardar revisión documental</button></fieldset></details>
 </div>;};
 const statuses:Record<string,string>={MISSING:'Pendiente de carga',VERIFIED:'Verificado y vigente',OBSERVED:'Observado: solicitar actualización',EXPIRED:'Vencido: solicitar actualización'};
 return <section data-testid="credit-review" className="min-w-0 scroll-mt-36 space-y-4 rounded-xl border border-border-color p-4 lg:scroll-mt-24">
 <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-heading text-xl font-bold text-brand-primary">Documentos del cliente</h3><button className={btn} disabled={busy} onClick={()=>void act(load)}>Actualizar documentos</button></div>
 {error&&<p role="alert" className="break-words text-red-700">{error}</p>}

 {!view?<p role="status">Consultando evaluación…</p>:<>
 {view.identityReview?.requiresClarification&&<OperationIdentityNotice review={view.identityReview}/>}
 <p className="text-sm text-text-secondary">Una tarjeta por documento para cargar, descargar y revisar sus archivos.</p>
 {view.identityMismatch&&<p role="alert">Los datos de identidad no coinciden con la carpeta. Solicitá aclaración o actualización del formulario; no se reutiliza documentación ni se fusionan personas.</p>}
 {view.requiresFreshReview&&<p role="alert">Los datos o archivos cambiaron. La evaluación anterior requiere actualización.</p>}
 {!view.identityMismatch && !view.identityReview.requiresClarification && view.documents.some(d=>d.required && d.status!=='VERIFIED' && (!d.choices.length || d.choices.at(-1)?.id===d.attachmentId)) &&
 <RequestClientDocuments key={base} id={budget.id} version={budget.version} phone={budget.clienteSnapshot.whatsapp}/>}
 <BudgetAcceptanceDocumentation attachmentRevision={JSON.stringify(view.documents.map(d=>d.choices.map(a=>a.id)))} budget={budget} documentationOnly onChanged={load} renderReview={documentReview} reviewStatuses={Object.fromEntries(view.documents.map(d=>[d.type,d.status!=='VERIFIED' && d.choices.length && d.choices.at(-1)?.id!==d.attachmentId?'Recibido · pendiente de revisión':statuses[d.status]]))}/>
 <details className="rounded-xl border border-border-color p-3" data-testid="credit-advanced"><summary className="min-h-11 cursor-pointer font-semibold">Evaluación y carpeta del cliente</summary><p className="mb-2 font-semibold">Estado de evaluación: {creditLabels[view.state]}</p><p className="mb-3 text-sm text-text-secondary">Herramientas administrativas para verificar identidad, vigencia de archivos y evaluación crediticia. Cargar un archivo no lo aprueba.</p>

 <details><summary className="min-h-11 cursor-pointer font-semibold">Verificar identidad y carpeta del cliente</summary><fieldset disabled={busy} className="min-w-0 space-y-3"><legend className="font-semibold">Identidad y carpeta del cliente</legend>{view.identityReview&&!view.identityReview.requiresClarification&&<OperationIdentityNotice review={view.identityReview}/>}
 {view.profile?<p>Carpeta vinculada mediante verificación administrativa. Los archivos se reutilizan por referencia, sin copiarlos.</p>:<>
 <label className="block">Evidencia de verificación de identidad<textarea className={control} maxLength={1000} value={evidence} onChange={e=>setEvidence(e.target.value)} placeholder="Referencia interna de la verificación, sin repetir DNI ni datos sensibles"/></label>
 <button className={btn} disabled={!evidence.trim()} onClick={()=>void act(()=>command('VERIFY_IDENTITY',{evidence}))}>Verificar identidad y crear carpeta</button>
 <details><summary className="min-h-11 cursor-pointer">Cliente recurrente: vincular carpeta verificada</summary><p>Verificá expresamente que corresponde a la misma persona. No se busca ni fusiona por coincidencias.</p>
 <button className={btn} onClick={()=>void act(async()=>{setProfiles((await(await request('credit-profiles')).json()).profiles);})}>Consultar carpetas verificadas</button>
 <label className="block">Carpeta verificada<select className={control} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Seleccionar después de verificar identidad</option>{profiles.map((p,i)=><option key={p.budgetId+':'+p.version} value={i}>{p.name} · verificada {new Date(p.verifiedAt).toLocaleDateString('es-AR')}</option>)}</select></label>
 <button className={btn} disabled={!evidence.trim()||selected===''} onClick={()=>void act(()=>{const p=profiles[Number(selected)];return command('LINK_PROFILE',{originBudgetId:p.budgetId,originVersion:p.version,evidence});})}>Confirmar vínculo verificado</button></details>
 </>}
 </fieldset></details>


 <details><summary className="min-h-11 cursor-pointer font-semibold">Registrar o revisar resolución crediticia</summary><p>Resolución: {view.review?.resolution||'Sin resolución registrada'}</p>
 {view.review?.notes&&<p className="whitespace-pre-wrap text-sm">Observaciones internas: {view.review.notes}</p>}
 {view.review&&<p className="text-sm">Revisado: {new Date(view.review.reviewedAt).toLocaleString('es-AR')} · Administración</p>}
<fieldset disabled={busy} className="min-w-0 space-y-3"><legend className="font-semibold">Resolución crediticia manual</legend>
 <label className="block">Estado<select className={control} value={decision} onChange={e=>setDecision(e.target.value as CreditState)}>{creditStates.map(s=><option key={s} value={s}>{creditLabels[s]}</option>)}</select></label>
 <label className="block">Resolución<textarea className={control} maxLength={1000} value={resolution} onChange={e=>setResolution(e.target.value)}/></label>
 <label className="block">Observaciones internas<textarea className={control} maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
 <button className={btn} disabled={!resolution.trim()||!notes.trim()||(view.identityReview.requiresClarification&&!['MORE_INFORMATION','PENDING_DATA'].includes(decision))} onClick={()=>void act(()=>command('DECIDE',{state:decision,resolution,notes}))}>Registrar resolución crediticia</button>
 </fieldset></details></details>
 </>}
 </section>;
}
