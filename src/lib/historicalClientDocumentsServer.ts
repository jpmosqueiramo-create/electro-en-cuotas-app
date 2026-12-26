import {createHash} from 'node:crypto';
import type {Firestore} from 'firebase-admin/firestore';
import type {Bucket} from '@google-cloud/storage';
import {historicalId,HISTORICAL_SALES_VERSION} from './historicalSales';
import {searchHistoricalClients,resolveHistoricalClient,ClientLookupError} from './historicalClientLookupServer';
import {type ClientCandidate,type ClientCursor} from './historicalClientLookup';
import {historicalDocumentDni,type HistoricalDocumentGroup,type HistoricalDocumentSource} from './historicalClientDocuments';
import {intakeDocumentTypes,type IntakeDocumentType} from './independentNoteIntake';
import {downloadNoteIntake} from './independentNoteIntakeServer';
import {ALLOWED_MIME_TYPES,MAX_ATTACHMENT_SIZE_BYTES,storagePath,type BudgetAttachment} from './budgetAcceptanceV2';
import {downloadBudgetDocument,validateDocumentBytes} from './budgetDocumentationStorage';
import {readAdministrativeStatus} from './adminRecordRemovalServer';
const sources=['independent_note_intakes','contractClientDataRequests'];
const unavailable=()=>new ClientLookupError('Documentación no disponible o identidad no coincidente. Actualizá la venta y volvé a buscar.',409);
async function saleIdentity(db:Firestore,saleId:unknown,revision:unknown){const sale=await db.collection('ventas_anteriores_v1').doc(historicalId(saleId)).get();if(sale.get('schemaVersion')!==HISTORICAL_SALES_VERSION||sale.get('revision')!==revision)throw unavailable();const dni=historicalDocumentDni(sale.get('clientDocument'));if(!dni)throw new ClientLookupError('Primero completá un DNI válido en los datos del cliente de esta venta.');return dni;}
async function files(db:Firestore,c:ClientCandidate){
 if(c.source==='independent_note_intakes'){const docs=await db.collection(c.source).doc(c.id).collection('documents').get();return {documents:docs.docs.filter(d=>intakeDocumentTypes.includes(d.id as IntakeDocumentType)&&d.get('state')==='COMMITTED').map(d=>({type:d.id as IntakeDocumentType,id:d.id,uploadedAt:typeof d.get('committedAt')==='string'?d.get('committedAt'):''})),attachments:[] as BudgetAttachment[],applied:false,budgetId:'',version:0};}
 const index=await db.collection('contractClientDataRequests').doc(c.id).get(),budgetId=index.get('budgetId'),version=index.get('version');
 const base=db.doc(`presupuestos_v2/${budgetId}/contracts/v${version}`),submission=await base.collection('submissions').doc(c.id).get();
 const budget=await db.doc(`presupuestos_v2/${budgetId}`).get();
 if(!['solicitudes','solicitudes_cuenta'].includes(budget.get('sourceCollection'))||typeof budget.get('solicitudId')!=='string')throw unavailable();
 const requestState=await readAdministrativeStatus(db,{kind:'REQUEST',source:budget.get('sourceCollection'),id:budget.get('solicitudId')});if(requestState&&requestState.state!=='ACTIVE')throw unavailable();
 const applied=submission.get('documentsApplied')===true;
 if(applied){const draft=await base.get();if(draft.get('lastClientSubmissionId')!==c.id||historicalDocumentDni(draft.get('personalData.dni'))!==historicalDocumentDni(c.clientDocument))throw unavailable();}
 const doc=await (applied?db.doc(`presupuestos_v2/${budgetId}/documentation/${version}`):base.collection('submissions').doc(c.id).collection('intake').doc('documents')).get();
 if(!doc.exists)return {documents:[],attachments:[],applied,budgetId,version};
 if(doc.get('schemaVersion')!=='BUDGET_DOCUMENTATION_CASE_V2'||doc.get('budgetId')!==budgetId||doc.get('budgetVersion')!==version)throw unavailable();
 const attachments:BudgetAttachment[]=[],documents:HistoricalDocumentGroup['documents']=[];
 for(const type of intakeDocumentTypes){const commandId='intake_'+createHash('sha256').update(c.id+':'+type).digest('hex');const expectedId='att_'+createHash('sha256').update(JSON.stringify([budgetId,version,type,commandId])).digest('hex');const list=doc.get(`slots.${type}.attachments`);if(!Array.isArray(list))continue;for(const a of list){if(!a||a.attachmentId!==expectedId||!/^att_[a-f0-9]{64}$/.test(a.attachmentId)||a.storagePath!==storagePath(budgetId,version,type,a.attachmentId)||!ALLOWED_MIME_TYPES.includes(a.mimeType)||!Number.isSafeInteger(a.size)||a.size<1||a.size>MAX_ATTACHMENT_SIZE_BYTES||!/^[a-f0-9]{64}$/.test(a.sha256))continue;attachments.push(a);documents.push({type,id:a.attachmentId,uploadedAt:typeof a.uploadedAt==='string'?a.uploadedAt:''});}}
 return {documents,attachments,applied,budgetId,version};
}
export async function listHistoricalClientDocuments(db:Firestore,saleId:unknown,revision:unknown,cursor:unknown){
 const dni=await saleIdentity(db,saleId,revision);
 if(cursor!==null&&cursor!==undefined&&(typeof cursor!=='object'||Array.isArray(cursor)))throw unavailable();
 const page=await searchHistoricalClients(db,dni,{...(cursor as ClientCursor??{}),solicitudes:null,solicitudes_cuenta:null,ventas_anteriores_v1:null,independent_promissory_notes:null});
 const items:HistoricalDocumentGroup[]=[];
 for(const c of page.items){if(!sources.includes(c.source)||historicalDocumentDni(c.clientDocument)!==dni)continue;const f=await files(db,c);if(f.documents.length)items.push({source:c.source as HistoricalDocumentSource,id:c.id,revision:c.revision,name:c.clientName,documents:f.documents});}
 await saleIdentity(db,saleId,revision);return {items,nextCursor:page.nextCursor};
}
export async function downloadHistoricalClientDocument(db:Firestore,bucket:Bucket,input:{saleId:unknown;revision:unknown;source:unknown;id:unknown;sourceRevision:unknown;type:unknown;fileId:unknown}){
 const dni=await saleIdentity(db,input.saleId,input.revision);if(!sources.includes(String(input.source))||!intakeDocumentTypes.includes(input.type as IntakeDocumentType))throw unavailable();
 const c=await resolveHistoricalClient(db,input.source,input.id,input.sourceRevision);if(historicalDocumentDni(c.clientDocument)!==dni)throw unavailable();
 const f=await files(db,c),entry=f.documents.find(d=>d.type===input.type&&d.id===input.fileId);if(!entry)throw unavailable();
 let file:{bytes:Buffer;mime:string};
 if(c.source==='independent_note_intakes')file=await downloadNoteIntake(db,bucket,c.id,entry.type);
 else if(f.applied){const d=await downloadBudgetDocument(db,bucket,f.budgetId,f.version,entry.type,entry.id);file={bytes:d.bytes,mime:d.attachment.mimeType};}
 else{const a=f.attachments.find(a=>a.attachmentId===entry.id)!;const bytes=(await bucket.file(a.storagePath).download())[0];if(bytes.length!==a.size||createHash('sha256').update(bytes).digest('hex')!==a.sha256)throw unavailable();validateDocumentBytes(bytes,a.mimeType);file={bytes,mime:a.mimeType};}
 await saleIdentity(db,input.saleId,input.revision);await resolveHistoricalClient(db,input.source,input.id,input.sourceRevision);return file;
}
