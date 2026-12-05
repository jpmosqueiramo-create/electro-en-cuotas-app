import {createHash,timingSafeEqual} from 'node:crypto';
import type {Firestore,Transaction} from 'firebase-admin/firestore';
import type {Bucket} from '@google-cloud/storage';
import {contractRefs} from './contractV2Server';
import {loadDocumentation,caseRefs} from './budgetAcceptanceV2Server';
import {uploadBudgetDocument} from './budgetDocumentationStorage';
import {assertAdministrativeRecordActive} from './adminRecordRemovalServer';
import {requiredDocuments} from './creditReviewV2';
import type {BudgetDocumentationCaseV2,DocumentType} from './budgetAcceptanceV2';

function denied():never {throw Error('Enlace no disponible.');}

export async function intakeDocuments(db:Firestore,tx:Transaction,requestId:string,secret:string){
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(requestId)||!/^[a-zA-Z0-9_-]{43}$/.test(secret))denied();
  const index=(await tx.get(db.collection('contractClientDataRequests').doc(requestId))).data();
  if(!index)denied();
  const {budgetId,version}=index, refs=contractRefs(db,budgetId,version);
  const request=(await tx.get(refs.draft.collection('requests').doc(requestId))).data();
  const digest=createHash('sha256').update(secret).digest();
  if(!request?.unifiedDocuments||request.status!=='SUBMITTED'||!(Date.parse(request.expiresAt)>Date.now()))denied();
  const expected=Buffer.from(request.tokenHash,'hex');
  if(expected.length!==digest.length||!timingSafeEqual(expected,digest))denied();
  const submission=refs.draft.collection('submissions').doc(requestId);
  const data=(await tx.get(submission)).data(),mandate=data?.purchaseMandate;
  const budget=(await tx.get(refs.budget)).data(),draft=(await tx.get(refs.draft)).data();
  if(!budget||!mandate||mandate.budgetId!==budgetId||mandate.budgetVersion!==version||
     mandate.sourceCollection!==budget.sourceCollection||mandate.solicitudId!==budget.solicitudId||
     (draft && (draft.status!=='DRAFT'||draft.acceptedOptionId!==mandate.optionId)))denied();
  if(index.origin==='ISSUED_QUOTE'){
    if((await tx.get(refs.draft.collection('quoteIntake').doc('current'))).get('requestId')!==requestId||draft?.activeClientDataRequestId)denied();
    const acceptance=await tx.get(refs.acceptance);
    if(acceptance.exists&&acceptance.get('acceptedOptionId')!==mandate.optionId)denied();
  }else if(draft?.activeClientDataRequestId!==requestId)denied();
  await assertAdministrativeRecordActive(db,tx,{kind:'REQUEST',source:budget.sourceCollection,id:budget.solicitudId});
  await assertAdministrativeRecordActive(db,tx,{kind:'BUDGET',id:budgetId});
  await assertAdministrativeRecordActive(db,tx,{kind:'CONTRACT',id:budgetId,version});
  const applied=data?.documentsApplied===true;
  if(applied&&draft?.lastClientSubmissionId!==requestId)denied();
  const ref=applied?caseRefs(db,budgetId,version).documentation:submission.collection('intake').doc('documents');
  const documentation=applied?(await loadDocumentation(db,budgetId,version,tx)).documentation:(await tx.get(ref)).data() as BudgetDocumentationCaseV2;
  if(!documentation||documentation.acceptedOptionId!==mandate.optionId)denied();
  const types=requiredDocuments.filter(type=>!documentation.slots[type].attachments.length&&!data?.receivedDocuments?.[type]);
  return {ref,documentation,types,submission,budgetId,version,received:data?.receivedDocuments??{},mandateNumber:mandate.number,expiresAt:request.expiresAt};
}

export async function uploadIntakeDocument(db:Firestore,bucket:Bucket,requestId:string,secret:string,type:DocumentType,name:string,mime:string,bytes:Buffer){
  const check=(tx:Transaction)=>intakeDocuments(db,tx,requestId,secret);
  const state=await db.runTransaction(check);
  const commandId='intake_'+createHash('sha256').update(requestId+':'+type).digest('hex');
  await uploadBudgetDocument(db,bucket,state.budgetId,state.version,type,{commandId,originalName:name,mimeType:mime},bytes,'CLIENT_LINK',async(tx,file)=>{
    const current=await check(tx);
    if(!current.types.includes(type)&&!current.received[type])denied();
    if(file)tx.update(current.submission,{['receivedDocuments.'+type]:file.originalName});
  },check);
}
