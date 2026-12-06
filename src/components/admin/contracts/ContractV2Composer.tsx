'use client';
import type {PurchaseMandateSubmission} from '@/lib/purchaseMandate';
import {PurchaseMandateRecord} from '@/components/admin/contracts/PurchaseMandateRecord';
import {clientDataRequestMessage} from '@/lib/clientFlowMessages';
import {ClientProposalMessage} from './ClientProposalMessage';
import {ContractEditorPanel} from './ContractEditorPanel';
import {AdminRecordRemoval} from '../AdminRecordRemoval';
import type {AdminRecordStatus} from '@/lib/adminRecordRemoval';
import {OperationClientWorkspace} from '@/components/operations/OperationClientWorkspace';
import { OperationFinancialWorkspace } from '@/components/operations/OperationFinancialWorkspace';
import { OperationDeliveryWorkspace } from '@/components/operations/OperationDeliveryWorkspace';
import { OperationCustodyWorkspace } from '@/components/operations/OperationCustodyWorkspace';
import { OperationFulfillmentWorkspace } from './OperationFulfillmentWorkspace';
import { TransportAuthorizationMessage } from './TransportAuthorizationMessage';
import type { OperationViewV2 } from '@/lib/operationV2';
import Link from 'next/link';
import type { BudgetV2 } from '@/lib/budgetV2';
import type { OperationSection } from '@/lib/operationWorkspaceV2';
import { CreditReviewWorkspace,type CreditPreparation } from './CreditReviewWorkspace';
import type { OperationIdentityReview } from '@/lib/operationIdentityReview';
import { ContractNavigationContext,goToContractSection,operationStepForTarget,type ContractSectionTarget } from './contractSectionNavigation';
import {OperationProgressGuide} from './OperationProgressGuide';
import { OperationUnifiedFrame } from './OperationUnifiedFrame';
import { ProductionOperationWorkspace } from './ProductionOperationWorkspace';
import { OperationDocumentPreviews } from './OperationDocumentPreviews';
import { useCallback,useEffect,useRef,useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { personalForEditing,stable,completeness,personalFields,employmentFields,type ContractDraftV2 } from '@/lib/contractV2';
import { displayPersonal,btn,control,labels,PersonalFields,EmploymentFields } from './ContractDataFields';
export function ContractV2Composer({budgetId,version,budget:initialBudget,initialSection='documents',standalone=false}:{budgetId:string;version:number;budget?:BudgetV2;initialSection?:OperationSection;standalone?:boolean}){
  const [administrativeState,setAdministrativeState]=useState<AdminRecordStatus|null>(null);
  const [budget,setBudget]=useState<BudgetV2|undefined>(initialBudget);
  const [creditRefresh,setCreditRefresh]=useState(0);
  const onCreditUpdated=useCallback((status:CreditPreparation)=>{if(status.identityReview)setIdentityReview(status.identityReview);setCreditRefresh(value=>value+1);},[]);
  const [section,setSection]=useState<OperationSection>(initialSection);
  const [focusTarget,setFocusTarget]=useState<{target:ContractSectionTarget}|null>(null);
  const navigateTo=useCallback((target:ContractSectionTarget)=>{setSection(operationStepForTarget(target));setFocusTarget({target});},[]);
  useEffect(()=>{
    if(!focusTarget)return;
    const {target}=focusTarget;
    if(target!=='approval'||document.querySelector('[data-testid="credit-advanced"]')){
      goToContractSection(target);return;
    }
    // The review controls mount after their authenticated request finishes.
    const observer=new MutationObserver(()=>{
      if(document.querySelector('[data-testid="credit-advanced"]')){
        observer.disconnect();goToContractSection(target);
      }
    });
    observer.observe(document.body,{childList:true,subtree:true});
    return ()=>observer.disconnect();
  },[focusTarget]);
  const [proposalProof,setProposalProof]=useState<{reference:string;commandId:string}|null>(null);
  const [message,setMessage]=useState(''),[editorDirty,setEditorDirty]=useState(false);
  const [loaded,setLoaded]=useState(false),[evidence,setEvidence]=useState(''),[conformity,setConformity]=useState<{required:boolean;confirmed:boolean;paymentAddressConfirmed?:boolean;confirmedAt?:string;proposalCommandId?:string;evidence?:string}|null>(null);
  const [identityReview,setIdentityReview]=useState<OperationIdentityReview|null>(null);
  const [operation,setOperation]=useState<OperationViewV2|null>(null);
  const {user}=useAuth();const [d,setD]=useState<ContractDraftV2|null>(null),[subs,setSubs]=useState<PurchaseMandateSubmission[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[link,setLink]=useState(''),[review,setReview]=useState<{reviewedAt:string;reviewedBy:string}|null>(null),[openingAttempt,setOpeningAttempt]=useState(0);const saved=useRef<ContractDraftV2|null>(null);const flight=useRef(false),pending=useRef<{key:string;id:string}|null>(null);
  const url=`/api/admin/presupuestos-v2/${encodeURIComponent(budgetId)}/versions/${version}/contract`;
  const request=useCallback(async(body?:unknown)=>{if(!user)throw Error('Ingresá nuevamente.');const r=await fetch(url,{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:`Bearer ${await user.getIdToken()}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw Error(data.error);return data;},[url,user]);
  const cmd=useCallback(async(action:string,extra:Record<string,unknown>={},draft:ContractDraftV2|null=d)=>{
    if(flight.current)return;flight.current=true;setBusy(true);setError('');setMessage('');
    const payload={action,...(action==='OPEN_OR_CREATE'?{}:{expectedRevision:draft!.revision}),...extra};const key=JSON.stringify(payload);if(pending.current?.key!==key)pending.current={key,id:crypto.randomUUID()};
    try {const result=await request({...payload,commandId:pending.current.id});setD(result.draft);saved.current=result.draft;pending.current=null;
      if(result.secret)setLink(`${location.origin}/completar-datos/${result.requestId}#${result.secret}`);
      if(action==='REVOKE_CLIENT_DATA_REQUEST'||action==='MARK_READY_TO_FORMALIZE')setLink('');
      if(action==='CREATE_CLIENT_DATA_REQUEST'&&result.replayed){setLink('');setError('El enlace ya fue creado. Generá uno nuevo para volver a compartirlo.');}
      const current=await request();setAdministrativeState(current.administrativeState??null);setBudget(current.budget);setD(current.draft);saved.current=current.draft;setSubs(current.submissions);setReview(current.readiness);setIdentityReview(current.identityReview??null);setOperation(current.operation);setConformity(current.clientConformity??null);setLoaded(true);setMessage(action==='RECORD_CLIENT_CONFORMITY'?'Conformidad registrada. Revisá los requisitos de emisión para continuar.':action==='SAVE_CONTRACT_EDITOR'&&current.clientConformity?.required&&!current.clientConformity.confirmed?'Datos del contrato guardados. Falta registrar la conformidad del cliente para estas condiciones.':'Cambios guardados.');return true;
    }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar.');return false;}finally{flight.current=false;setBusy(false);}
  },[d,request]);
  useEffect(()=>{let live=true;
    void (async()=>{const current=await request();if(!live)return;if(live){setAdministrativeState(current.administrativeState??null);setBudget(current.budget);setD(current.draft);saved.current=current.draft;setSubs(current.submissions);setReview(current.readiness);setIdentityReview(current.identityReview??null);setOperation(current.operation);setConformity(current.clientConformity??null);setLoaded(true);}})().catch(()=>{if(live)setError('No se pudo abrir el borrador.');}).finally(()=>{if(live)setBusy(false);});
    return()=>{live=false;};
  },[request,openingAttempt]);
  useEffect(()=>{const refresh=()=>{if(!loaded||busy||editorDirty||flight.current||stable(d)!==stable(saved.current))return;setBusy(true);setOpeningAttempt(value=>value+1);};window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[loaded,busy,d,editorDirty]);
  async function reload(){if(flight.current)return;if(editorDirty){setError('Guardá los cambios del panel antes de actualizar.');return;}setBusy(true);try{const r=await request();setAdministrativeState(r.administrativeState??null);setBudget(r.budget);setD(r.draft);saved.current=r.draft;setSubs(r.submissions);setReview(r.readiness);setIdentityReview(r.identityReview??null);setOperation(r.operation);setConformity(r.clientConformity??null);setError('');}catch{setError('No se pudo recargar.');}finally{setBusy(false);}}
  if(!loaded)return <section data-testid="contract-loading"><p>{error||'Consultando la operación…'}</p>{error&&<button className={btn} onClick={()=>setOpeningAttempt(v=>v+1)}>Reintentar</button>}</section>;
  if(!operation)return <section className="space-y-3"><p>Esta propuesta todavía no tiene una aceptación registrada. Volvé al presupuesto para revisar su estado.</p><Link className={btn} href="/admin/presupuestos">Volver a presupuestos</Link></section>;
  const progressGuide=<OperationProgressGuide budgetId={budgetId} version={version} draft={saved.current} pendingSubmissions={subs.some(sub=>sub.submittedAt>(saved.current?.lastClientSubmissionAppliedAt??''))} conformity={conformity} unsaved={editorDirty||stable(d)!==stable(saved.current)} dirtyTarget={editorDirty?'editor':stable(d?.personalData)!==stable(saved.current?.personalData)?'data':'employment'} refreshKey={creditRefresh} retired={!!administrativeState&&administrativeState.state!=='ACTIVE'} onNavigate={navigateTo}/>;
  if(!d){
    const startDraft=<div data-testid="contract-intake" className="space-y-3"><p>La propuesta está aceptada. Prepará la ficha para solicitar los datos del cliente y armar sus documentos. Esta acción no emite contratos.</p>{error&&<p role="alert">{error}</p>}<button disabled={busy} className="btn-primary min-h-11" onClick={()=>void cmd('OPEN_OR_CREATE')}>Preparar borrador contractual</button></div>;
    return <ContractNavigationContext.Provider value={navigateTo}><OperationUnifiedFrame guide={progressGuide} preparationOnly={standalone} identityReview={identityReview} refreshKey={creditRefresh} budget={budget} draft={null} operation={operation} section={section} onSection={setSection} pendingSubmissions={false} conformityPending={false} panels={{documents:<>{budget&&<CreditReviewWorkspace budget={budget} refreshKey={0} onUpdated={onCreditUpdated}/>} {startDraft}</>,client:startDraft,contract:startDraft,logistics:<><TransportAuthorizationMessage draft={null}/><OperationFulfillmentWorkspace budgetId={budgetId} version={version}/></>,affiliate:<OperationCustodyWorkspace budgetId={budgetId} version={version}/>,payments:<p>Primero prepará y emití el contrato. Desde Cuotas y pagos podrás registrar la primera cuota cuando la hayas recibido.</p>}}/></ContractNavigationContext.Provider>;
  }
  const retired=!!administrativeState&&administrativeState.state!=='ACTIVE';
  const ready=d.status==='READY_TO_FORMALIZE',frozen=String(d.status)==='TERMS_FROZEN',locked=ready||frozen||retired;const missing=completeness(d);if(editorDirty||stable(d)!==stable(saved.current))missing.push('Cambios pendientes de guardar');if(conformity?.required&&!conformity.confirmed)missing.push('Nueva conformidad del cliente');
  async function openContractEditor(target:ContractSectionTarget='editor'){
    if(busy||retired||frozen)return;
    if(ready&&!await cmd('RETURN_TO_DRAFT',{reason:'Edición de datos del contrato solicitada por Administración'}))return;
    navigateTo(target);
  }
  const appliedSubmission = subs.find(sub => sub.submissionId === d.lastClientSubmissionId);
  const productionFrozen=frozen&&'productionFreeze' in d;
  const panel='min-w-0 space-y-4 rounded-xl border border-border-color bg-surface p-4';
  return <ContractNavigationContext.Provider value={navigateTo}><OperationUnifiedFrame guide={progressGuide} preparationOnly={standalone} identityReview={identityReview} refreshKey={creditRefresh} budget={budget} draft={d} operation={operation} section={section} onSection={setSection} pendingSubmissions={subs.some(sub=>sub.submittedAt>(d.lastClientSubmissionAppliedAt??''))} conformityPending={Boolean(conformity?.required&&!conformity.confirmed)} headerActions={<><a className="btn-primary inline-flex min-h-11 items-center whitespace-normal" data-testid="open-contract-preparation" href={`/admin/operaciones/${encodeURIComponent(budgetId)}/${version}?section=contract&editor=1`} target={`contract-${budgetId}-${version}`} onClick={event=>{const popup=window.open(event.currentTarget.href,event.currentTarget.target,'popup,width=1150,height=900,resizable=yes,scrollbars=yes');if(popup){event.preventDefault();popup.focus();}}}>Confeccionar contrato y pagaré</a><details className="rounded-xl border border-border-color px-3"><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">Administrar contrato</summary><div className="pb-3"><AdminRecordRemoval subject={{kind:'CONTRACT',id:budgetId,version}} removed={retired} disabled={busy} onChanged={reload}/></div></details></>} headerContent={<>{retired&&<p role="status">Contrato {administrativeState.state==='ARCHIVED'?'archivado':'eliminado'}. Los documentos y registros anteriores se conservan. Logística y cuotas mantienen sus controles.</p>}{error&&<p role="alert" className="break-words text-red-700">{error}</p>}{message&&<p role="status">{message}</p>}</>} panels={{
    contract:retired?<section className={panel}><h4 className="font-bold">Contrato {administrativeState.state==='ARCHIVED'?'archivado':'eliminado'}</h4><p>Ya no aparece en el circuito de preparación. Podés restaurarlo con el botón del encabezado. Sus documentos, datos e historial se conservan.</p></section>:<div data-testid="contract-composer" className="min-w-0 space-y-5">
    <div hidden={section!=='documents'} data-operation-step="documents">{budget&&<CreditReviewWorkspace budget={budget} refreshKey={d.revision} onUpdated={onCreditUpdated}/>}</div>
    <div hidden={section!=='client'} data-operation-step="client" className="space-y-4">
      <div data-testid="contract-intake" className={panel}><h4 className="font-semibold">Pedile los datos al cliente</h4><p>Enviá el enlace privado. Cuando el cliente lo complete, revisá y aplicá la información recibida aquí.</p><button data-testid="contract-request" disabled={busy||locked} className={`${btn} mr-2 mb-2 whitespace-normal`} onClick={()=>void cmd('CREATE_CLIENT_DATA_REQUEST')}>Solicitar datos personales y laborales</button><>

      {d.activeClientDataRequestId&&<button disabled={busy||locked} className={btn} onClick={()=>void cmd('REVOKE_CLIENT_DATA_REQUEST')}>Revocar enlace</button>}{link&&<div className="flex flex-wrap items-center gap-2" data-testid="client-data-link"><p className="w-full">Enlace válido por 7 días. Crear uno nuevo revoca el anterior.</p><button className={btn} onClick={()=>void navigator.clipboard.writeText(link).catch(()=>setError('No se pudo copiar. Usá Abrir enlace.'))}>Copiar enlace</button><button className={btn} onClick={()=>void navigator.clipboard.writeText(clientDataRequestMessage(link)).catch(()=>setError('No se pudo copiar el mensaje.'))}>Copiar mensaje de solicitud</button>{d.personalData.whatsapp&&<a className={`${btn} inline-flex items-center`} target="_blank" rel="noreferrer" data-testid="client-whatsapp" href={`https://wa.me/${d.personalData.whatsapp.replace(/\D/g,'')}?text=${encodeURIComponent(clientDataRequestMessage(link))}`}>Abrir WhatsApp</a>}<a className={`${btn} inline-flex items-center`} target="_blank" rel="noreferrer" data-testid="client-open-link" href={link}>Abrir enlace</a></div>}</></div>
      <button className={btn} disabled={busy} onClick={()=>void reload()}>Actualizar datos recibidos</button>
      {locked&&<p>Los datos están bloqueados por el estado del contrato. Revisá el paso Contrato y pagaré; si corresponde, volvé a borrador antes de editarlos.</p>}
      <fieldset disabled={busy||locked} className="min-w-0 space-y-4">    {subs.map(sub=><details className={panel} data-testid="client-data-review" data-submission-id={sub.submissionId} key={sub.submissionId} open={sub.submittedAt>(d.lastClientSubmissionAppliedAt??'')}><summary className="min-h-11 cursor-pointer font-bold">Datos recibidos del cliente</summary><PurchaseMandateRecord receipt={sub.purchaseMandate}/><p>Enviado: {new Date(sub.submittedAt).toLocaleString('es-AR')}</p><div className="space-y-3">{[...personalFields,...employmentFields,...(sub.preferredMonthlyDueDay===undefined?[]:['preferredMonthlyDueDay'])].map(k=>{const current=k==='preferredMonthlyDueDay'?d.preferredMonthlyDueDay:k in d.personalData?d.personalData[k as keyof typeof d.personalData]:d.employmentData[k as keyof typeof d.employmentData];const received=k==='preferredMonthlyDueDay'?sub.preferredMonthlyDueDay:k in sub.personalData?sub.personalData[k as keyof typeof sub.personalData]:sub.employmentData[k as keyof typeof sub.employmentData];if((current??'')===(received??'')||((k==='province'||k==='postalCode')&&received===undefined))return null;return <div className="break-words border-b border-border-color pb-2" key={k}><strong>{labels[k]}</strong><p>Actual: {displayPersonal(k,current?.toString())||'Sin completar'}</p><p>Recibido: {displayPersonal(k,received?.toString())||(k==='province'||k==='postalCode'?'No informado en este envío; se conserva el valor actual':'Sin completar')}</p></div>;})}</div><p>Aplicar reemplaza estos campos, incluidos laborales vacíos. Los nuevos envíos no modifican el plan ni las fechas. Los envíos históricos conservan su formato original y se aplican sólo por decisión administrativa.</p><button className={btn} onClick={()=>{if(confirm('¿Aplicar todos los datos recibidos al borrador?'))void cmd('APPLY_CLIENT_SUBMISSION',{submissionId:sub.submissionId});}}>Aplicar datos recibidos</button></details>)}
    <details className={panel} data-testid="contract-personal" open={standalone||undefined}><summary className="min-h-11 cursor-pointer font-bold">Datos personales</summary><div className="space-y-4 pt-3"><PersonalFields value={personalForEditing(d.personalData)} onChange={v=>setD({...d,personalData:v})}/><button className={btn} onClick={()=>void cmd('UPDATE_PERSONAL_DATA',{personalData:personalForEditing(d.personalData)})}>Guardar datos personales</button>
    </div></details>
    <details className={panel} data-testid="contract-employment" open={standalone||undefined}><summary className="min-h-11 cursor-pointer font-bold">Datos laborales — opcionales</summary><div className="space-y-4 pt-3"><EmploymentFields value={d.employmentData} onChange={v=>setD({...d,employmentData:v})}/><button className={btn} onClick={()=>void cmd('UPDATE_EMPLOYMENT_DATA',{employmentData:d.employmentData})}>Guardar datos laborales</button></div></details>
</fieldset>
    </div>
    <div hidden={!standalone&&section!=='contract'} data-operation-step="contract" className="space-y-5">

    <p>{ready?'Preparación técnica revisada':frozen?'Términos congelados; consultar su autorización y documentos':'Borrador en preparación'} · Revisión {d.revision}</p>
    <button className={btn} disabled={busy} onClick={()=>void reload()}>Recargar borrador y datos recibidos</button>
    {ready&&<section className={panel} data-testid="contract-ready"><p>Los datos guardados están revisados. Podés editarlos antes de emitir.</p><button type="button" className={btn} disabled={busy} onClick={()=>void openContractEditor()}>Editar datos del contrato</button>{review&&<details><summary className="min-h-11 cursor-pointer">Historial de revisión</summary><p>Revisado: {new Date(review.reviewedAt).toLocaleString('es-AR')}</p></details>}</section>}
    {!locked&&<ContractEditorPanel key={`${budgetId}:${version}:${d.revision}`} draft={d} busy={busy} onDirty={()=>setEditorDirty(true)} onSave={async fields=>{if(await cmd('SAVE_CONTRACT_EDITOR',fields))setEditorDirty(false);}}/>}
    <fieldset data-testid="contract-editable-fields" disabled={busy||locked} className="min-w-0 space-y-5">
    <details className={panel} data-testid="contract-review" open={standalone||(conformity?.required&&!conformity.confirmed)||undefined}><summary className="min-h-11 cursor-pointer font-bold">Revisión y conformidad</summary><div className="space-y-4 pt-3">
    <p>Presupuesto aceptado el {new Date(d.acceptedAt).toLocaleDateString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}. {conformity?.required&&!conformity.confirmed&&'Falta registrar la respuesta del cliente a la propuesta final con las condiciones y el domicilio de pago vigentes.'}</p>
    {appliedSubmission&&<details data-testid="contract-applied-submission"><summary className="min-h-11 cursor-pointer font-semibold">Evidencia del formulario del cliente</summary>
      <p>Datos recibidos por el enlace el {new Date(appliedSubmission.submittedAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})} (Argentina).</p>
      <PurchaseMandateRecord receipt={appliedSubmission.purchaseMandate}/>
    </details>}{conformity?.required&&<div className="space-y-2">{(!conformity.confirmed||conformity.paymentAddressConfirmed===false||!conformity.proposalCommandId)&&<ClientProposalMessage key={`${d.budgetId}:${d.budgetVersion}`} draft={d} disabled={busy||locked||editorDirty||stable(d)!==stable(saved.current)} onReference={(reference,commandId)=>setProposalProof({reference,commandId})}/>}{conformity.confirmed && conformity.proposalCommandId && conformity.confirmedAt && <p>Respuesta digital registrada el {new Date(conformity.confirmedAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}. Evidencia: {conformity.evidence}</p>}<p>{conformity.confirmed?(conformity.paymentAddressConfirmed?'Conformidad registrada para las condiciones y el domicilio vigentes.':'Conformidad histórica conservada. Para utilizar el domicilio como lugar de pago del pagaré, registrá una nueva conformidad que lo incluya.'):'Registrá la conformidad recibida del cliente sobre las condiciones y el domicilio guardados para continuar con la emisión.'}</p>{(!conformity.confirmed||conformity.paymentAddressConfirmed===false||!conformity.proposalCommandId)&&<><label className="block">Respuesta digital del cliente sobre las condiciones de la propuesta<input aria-label="Referencia de la evidencia de conformidad" className={control} maxLength={500} value={evidence} onChange={event=>setEvidence(event.target.value)}/></label><p className="text-sm">Registrá la respuesta de WhatsApp o email en la que el cliente acepta la propuesta identificada y el domicilio de pago. Si cambia el domicilio, se requiere una nueva conformidad. Este botón no solicita ni presume la conformidad y no acredita aprobación jurídica del pagaré.</p><button className={btn} disabled={busy||editorDirty||!evidence.trim()||stable(d)!==stable(saved.current)} onClick={()=>void (async()=>{if(await cmd('RECORD_CLIENT_CONFORMITY',{evidence,...(proposalProof?{proposalCommandId:proposalProof.commandId}:{})}))navigateTo('issuance');})()}>Registrar conformidad recibida</button></>}</div>}{missing.length?<><p>Para completar los documentos:</p><ul>{missing.map(m=><li key={m} className="flex flex-wrap items-center gap-2">{m}{m!=='Cambios pendientes de guardar'&&<button type="button" className="min-h-11 underline" onClick={()=>navigateTo(m.startsWith('Datos personales')?'data':m==='Plan contractual'?'terms':['Primera cuota','Día habitual','Cronograma'].includes(m)?'schedule':'conformity')}>Completar</button>}</li>)}</ul></>:<p>Datos completos para emitir contrato y pagaré</p>}<p>Una vez completos los datos y la conformidad, usá «Emitir contrato y pagaré» para obtener los PDF imprimibles.</p></div></details>
    </fieldset>{productionFrozen?<p>La revisión quedó conservada en el snapshot. Consultá los documentos emitidos y sus referencias de auditoría en Autorización y documentos de esta operación.</p>:<>{!d.commercialPreparation?.loop&&<details data-testid="optional-contract-preview"><summary className="min-h-11 cursor-pointer font-semibold">Vista previa opcional</summary><OperationDocumentPreviews key={`${budgetId}-${version}-${user?.uid}`} budgetId={budgetId} version={version} revision={d.revision}/></details>}</>}<ProductionOperationWorkspace budgetId={budgetId} version={version} revision={d.revision} unsaved={editorDirty||stable(d)!==stable(saved.current)} onPrepare={openContractEditor} onChanged={reload}/></div></div>,
    logistics:<>{!retired&&<TransportAuthorizationMessage key={`${budgetId}:${version}:${saved.current?.revision}`} draft={saved.current} blocked={busy||editorDirty||stable(d)!==stable(saved.current)}/>}<OperationFinancialWorkspace budgetId={budgetId} version={version} operationId={operation?.identity.operationId} compact/><details><summary className="min-h-11 cursor-pointer font-semibold">Cuenta del cliente</summary><OperationClientWorkspace budgetId={budgetId} version={version}/></details><OperationFulfillmentWorkspace budgetId={budgetId} version={version}/><OperationDeliveryWorkspace budgetId={budgetId} version={version} administrative/></>,
    affiliate:<OperationCustodyWorkspace budgetId={budgetId} version={version}/>,
    payments:<><OperationFinancialWorkspace budgetId={budgetId} version={version} operationId={operation?.identity.operationId}/></>,
    budget:operation&&<Link className={btn} href={`/admin/solicitudes/${operation.identity.sourceCollection}/${encodeURIComponent(operation.identity.solicitudId)}`}>Ver solicitud de origen</Link>
  }}/></ContractNavigationContext.Provider>;
}
