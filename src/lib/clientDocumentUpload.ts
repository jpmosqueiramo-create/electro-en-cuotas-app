import {createHash, randomBytes} from 'node:crypto';
import type {Firestore, Transaction} from 'firebase-admin/firestore';
import type {Bucket} from '@google-cloud/storage';
import {creditReviewInTransaction} from './creditReviewV2Server';
import {contractRefs} from './contractV2Server';
import {assertAdministrativeRecordActive} from './adminRecordRemovalServer';
import {identity, type DocumentType} from './budgetAcceptanceV2';
import {uploadBudgetDocument} from './budgetDocumentationStorage';

const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const unavailable=()=>new Error('El enlace no está disponible. Pedí uno nuevo a administración.');
async function pending(db:Firestore,tx:Transaction,id:string,v:number){
  const refs=contractRefs(db,id,v);
  const draft=await tx.get(refs.draft);
  const submission=draft.get('lastClientSubmissionId');
  if(!submission)throw Error('Primero revisá y aplicá los datos del cliente.');
  const budget=await tx.get(refs.budget);
  await assertAdministrativeRecordActive(db,tx,{kind:'CONTRACT',id,version:v});
  await assertAdministrativeRecordActive(db,tx,{kind:'BUDGET',id});
  await assertAdministrativeRecordActive(db,tx,{kind:'REQUEST',source:budget.get('sourceCollection'),id:budget.get('solicitudId')});
  const view=await creditReviewInTransaction(db,tx,id,v);
  if(view.identityMismatch||view.identityReview.requiresClarification)throw Error('Revisá la identidad antes de solicitar documentación.');
  const types=view.documents.filter(d=>d.required&&d.status!=='VERIFIED'&&(!d.choices.length||d.choices.at(-1)?.id===d.attachmentId)).map(d=>d.type);
  return {types,submission,identityHash:hash(JSON.stringify(draft.get('personalData')))};
}
export async function createDocumentLink(db:Firestore,id:string,v:number,actor:string){
  identity(id,v);
  const secret=randomBytes(32).toString('base64url');
  const ref=contractRefs(db,id,v).draft.collection('documentLinks').doc('current');
  return db.runTransaction(async tx=>{
    const scope=await pending(db,tx,id,v);
    if(!scope.types.length)throw Error('No hay documentación obligatoria pendiente de carga.');
    const expires=Date.now()+7*86400000;
    tx.set(ref,{...scope,secretHash:hash(secret),received:{},createdBy:actor,expires});
    return {secret,types:scope.types,expires};
  });
}
export async function inspectDocumentLink(db:Firestore,tx:Transaction,id:string,v:number,secret:string){
  identity(id,v);
  if(!/^[A-Za-z0-9_-]{43}$/.test(secret))throw unavailable();
  const ref=contractRefs(db,id,v).draft.collection('documentLinks').doc('current');
  const record=(await tx.get(ref)).data();
  if(!record||record.secretHash!==hash(secret)||record.expires<=Date.now())throw unavailable();
  const scope=await pending(db,tx,id,v);
  if(record.submission!==scope.submission||record.identityHash!==scope.identityHash)throw unavailable();
  const types=scope.types.filter(type=>record.types.includes(type)&&!record.received[type]);
  return {types,ref,received:record.received};
}
export async function receiveClientFile(db:Firestore,bucket:Bucket,id:string,v:number,secret:string,type:DocumentType,name:string,mime:string,bytes:Buffer){
  const commandId='client_'+hash(secret+':'+type);
  await uploadBudgetDocument(db,bucket,id,v,type,{commandId,originalName:name,mimeType:mime},bytes,'CLIENT_LINK',async(tx,attachment)=>{
    const state=await inspectDocumentLink(db,tx,id,v,secret);
    if(!state.types.includes(type)&&!state.received[type])throw unavailable();
    if(attachment)tx.update(state.ref,{['received.'+type]:attachment.attachmentId});
  });
}
