import {readLogisticsArchive} from './logisticsArchiveServer';
import {missingMandateServicesMessage} from './approvedDocumentEdition';
import type {PurchaseMandateSubmission} from '@/lib/purchaseMandate';
import {purchaseMandateText,purchaseMandateVersion} from './purchaseMandate';
import {approvedEdition,editionBinding} from './approvedDocumentEdition';
import {contractValueHash as hashAcceptedOrigin} from './contractIntegrityV2';
import {AUTOMATIC_CFT_POLICY} from './loopContractDisclosure';
import {isLoopCategory} from './loopServiceTariffs';
import {parseLoopTariffConfiguration,loopTariffsPath} from './loopServiceTariffsServer';
import {prepareLoopContractCommercial} from './contractCommercialPreparation';
import {prepareContractCommercial} from './contractCommercialPreparation';
import {readAdministrativeStatus,assertAdministrativeRecordActive} from './adminRecordRemovalServer';
import { readOperationIdentity } from './operationIdentityReviewServer';
import { operationFromAcceptance, operationRef, verifyOperation, type OperationViewV2 } from './operationV2';
import { buildReadyEvidence, verifyReadyEvidence, type ContractReadyEvidenceV1 } from './contractReadyV2';
import type { BudgetV2 } from './budgetV2';
import { PERSONAL_ADDRESS_VERSION } from './contractAddress';
import { paymentAddressHashOrNull, recordedPaymentAddressIsCurrent, type PaymentAddressConformity } from './contractPaymentAddress';
import { createHash,randomBytes,timingSafeEqual } from 'node:crypto';
import { FieldValue, type Firestore, type DocumentData } from 'firebase-admin/firestore';
import { validateBudgetV2 } from './budgetV2';
import { privateBudgetReferenceId } from './budgetV2Persistence';
import {applyDocumentEvent,type DocumentType,type DocumentationSlot,type BudgetDocumentationCaseV2,type BudgetAcceptanceV2} from './budgetAcceptanceV2';
import {documentDatabaseProject,v9PackageId} from './productionV9Policy';
import {productTariffRoot,localEconomicEnvironment} from './productTariffServer';
import {activeProductTariff,type ProductTariffRevision} from './productTariff';
import {proposalMatchesDraft} from './clientProposalServer';
import {DATA_AUTHORIZATION_VERSION,DATA_AUTHORIZATION_TEXT,dataAuthorizationPayload} from './clientFlowMessages';
import { productDetails,personalVersion,calendarDate,contractEconomics,contractSchedule,dataFields,dueDay,employmentFields,exact,newContractDraft,opaque,personalFields,reject,submissionPayload,type ContractClientDataRequestV2,type ContractDraftV2,stable } from './contractV2';
export function clientTermsDigest(d:ContractDraftV2 & {pricingSource?:Record<string,unknown>}){return digest({...editionBinding(d),...(d.pricingSource?{pricingSource:d.pricingSource}:{}),economicTerms:d.economicTerms,firstInstallmentDueDate:d.firstInstallmentDueDate,preferredMonthlyDueDay:d.preferredMonthlyDueDay,paymentScheduleDraft:d.paymentScheduleDraft,...(d.commercialPreparation===undefined?{}:{commercialPreparation:d.commercialPreparation}),...(d.productDetails===undefined?{}:{productDetails:d.productDetails})});}
export function clientConformityIsCurrent(d:ContractDraftV2,c:PaymentAddressConformity & {confirmedDigest?:string|null}){return c.confirmedDigest===clientTermsDigest(d)&&recordedPaymentAddressIsCurrent(d.personalData,c);}
function submissionBody(s:PurchaseMandateSubmission){return {personalData:s.personalData,employmentData:s.employmentData,...(s.preferredMonthlyDueDay===undefined?{}:{preferredMonthlyDueDay:s.preferredMonthlyDueDay})};}
const digest=(o:unknown)=>createHash('sha256').update(stable(o)).digest('hex');
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
export function contractRefs(db:Firestore,budgetId:string,version:number) {
  opaque(budgetId);if(!Number.isSafeInteger(version)||version<1)reject();
  const family=db.collection('presupuestos_v2').doc(budgetId);
  return {family,draft:family.collection('contracts').doc(`v${version}`),budget:family.collection('versions').doc(String(version)),acceptance:family.collection('acceptances').doc(String(version))};
}
export async function getContract(db:Firestore,id:string,v:number){
  const r=contractRefs(db,id,v);
  return db.runTransaction(async tx=>{
    const [administrativeState,logisticsRecord]=await Promise.all([readAdministrativeStatus(db,{kind:'CONTRACT',id,version:v},tx),readLogisticsArchive(db,{kind:'LOGISTICS',id,version:v},tx)]);
    const [snapshot, bs, as, os, docs] = await Promise.all([tx.get(r.draft), tx.get(r.budget), tx.get(r.acceptance), tx.get(operationRef(db,id,v)), tx.get(r.family.collection('documentation').doc(String(v)))]);
    let operation: OperationViewV2 | null = null;
    if (as.exists) {
      if (!bs.exists) reject('Origen operativo inexistente.');
      const budget=bs.data();validateBudgetV2(budget,privateBudgetReferenceId);
      const acceptance=as.data() as BudgetAcceptanceV2;
      // Reuse the existing full origin validation without persisting a draft.
      newContractDraft(budget,acceptance,'read-only',acceptance.acceptedAt);
      const expected=operationFromAcceptance(acceptance);
      if (os.exists) verifyOperation(os.data(),expected);
      if (snapshot.exists && (snapshot.data()!.budgetId!==id || snapshot.data()!.budgetVersion!==v || snapshot.data()!.acceptedOptionId!==acceptance.acceptedOptionId)) reject('Borrador de otra operación.');
      operation={identity:expected,registered:os.exists,budgetState:budget.estado,
        contractState:snapshot.exists?snapshot.data()!.status:'NOT_CREATED',documentationStage:docs.data()?.workflowStage==='DOCUMENTACION'?'DOCUMENTACION':'NOT_AVAILABLE',
        pendingProcesses:['COBRANZA']};
    } else if (os.exists || snapshot.exists) reject('Falta aceptación de origen.');
    const identityReview=bs.exists?await readOperationIdentity(db,tx,id,v):null;
    if(!snapshot.exists)return {administrativeState,logisticsRecord,identityReview,draft:null,budget:bs.data() as BudgetV2,requests:[],submissions:(await tx.get(r.draft.collection("submissions"))).docs.map(doc=>doc.data() as PurchaseMandateSubmission),readiness:null,operation};
    const draft=snapshot.data() as ContractDraftV2;
    const consent=await tx.get(r.draft.collection('conformity').doc('current'));
    const addressHash=paymentAddressHashOrNull(draft.personalData);
    const clientConformity=consent.exists?{required:true,confirmed:clientConformityIsCurrent(draft,consent.data()!),paymentAddressConfirmed:addressHash!==null&&consent.data()!.confirmedPaymentAddressHash===addressHash,proposalCommandId:consent.get('proposalCommandId')??null,evidence:consent.get('evidence')??null,confirmedAt:consent.data()!.confirmedAt??null}:{required:true,confirmed:false,paymentAddressConfirmed:false,confirmedAt:null};
    let readiness:ContractReadyEvidenceV1|null=null;
    if(draft.status==='READY_TO_FORMALIZE'){
      if(!draft.readyEvidenceId)reject('Falta evidencia de revisión.');
      const [b,a,e]=await Promise.all([tx.get(r.budget),tx.get(r.acceptance),tx.get(r.draft.collection('readyReviews').doc(opaque(draft.readyEvidenceId)))]);
      if(!b.exists||!a.exists||!e.exists)reject('Falta origen o evidencia de revisión.');
      readiness=e.data() as ContractReadyEvidenceV1;verifyReadyEvidence(b.data() as BudgetV2,a.data() as BudgetAcceptanceV2,draft,readiness);
    }
    const [requests,submissions]=await Promise.all([tx.get(r.draft.collection('requests')),tx.get(r.draft.collection('submissions'))]);
    return {administrativeState,logisticsRecord,identityReview,draft,budget:bs.data() as BudgetV2,readiness,operation,clientConformity,requests:requests.docs.map(x=>{const {tokenHash:_hash,submissionDigest:_digest,...safe}=x.data();void _hash;void _digest;return safe;}),submissions:submissions.docs.map(x=>x.data() as PurchaseMandateSubmission)};
  });
}
const actionKeys:Record<string,string[]>={SAVE_CONTRACT_EDITOR:['personalData','employmentData','productDetails','contractPlanCuotas','firstInstallmentDueDate','preferredMonthlyDueDay','issuePlace'],OPEN_OR_CREATE:[],RECORD_CLIENT_CONFORMITY:['evidence'],MARK_READY_TO_FORMALIZE:[],RETURN_TO_DRAFT:['reason'],UPDATE_PRODUCT_DETAILS:['productDetails'],UPDATE_PERSONAL_DATA:['personalData'],UPDATE_EMPLOYMENT_DATA:['employmentData'],SET_CONTRACT_PLAN:['contractPlanCuotas'],SET_PAYMENT_DATES:['firstInstallmentDueDate','preferredMonthlyDueDay'],CREATE_CLIENT_DATA_REQUEST:[],REVOKE_CLIENT_DATA_REQUEST:[],APPLY_CLIENT_SUBMISSION:['submissionId']};
export async function contractCommand(db:Firestore,id:string,v:number,input:unknown,actor:string):Promise<{draft:ContractDraftV2;replayed:boolean;requestId?:string;secret?:string}> {
  const raw=input as Record<string,unknown>,action=raw?.action;
  if(typeof action!=='string'||!Object.hasOwn(actionKeys,action))reject('NEW_PROPOSAL_REQUIRED: operación no permitida.');
  const o=exact(input,['action','commandId',...(action==='OPEN_OR_CREATE'?[]:['expectedRevision']),...actionKeys[action],...(action==='SAVE_CONTRACT_EDITOR'&&Object.hasOwn(raw,'loopServices')?['loopServices']:[]),...(action==='RECORD_CLIENT_CONFORMITY'&&Object.hasOwn(raw,'proposalCommandId')?['proposalCommandId']:[])]);
  const cid=opaque(o.commandId),r=contractRefs(db,id,v),command=r.draft.collection('commands').doc(cid),dg=digest({actor,input});
  // Generated outside transaction retries, returned only after a committed first execution.
  const secret=action==='CREATE_CLIENT_DATA_REQUEST'?randomBytes(32).toString('base64url'):null;
  const requestId=randomBytes(18).toString('base64url');
  return db.runTransaction(async tx=>{
    await assertAdministrativeRecordActive(db,tx,{kind:'CONTRACT',id,version:v});
    const [old,cmd,b,a,documentation]=await Promise.all([tx.get(r.draft),tx.get(command),tx.get(r.budget),tx.get(r.acceptance),tx.get(r.family.collection('documentation').doc(String(v)))]);
    // P4 is optional context only; never copied to Draft or changed by contract commands.
    void documentation;
    if(cmd.exists){if(cmd.data()!.digest!==dg)reject('Conflicto de commandId.');return {draft:cmd.data()!.result as ContractDraftV2,replayed:true};}
    if(!b.exists||!a.exists)reject('Primero registrá la aceptación.');
    const budget=b.data();validateBudgetV2(budget,privateBudgetReferenceId);
    const now=new Date().toISOString();
    let d:ContractDraftV2 & {documentEdition?:string; developmentPackageId?:string; pricingSource?:Record<string,unknown>}=old.exists?old.data() as ContractDraftV2:newContractDraft(budget,a.data() as BudgetAcceptanceV2,actor,now);
    if(!old.exists && (localEconomicEnvironment(db) || documentDatabaseProject(db)==='negocio-facil-page')){
      const policy=await tx.get(r.draft.collection('documentPolicy').doc('origin'));
      if(policy.exists){
        if(!['loop-consolidated-v8-catalog-economics','loop-consolidated-v9-modalidades'].includes(String(policy.get('packageId')))||policy.get('acceptanceHash')!==hashAcceptedOrigin(a.data()))reject('Origen documental incompatible.');
        if(!localEconomicEnvironment(db) && (policy.get('packageId')!==v9PackageId || policy.get('documentEdition')!==approvedEdition))reject('Origen documental productivo incompatible.');
        d.developmentPackageId=policy.get('packageId');
        if(policy.get('documentEdition')!==undefined){d.documentEdition=policy.get('documentEdition');editionBinding(d);}
      }
    }
    if(action==='RECORD_CLIENT_CONFORMITY'&&editionBinding(d).documentEdition&&d.commercialPreparation?.loop&&!o.proposalCommandId)reject('Seleccioná la propuesta de la edición aprobada.');
    if(d.schemaVersion!=='CONTRACT_DRAFT_V2'||!['DRAFT','READY_TO_FORMALIZE'].includes(d.status)||d.budgetId!==id||d.budgetVersion!==v)reject();
    if(action!=='OPEN_OR_CREATE'&&(!old.exists||o.expectedRevision!==d.revision))reject('Conflicto de revisión. Recargá el borrador.');
    personalVersion(d.personalDataVersion);
    if(d.status==='READY_TO_FORMALIZE' && !['OPEN_OR_CREATE','RETURN_TO_DRAFT'].includes(action))reject('Volvé explícitamente a borrador antes de editar.');
    if(action==='RETURN_TO_DRAFT' && d.status!=='READY_TO_FORMALIZE')reject('El borrador no tiene una revisión READY vigente.');
    let readyEvidence:ContractReadyEvidenceV1|null=null;
    if(d.status==='READY_TO_FORMALIZE'){
      if(!d.readyEvidenceId)reject('Falta evidencia de revisión.');
      const evidence=await tx.get(r.draft.collection('readyReviews').doc(opaque(d.readyEvidenceId)));
      if(!evidence.exists)reject('Falta evidencia de revisión.');
      readyEvidence=evidence.data() as ContractReadyEvidenceV1;
      verifyReadyEvidence(budget,a.data() as BudgetAcceptanceV2,d,readyEvidence);
    }
    // Owner-authorized policy: credit review is administrative, not an issuance gate.
    // Accepted origin, complete saved data, conformity and READY integrity remain mandatory.
    if(action==='RECORD_CLIENT_CONFORMITY'&&o.proposalCommandId!==undefined){
      const proposal=await tx.get(r.draft.collection('clientProposals').doc(opaque(o.proposalCommandId)));
      if(!proposal.exists||!proposalMatchesDraft(proposal.data()!,d))reject('Las condiciones cambiaron. Prepará y enviá una nueva propuesta para aceptar.');
    }
    const before=structuredClone(d);
    const conformityRef=r.draft.collection('conformity').doc('current');
    const conformity=await tx.get(conformityRef);
    if(action==='MARK_READY_TO_FORMALIZE'&&conformity.exists&&!clientConformityIsCurrent(d,conformity.data()!))reject('Registrá la nueva conformidad del cliente sobre las condiciones y el domicilio vigentes.');
    if(action==='RECORD_CLIENT_CONFORMITY'){
      if(!d.economicTerms||!d.paymentScheduleDraft.length)reject('Primero completá las condiciones y el cronograma.');
      if(typeof o.evidence!=='string'||!o.evidence.trim()||o.evidence.trim().length>500||/[<>\x00-\x1f\x7f]/.test(o.evidence))reject('Indicá una referencia de evidencia válida.');
    }
    const activeRef=d.activeClientDataRequestId?r.draft.collection('requests').doc(opaque(d.activeClientDataRequestId)):null;
    const active=activeRef?await tx.get(activeRef):null;
    let sub:PurchaseMandateSubmission|null=null;
    let subVersion=personalVersion(undefined);
    let subDataOnly=false;
    if(action==='APPLY_CLIENT_SUBMISSION') {
      const snap=await tx.get(r.draft.collection('submissions').doc(opaque(o.submissionId)));
      if(!snap.exists)reject();sub=snap.data() as PurchaseMandateSubmission;
      const req=await tx.get(r.draft.collection('requests').doc(opaque(sub.requestId)));
      if(!req.exists||req.data()!.contractDraftId!==d.contractDraftId||req.data()!.budgetId!==id||req.data()!.budgetVersion!==v||sub.contractDraftId!==d.contractDraftId||sub.submissionId!==o.submissionId)reject();
      subVersion=personalVersion(req.data()!.personalDataVersion);
      subDataOnly=req.data()!.dataScope==='PERSONAL_EMPLOYMENT_ONLY';
      submissionPayload(submissionBody(sub),subVersion,subDataOnly);
      if(personalVersion(sub.personalDataVersion)!==subVersion)reject('Submission incompatible.');
      if(req.get('unifiedDocuments')===true && !snap.get('documentsApplied')){
        if(sub.purchaseMandate?.optionId!==d.acceptedOptionId)reject('El producto autorizado difiere de la opción aceptada.');
        const staged=(await tx.get(snap.ref.collection('intake').doc('documents'))).data() as BudgetDocumentationCaseV2;
        const destination=r.family.collection('documentation').doc(String(v));
        if(staged.events.length){
          let merged=(await tx.get(destination)).data() as BudgetDocumentationCaseV2;
          for(const event of staged.events){
            const file=staged.slots[event.documentType].attachments.find(a=>a.attachmentId===event.attachmentId);
            if(!file)reject('Archivo recibido inconsistente.');
            merged=applyDocumentEvent(merged,event.documentType,event,file);
          }
          tx.set(destination,merged);
        }
        tx.update(snap.ref,{documentsApplied:true});
      }
    }
    if(action==='MARK_READY_TO_FORMALIZE'){
      readyEvidence=buildReadyEvidence(budget,a.data() as BudgetAcceptanceV2,d,actor,now,cid);
      const reviewRef=r.draft.collection('readyReviews').doc(cid);
      if((await tx.get(reviewRef)).exists)reject('La revisión ya existe sin un comando consistente.');
      // Revoke outstanding capability atomically. Received submissions remain untouched.
      if(active?.exists&&active.data()!.status==='ACTIVE')tx.update(activeRef!,{status:'REVOKED',revokedAt:now});
      tx.create(reviewRef,readyEvidence);
      d={...d,status:'READY_TO_FORMALIZE',readyEvidenceId:cid,activeClientDataRequestId:null};
    }
    if(action==='RETURN_TO_DRAFT'){
      if(typeof o.reason!=='string'||!o.reason.trim()||o.reason.trim().length>300||/[<>\x00-\x1f\x7f]/.test(o.reason))reject('Indicá un motivo breve sin datos personales.');
      d={...d,status:'DRAFT',readyEvidenceId:null};
    }
    if(action==='SAVE_CONTRACT_EDITOR'){
      if(typeof o.contractPlanCuotas!=='number')reject();
      if(editionBinding(d).documentEdition && o.contractPlanCuotas<=1)reject('Esta edición requiere una operación financiada.');
      const economicTerms=contractEconomics({...d.acceptedReferenceSnapshot,imagenUrls:[]},Number(o.contractPlanCuotas));
      const firstInstallmentDueDate=calendarDate(o.firstInstallmentDueDate),preferredMonthlyDueDay=dueDay(o.preferredMonthlyDueDay);
      if(editionBinding(d).documentEdition && o.loopServices===undefined && !d.commercialPreparation?.loop)reject(missingMandateServicesMessage(d.acceptedReferenceSnapshot.categoriaLogisticaSnapshot));
      if(d.commercialPreparation?.loop&&o.loopServices===undefined)reject('Recargá el panel para conservar el desglose del nuevo contrato.');
      let commercialPreparation=prepareContractCommercial(economicTerms,o.issuePlace as string);
      if(o.loopServices!==undefined){
        const x=exact(o.loopServices,[...(Object.hasOwn(o.loopServices as object,'cftPolicy')?['cftPolicy']:[]),'category','tariffRevision','otherServicesCents','cftAnnualPercent','cftBasis','supplierTaxId','notePaymentPlace','noteDueDate','acceptanceChannel','proposalSentAt','clientAcceptedAt']);
        if(!isLoopCategory(x.category)||!Number.isSafeInteger(x.tariffRevision))reject('Seleccioná una categoría y tarifas guardadas.');
        const config=parseLoopTariffConfiguration((await tx.get(db.doc(loopTariffsPath))).data()),saved=d.commercialPreparation?.loop;
        let tariff=saved&&saved.category===x.category&&saved.tariffRevision===x.tariffRevision?saved.tariff:config.revision===x.tariffRevision?config.tariffs?.[x.category]:null;
        if(!tariff)reject('Las tarifas cambiaron. Revisá y aplicá las tarifas vigentes.');
        let other=x.otherServicesCents as number;
        const emulator=localEconomicEnvironment(db);
        if(d.developmentPackageId && (emulator || editionBinding(d).documentEdition===approvedEdition)){
          const productId=d.acceptedReferenceSnapshot.referenceId;
          const reuse=!!saved && saved.category===x.category && saved.tariffRevision===x.tariffRevision && !!d.pricingSource;
          if(!reuse){
            if(productId && d.acceptedReferenceSnapshot.source==='EXISTING_REFERENCE'){
              const product=await tx.get(db.collection('productos').doc(productId));
              if(!product.exists || product.get('categoriaLogistica')!==x.category)reject('La categoría no coincide con el producto aceptado.');
            }
            const record=emulator && productId?(await tx.get(db.collection(productTariffRoot).doc(productId))).data() as ProductTariffRevision|undefined:undefined;
            const particular=activeProductTariff(record,x.category);
            if(particular){tariff=particular.tariff;other=particular.extra.cents;}else if(emulator && productId){other=0;}
            d.pricingSource={mode:particular?'PARTICULAR':'GENERAL',productId:productId??null,revision:particular?.revision??0,generalRevision:particular?.generalRevision??config.revision,
              extra:particular?.extra??null,modality:'INSTALLMENTS',category:x.category,tariff};
          }else if(productId)other=saved!.otherServicesCents;
        }
        if(x.acceptanceChannel==='WEB_LINK'&&(d.commercialPreparation?.loop?.acceptanceChannel!=='WEB_LINK'||x.proposalSentAt!==d.commercialPreparation.loop.proposalSentAt||x.clientAcceptedAt!==d.commercialPreparation.loop.clientAcceptedAt))reject('El enlace registra automáticamente las fechas de la aceptación.');
        commercialPreparation=prepareLoopContractCommercial(economicTerms,o.issuePlace as string,{cftPolicy:AUTOMATIC_CFT_POLICY,supplierTaxId:x.supplierTaxId as string,notePaymentPlace:x.notePaymentPlace as string,noteDueDate:x.noteDueDate as string,acceptanceChannel:x.acceptanceChannel as string,proposalSentAt:x.proposalSentAt as string,clientAcceptedAt:x.clientAcceptedAt as string,category:x.category,tariffRevision:(d.pricingSource?.generalRevision??x.tariffRevision) as number,tariff,otherServicesCents:other,cftAnnualPercent:null,cftBasis:''},contractSchedule(economicTerms,firstInstallmentDueDate,preferredMonthlyDueDay));
      }
      d={...d,personalDataVersion:PERSONAL_ADDRESS_VERSION,personalData:dataFields(o.personalData,personalFields),employmentData:dataFields(o.employmentData,employmentFields),productDetails:productDetails(o.productDetails),economicTerms,firstInstallmentDueDate,preferredMonthlyDueDay,paymentScheduleDraft:contractSchedule(economicTerms,firstInstallmentDueDate,preferredMonthlyDueDay),commercialPreparation};
    }
    if(action==='UPDATE_PRODUCT_DETAILS')d={...d,productDetails:productDetails(o.productDetails)};
    if(action==='UPDATE_PERSONAL_DATA')d={...d,personalDataVersion:PERSONAL_ADDRESS_VERSION,personalData:dataFields(o.personalData,personalFields)};
    if(action==='UPDATE_EMPLOYMENT_DATA')d={...d,employmentData:dataFields(o.employmentData,employmentFields)};
    if(['SET_CONTRACT_PLAN','SET_PAYMENT_DATES'].includes(action)&&d.commercialPreparation){const {commercialPreparation:_old,...rest}=d;void _old;d=rest;}
    if(action==='SET_CONTRACT_PLAN') {
      if(typeof o.contractPlanCuotas!=='number')reject();
      d={...d,economicTerms:contractEconomics({...d.acceptedReferenceSnapshot,imagenUrls:[]},o.contractPlanCuotas)};
    }
    if(action==='SET_PAYMENT_DATES') d={...d,firstInstallmentDueDate:o.firstInstallmentDueDate===null?null:calendarDate(o.firstInstallmentDueDate),preferredMonthlyDueDay:o.preferredMonthlyDueDay===null?null:dueDay(o.preferredMonthlyDueDay)};
    if(sub)d={...d,...(subVersion==='LEGACY_SIX'?{}:{personalDataVersion:PERSONAL_ADDRESS_VERSION}),personalData:subVersion==='LEGACY_SIX'?{...d.personalData,...submissionPayload(submissionBody(sub),subVersion,subDataOnly).personalData}:dataFields(sub.personalData,personalFields,true),employmentData:dataFields(sub.employmentData,employmentFields),...(sub.preferredMonthlyDueDay===undefined?{}:{preferredMonthlyDueDay:dueDay(sub.preferredMonthlyDueDay)}),lastClientSubmissionId:sub.submissionId,lastClientSubmissionAppliedAt:now,lastClientSubmissionAppliedBy:actor};
    if(action==='CREATE_CLIENT_DATA_REQUEST') {
      if(active?.exists&&active.data()!.status==='ACTIVE')tx.update(activeRef!,{status:'REVOKED',revokedAt:now});
      const request:ContractClientDataRequestV2 & {dataAuthorizationVersion:string; unifiedDocuments:true}={unifiedDocuments:true,dataAuthorizationVersion:DATA_AUTHORIZATION_VERSION,schemaVersion:'CONTRACT_CLIENT_DATA_REQUEST_V2',dataScope:'PERSONAL_EMPLOYMENT_ONLY',personalDataVersion:PERSONAL_ADDRESS_VERSION,requestId,contractDraftId:d.contractDraftId,budgetId:id,budgetVersion:v,tokenHash:hash(secret!),status:'ACTIVE',createdAt:now,createdBy:actor,expiresAt:new Date(Date.parse(now)+7*86400000).toISOString(),submittedAt:null,revokedAt:null,submissionDigest:null};
      tx.create(r.draft.collection('requests').doc(requestId),request);
      tx.create(db.collection('contractClientDataRequests').doc(requestId),{budgetId:id,version:v});
      d={...d,activeClientDataRequestId:requestId};
    }
    if(action==='REVOKE_CLIENT_DATA_REQUEST') {
      if(active?.exists&&active.data()!.status==='ACTIVE')tx.update(activeRef!,{status:'REVOKED',revokedAt:now});
      d={...d,activeClientDataRequestId:null};
    }
    if(action!=='OPEN_OR_CREATE')d={...d,revision:d.revision+1,updatedAt:now,updatedBy:actor,...(['SET_CONTRACT_PLAN','SET_PAYMENT_DATES','APPLY_CLIENT_SUBMISSION'].includes(action)?{paymentScheduleDraft:d.economicTerms&&d.firstInstallmentDueDate&&d.preferredMonthlyDueDay?contractSchedule(d.economicTerms,d.firstInstallmentDueDate,d.preferredMonthlyDueDay):[]}:{} )};
    if(['UPDATE_PRODUCT_DETAILS','SET_CONTRACT_PLAN','SET_PAYMENT_DATES','APPLY_CLIENT_SUBMISSION'].includes(action)&&clientTermsDigest(before)!==clientTermsDigest(d))tx.set(conformityRef,{termsDigest:clientTermsDigest(d),confirmedDigest:null,changedAt:now,changedBy:actor});
    if(action==='RECORD_CLIENT_CONFORMITY')tx.set(conformityRef,{...conformity.data(),termsDigest:clientTermsDigest(d),confirmedDigest:clientTermsDigest(d),confirmedPaymentAddressHash:paymentAddressHashOrNull(d.personalData),confirmedAt:now,confirmedBy:actor,evidence:(o.evidence as string).trim(),proposalCommandId:o.proposalCommandId??null});
    if(!old.exists||action!=='OPEN_OR_CREATE')tx.set(r.draft,d);
    tx.create(command,{digest:dg,result:d,createdAt:now,by:actor,action});
    if(action!=='OPEN_OR_CREATE')tx.create(r.draft.collection('events').doc(cid),['MARK_READY_TO_FORMALIZE','RETURN_TO_DRAFT'].includes(action)
      ?{action,by:actor,at:now,from:before.status,to:d.status,beforeRevision:before.revision,afterRevision:d.revision,readyEvidenceId:readyEvidence?.commandId??null,...(action==='RETURN_TO_DRAFT'?{reason:(o.reason as string).trim()}: {})}
      :{action,by:actor,at:now,before,after:d,clientSubmissionId:sub?.submissionId??null,...(action==='RECORD_CLIENT_CONFORMITY'?{evidence:(o.evidence as string).trim(),termsDigest:clientTermsDigest(d),paymentAddressHash:paymentAddressHashOrNull(d.personalData),...(o.proposalCommandId?{proposalCommandId:o.proposalCommandId}:{})}:{})});
    return {draft:d,...(secret?{requestId,secret}:{}),replayed:false};
  });
}
export const unavailable='El enlace no está disponible.';
// Durable per-request limiting includes invalid credentials; no IP or token logs.
export async function createQuoteDataRequest(db:Firestore,id:string,version:number,actor:string,direct?:{requestId:string;secret:string;directPlan:number}){
  const refs=contractRefs(db,id,version);
  const requestId=direct?.requestId??randomBytes(18).toString('base64url');
  const secret=direct?.secret??randomBytes(32).toString('base64url');
  if(direct&&(!/^[A-Za-z0-9_-]{1,128}$/.test(requestId)||!/^[A-Za-z0-9_-]{43}$/.test(secret)))reject();
  const current=refs.draft.collection('quoteIntake').doc('current');
  await db.runTransaction(async tx=>{
    const budget=(await tx.get(refs.budget)).data();
    validateBudgetV2(budget,privateBudgetReferenceId);
    if(budget.id!==id||budget.version!==version||budget.estado!=='EMITIDO'||(await tx.get(refs.acceptance)).exists)reject();
    await assertAdministrativeRecordActive(db,tx,{kind:'BUDGET',id});
    await assertAdministrativeRecordActive(db,tx,{kind:'REQUEST',source:budget.sourceCollection,id:budget.solicitudId});
    if(!(await tx.get(db.collection(budget.sourceCollection).doc(budget.solicitudId))).exists)reject();
    const prior=(await tx.get(current)).data();
    const directIntent=(await tx.get(refs.draft.collection('directRequest').doc('intent'))).data();
    const directPlan=direct?.directPlan??directIntent?.plan;
    if(direct){
      if(budget.options.length!==1||!budget.options[0].referenceSnapshot.planesOfrecidos.some(p=>p.cuotas===direct.directPlan))reject();
      const old=await tx.get(refs.draft.collection('requests').doc(requestId));
      if(old.exists){if(old.get('tokenHash')!==hash(secret)||prior?.requestId!==requestId||old.get('status')==='REVOKED'||old.get('status')==='EXPIRED'||Date.parse(old.get('expiresAt'))<=Date.now())reject();return;}
    }
    if(prior){
      const previous=refs.draft.collection('requests').doc(opaque(prior.requestId));
      if((await tx.get(previous)).data()?.status==='ACTIVE')tx.update(previous,{status:'REVOKED',revokedAt:new Date().toISOString()});
    }
    tx.set(current,{requestId});
    tx.create(refs.draft.collection('requests').doc(requestId),{
      schemaVersion:'CONTRACT_CLIENT_DATA_REQUEST_V2',requestId,contractDraftId:refs.draft.id,budgetId:id,budgetVersion:version,
      ...(directPlan?{directConditions:{version:'DIRECT_CONDITIONS_V1',optionId:budget.options[0].optionId,plan:directPlan,amount:budget.options[0].referenceSnapshot.planesOfrecidos.find(p=>p.cuotas===directPlan)!.cuotaEstimada}}:{}),
      dataScope:'PERSONAL_EMPLOYMENT_ONLY',personalDataVersion:PERSONAL_ADDRESS_VERSION,dataAuthorizationVersion:DATA_AUTHORIZATION_VERSION,
      unifiedDocuments:true,tokenHash:hash(secret),status:'ACTIVE',createdAt:new Date().toISOString(),createdBy:actor,
      expiresAt:new Date(Date.now()+7*86400000).toISOString(),submittedAt:null,revokedAt:null,submissionDigest:null,
    });
    tx.create(db.collection('contractClientDataRequests').doc(requestId),{budgetId:id,version,origin:'ISSUED_QUOTE'});
  });
  return {requestId,secret};
}

async function limit(db:Firestore,requestId:string) {
  const ref=db.collection('contractClientDataLimits').doc(`request_${requestId}`),global=db.collection('contractClientDataLimits').doc('global'),now=Date.now();
  await db.runTransaction(async tx=>{
    const [s,g]=await Promise.all([tx.get(ref),tx.get(global)]);
    const next=(data:DocumentData|undefined)=>({start:data&&now-data.start<60000?data.start:now,count:data&&now-data.start<60000?data.count+1:1});
    const local=next(s.data()),all=next(g.data());
    if(local.count>60||all.count>300)reject(unavailable);
    tx.set(ref,local);tx.set(global,all);
  });
}
export async function publicContractData(db:Firestore,requestId:string,token:string,input?:unknown,userAgent='') {
  opaque(requestId);if(!/^[A-Za-z0-9_-]{43}$/.test(token))reject(unavailable);
  await limit(db,requestId);
  const index=await db.collection('contractClientDataRequests').doc(requestId).get();if(!index.exists)reject(unavailable);
  const refs=contractRefs(db,index.data()!.budgetId,index.data()!.version),rr=refs.draft.collection('requests').doc(requestId);
  return db.runTransaction(async tx=>{
    await assertAdministrativeRecordActive(db,tx,{kind:'CONTRACT',id:index.data()!.budgetId,version:index.data()!.version});
    const [rs,ds]=await Promise.all([tx.get(rr),tx.get(refs.draft)]);const quote=index.data()!.origin==='ISSUED_QUOTE';
    if(!rs.exists||(!quote&&!ds.exists))reject(unavailable);
    const budget=(await tx.get(refs.budget)).data() as BudgetV2|undefined;
    if(!budget||budget.id!==index.data()!.budgetId||budget.version!==index.data()!.version)reject(unavailable);
    if(quote){
      await assertAdministrativeRecordActive(db,tx,{kind:'BUDGET',id:budget.id});
      await assertAdministrativeRecordActive(db,tx,{kind:'REQUEST',source:budget.sourceCollection,id:budget.solicitudId});
      if((await tx.get(refs.acceptance)).exists||budget.estado!=='EMITIDO'||(await tx.get(refs.draft.collection('quoteIntake').doc('current'))).data()?.requestId!==requestId)reject(unavailable);
    }
    const r=rs.data() as ContractClientDataRequestV2,d=ds.data() as ContractDraftV2;
    const actual=Buffer.from(hash(token),'hex'),expected=Buffer.from(r.tokenHash,'hex');
    if(actual.length!==expected.length||!timingSafeEqual(actual,expected)||(!quote&&d.status!=='DRAFT')||Date.parse(r.expiresAt)<=Date.now()||r.status==='REVOKED'||r.status==='EXPIRED')reject(unavailable);
    const options=budget.options.filter(option=>quote||option.optionId===d.acceptedOptionId).map(option=>({id:option.optionId,product:option.referenceSnapshot.nombre}));
    if(input===undefined){if(r.status!=='ACTIVE')reject(unavailable);return {available:true,...(rs.get('directConditions')?{directConditions:rs.get('directConditions')}:{}),...(rs.get('unifiedDocuments')===true?{unifiedDocuments:true}:{}),mandateOptions:options,...(quote?{products:budget.options.map(option=>option.referenceSnapshot.nombre)}:{}),personalDataVersion:personalVersion(r.personalDataVersion),...(r.dataScope==='PERSONAL_EMPLOYMENT_ONLY'?{dataScope:r.dataScope}:{})};}
    const version=personalVersion(r.personalDataVersion);
    let fields:unknown=input;
    const directConditions=rs.get('directConditions');
    if(directConditions){
      if(!fields||typeof fields!=='object'||!('directConditions' in fields))reject('Confirmá las condiciones mostradas.');
      const {directConditions:confirmation,...rest}=fields;
      const ack=exact(confirmation,['version','accepted']);
      if(ack.version!==directConditions.version||ack.accepted!==true)reject('Confirmá las condiciones mostradas.');
      fields=rest;
    }
    let selected:typeof options[number]|undefined;
    if(fields && typeof fields==='object' && 'purchaseMandate' in fields){
      const {purchaseMandate,...rest}=fields;
      const choice=exact(purchaseMandate,['accepted','version','optionId']);
      selected=options.find(option=>option.id===choice.optionId);
      if(!selected||choice.accepted!==true||choice.version!==purchaseMandateVersion)reject('Aceptá el mandato del producto seleccionado.');
      fields=rest;
    }
    if(!selected && r.status!=='SUBMITTED')reject('Falta la autorización de compra.');
    let monthlyIncome:string|undefined;
    if(quote&&fields&&typeof fields==='object'&&'monthlyIncome' in fields){
      const {monthlyIncome:value,...rest}=fields;
      if(typeof value!=='string'||!/^\d{1,12}([.,]\d{1,2})?$/.test(value))reject('Revisá los ingresos mensuales.');
      monthlyIncome=value;
      fields=rest;
    }
    const authorization=dataAuthorizationPayload(fields,rs.data()!.dataAuthorizationVersion!==undefined);
    const p=submissionPayload(authorization.payload,version,r.dataScope==='PERSONAL_EMPLOYMENT_ONLY'),dataDigest=authorization.authorized?digest({data:p,...(monthlyIncome?{monthlyIncome}:{}),dataAuthorizationVersion:DATA_AUTHORIZATION_VERSION}):digest(p);
    const dg=selected?digest({dataDigest,optionId:selected.id,version:purchaseMandateVersion}):dataDigest;
    const number='MC-'+requestId;
    if(r.status==='SUBMITTED'){if(r.submissionDigest===dg)return {received:true,...(selected?{mandateNumber:number}:{})};reject(unavailable);}
    if(r.status!=='ACTIVE'||(!quote&&d.activeClientDataRequestId!==requestId))reject(unavailable);

    const clientName=String(budget.clienteSnapshot.nombre||'El cliente').slice(0,200);
    const s:PurchaseMandateSubmission={schemaVersion:'CLIENT_DATA_SUBMISSION_V2',...(version==='LEGACY_SIX'?{}:{personalDataVersion:version}),submissionId:requestId,requestId,contractDraftId:refs.draft.id,submittedAt:new Date().toISOString(),...p,...(directConditions?{directConditions:{...directConditions,accepted:true,acceptedAt:new Date().toISOString()}}:{}),...(monthlyIncome?{monthlyIncome}:{}),...(authorization.authorized?{dataAuthorization:{version:DATA_AUTHORIZATION_VERSION,text:DATA_AUTHORIZATION_TEXT,accepted:true,acceptedAt:new Date().toISOString(),source:'client-data-link'}}:{})};
    if(!selected)reject('Falta el producto autorizado.');
    s.purchaseMandate={number,version:purchaseMandateVersion,text:purchaseMandateText(selected.product),acceptedAt:s.submittedAt,
      budgetId:budget.id,budgetVersion:budget.version,sourceCollection:budget.sourceCollection,solicitudId:budget.solicitudId,
      optionId:selected.id,product:selected.product,fullName:p.personalData.fullName,dni:p.personalData.dni,userAgent:userAgent.slice(0,512)};
    const submissionRef=refs.draft.collection('submissions').doc(requestId);
    if(rs.get('unifiedDocuments')===true){
      const slot=(type:DocumentType):DocumentationSlot=>({type,required:false,status:'SIN_CARGAR',attachments:[],observation:null,observedAt:null,observedBy:null});
      const intake:BudgetDocumentationCaseV2={schemaVersion:'BUDGET_DOCUMENTATION_CASE_V2',workflowStage:'DOCUMENTACION',budgetId:budget.id,budgetVersion:budget.version,acceptedOptionId:selected.id,createdAt:s.submittedAt,updatedAt:s.submittedAt,createdBy:'CLIENT_LINK',events:[],
        slots:{DNI_FRONT:slot('DNI_FRONT'),DNI_BACK:slot('DNI_BACK'),ADDRESS_PROOF:slot('ADDRESS_PROOF'),PAYSLIP:slot('PAYSLIP')}};
      tx.create(submissionRef.collection('intake').doc('documents'),intake);
    }
    tx.create(submissionRef,s);tx.update(rr,{status:'SUBMITTED',submittedAt:s.submittedAt,submissionDigest:dg});
    // Atomic with receipt: retries return above and never recreate or unread an existing alert.
    tx.create(db.collection('alertas_admin').doc(`client_data_${requestId}`),{
      schemaVersion:'CLIENT_DATA_RECEIVED_ALERT_V1',tipo:'DATOS_CLIENTE_RECIBIDOS',...(quote?{origin:'ISSUED_QUOTE'}:{}),
      mensaje:`${clientName} completó sus datos personales. Revisalos para continuar con la operación.`,
      fechaCreacion:FieldValue.serverTimestamp(),leida:false,
      budgetId:budget.id,budgetVersion:budget.version,
      sourceCollection:budget.sourceCollection,solicitudId:budget.solicitudId,submissionId:requestId,
    });
    // Deliberately no Draft update on receipt.
    return {received:true,mandateNumber:number};
  });
}
