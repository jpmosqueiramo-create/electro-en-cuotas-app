import {createHash,timingSafeEqual} from 'node:crypto';
import {FieldValue,type Firestore,type DocumentData,type Transaction} from 'firebase-admin/firestore';
import type {Bucket} from '@google-cloud/storage';
import {activePortalAffiliate,type PortalIdentity} from './legacyPortalServer';
import {noteId} from './independentNoteHistoryServer';
import {validateDocumentBytes} from './budgetDocumentationStorage';
import {intakeAlertType,intakeAlertSchema,IntakeError,intakeDocumentTypes,parseIntakePersonal,type IntakeDocumentType,type IntakeSummary,type IntakeDetails} from './independentNoteIntake';
export const intakeCollection='independent_note_intakes';
export const intakeStoragePrefix='independent-note-intakes';
const digest=(x:string|Buffer)=>createHash('sha256').update(x).digest('hex');
export function intakeId(id:unknown){try{return noteId(id);}catch{throw new IntakeError('Enlace no disponible.',404);}}
function secret(s:unknown):asserts s is string{if(typeof s!=='string'||!/^[-_a-zA-Z0-9]{43}$/.test(s))throw new IntakeError('Enlace no disponible.',404);}
export function intakeType(t:unknown):IntakeDocumentType{if(!intakeDocumentTypes.includes(t as IntakeDocumentType))throw new IntakeError('Documento inválido.');return t as IntakeDocumentType;}
const ref=(db:Firestore,id:unknown)=>db.collection(intakeCollection).doc(intakeId(id));
function available(data:DocumentData|undefined,token:string){secret(token);const hash=Buffer.from(digest(token),'hex'),expected=Buffer.from(data?.tokenHash??'','hex');if(!data||expected.length!==hash.length||!timingSafeEqual(hash,expected)||data.status==='REVOKED'||Date.parse(data.expiresAt)<=Date.now())throw new IntakeError('Enlace vencido, revocado o no disponible.',404);return data;}
const summary=(id:string,d:DocumentData):IntakeSummary=>({id,createdAt:d.createdAt,expiresAt:d.expiresAt,status:d.status,expired:Date.parse(d.expiresAt)<=Date.now(),name:d.personal?.name??null,dni:d.personal?.dni??null,reviewedAt:typeof d.reviewedAt==='string'?d.reviewedAt:null});
export async function createNoteIntake(db:Firestore,id:unknown,token:unknown,actor:string,affiliate?:PortalIdentity){secret(token);const r=ref(db,id);return db.runTransaction(async tx=>{const profile=affiliate?await activePortalAffiliate(db,affiliate,tx):null;const old=await tx.get(r);if(old.exists){if(old.get('tokenHash')!==digest(token)||old.get('createdBy')!==actor||(affiliate&&old.get('affiliateUid')!==affiliate.uid))throw new IntakeError('La confirmación ya corresponde a otro enlace.',409);return summary(r.id,old.data()!);}const now=Date.now(),data={schemaVersion:1,createdAt:new Date(now).toISOString(),expiresAt:new Date(now+7*86400000).toISOString(),createdBy:actor,tokenHash:digest(token),status:'ACTIVE',personal:null,...(profile?{origin:'AFFILIATE',affiliateUid:profile.uid,affiliateId:profile.id}:{origin:'ADMIN'})};tx.create(r,data);return summary(r.id,data);});}
export async function listNoteIntakes(db:Firestore,cursor:unknown=null){let q=db.collection(intakeCollection).orderBy('createdAt','desc');if(cursor!==null){const previous=await ref(db,cursor).get();if(!previous.exists)throw new IntakeError('Página inválida.');q=q.startAfter(previous);}const docs=await q.limit(21).get(),page=docs.docs.slice(0,20);return {items:page.map(d=>summary(d.id,d.data())),nextCursor:docs.size>20?page.at(-1)!.id:null};}
export async function revokeNoteIntake(db:Firestore,id:unknown,actor:string){const r=ref(db,id);await db.runTransaction(async tx=>{const d=await tx.get(r);if(!d.exists)throw new IntakeError('Solicitud no disponible.',404);if(d.get('status')!=='REVOKED')tx.update(r,{status:'REVOKED',revokedAt:new Date().toISOString(),revokedBy:actor});});return {revoked:true};}
export async function readNoteIntake(db:Firestore,id:unknown):Promise<IntakeDetails>{const r=ref(db,id),d=await r.get();if(!d.exists)throw new IntakeError('Solicitud no disponible.',404);const docs=await r.collection('documents').get();return {...summary(r.id,d.data()!),personal:d.get('personal'),documents:docs.docs.filter(v=>v.get('state')==='COMMITTED').map(v=>intakeType(v.id))};}
async function authorized(db:Firestore,tx:Transaction,id:string,token:string){return available((await tx.get(ref(db,id))).data(),token);}
export async function publicIntakeStatus(db:Firestore,id:unknown,token:string){const r=ref(db,id);secret(token);return db.runTransaction(async tx=>{const data=await authorized(db,tx,r.id,token);const docs=await tx.get(r.collection('documents'));const now=Date.now(),start=data.rateStart&&now-data.rateStart<60000?data.rateStart:now,count=start===data.rateStart?(data.rateCount??0)+1:1;if(count>40)throw new IntakeError('Esperá un minuto antes de volver a intentar.',429);tx.update(r,{rateStart:start,rateCount:count});return {status:data.status,expiresAt:data.expiresAt,documents:docs.docs.filter(v=>v.get('state')==='COMMITTED').map(v=>intakeType(v.id))};});}
export async function submitNoteIntake(db:Firestore,id:unknown,token:string,input:unknown){
 const personal=parseIntakePersonal(input),r=ref(db,id),hash=digest(JSON.stringify(personal));
 return db.runTransaction(async tx=>{
  const data=await authorized(db,tx,r.id,token);
  if(data.status==='SUBMITTED'){
   if(data.submissionHash!==hash)throw new IntakeError('Los datos ya fueron enviados. Pedí un nuevo enlace para corregirlos.',409);
   return {submitted:true}; // Replays must not recreate or mark an existing alert unread.
  }
  const docs=await Promise.all(intakeDocumentTypes.map(t=>tx.get(r.collection('documents').doc(t))));
  if(docs.some(d=>d.get('state')!=='COMMITTED'))throw new IntakeError('Cargá DNI frente, DNI dorso y comprobante de servicio.');
  tx.update(r,{personal,status:'SUBMITTED',consentVersion:'DATA_DOCUMENT_REVIEW_V1',submittedAt:new Date().toISOString(),submissionHash:hash});
  // Atomically commit the receipt and its single notification. No separate delivery can be lost.
  tx.create(db.collection('alertas_admin').doc('independent_note_intake_'+r.id),{
   schemaVersion:intakeAlertSchema,tipo:intakeAlertType,intakeId:r.id,
   mensaje:`${personal.name} envió sus datos personales, DNI frente y dorso y comprobante de servicio. Pendiente de revisión en Documentación.`,
   fechaCreacion:FieldValue.serverTimestamp(),leida:false,
  });
  return {submitted:true};
 });
}
/** Immutable per-slot uploads. A durable reservation permits recovery after any lost response. */
export async function uploadNoteIntake(db:Firestore,bucket:Bucket,id:unknown,token:string,rawType:unknown,mime:string,bytes:Buffer){
 const r=ref(db,id),type=intakeType(rawType);validateDocumentBytes(bytes,mime);const hash=digest(bytes),slot=r.collection('documents').doc(type),path=`${intakeStoragePrefix}/${r.id}/${type}`;
 const replay=await db.runTransaction(async tx=>{const data=await authorized(db,tx,r.id,token),old=await tx.get(slot);if(old.exists&&old.get('sha256')!==hash)throw new IntakeError('Este documento ya tiene otra carga. Solicitá un nuevo enlace para corregirlo.',409);if(old.get('state')==='COMMITTED')return true;if(data.status!=='ACTIVE')throw new IntakeError('La solicitud ya fue enviada.',409);if(!old.exists)tx.create(slot,{state:'RESERVED',sha256:hash,mime,size:bytes.length,path,reservedAt:new Date().toISOString()});return false;});
 if(replay)return {uploaded:true};
 const file=bucket.file(path);
 try{await file.save(bytes,{resumable:false,preconditionOpts:{ifGenerationMatch:0},metadata:{contentType:mime,cacheControl:'private, no-store',metadata:{sha256:hash}}});}
 catch(error){if(Number((error as {code?:number}).code)!==412)throw new IntakeError('No se confirmó la carga. Reintentá el mismo archivo.',503);const existing=(await file.download())[0];if(digest(existing)!==hash)throw new IntakeError('Archivo inconsistente; requiere revisión administrativa.',409);}
 await db.runTransaction(async tx=>{const data=await authorized(db,tx,r.id,token),old=await tx.get(slot);if(old.get('state')==='COMMITTED'&&old.get('sha256')===hash)return;if(data.status!=='ACTIVE'||old.get('sha256')!==hash)throw new IntakeError('Enlace no disponible.',409);tx.update(slot,{state:'COMMITTED',uploadedAt:new Date().toISOString()});});
 return {uploaded:true};
}
export async function downloadNoteIntake(db:Firestore,bucket:Bucket,id:unknown,rawType:unknown){const r=ref(db,id),type=intakeType(rawType);if(!(await r.get()).exists)throw new IntakeError('Solicitud no disponible.',404);const d=(await r.collection('documents').doc(type).get()).data(),path=`${intakeStoragePrefix}/${r.id}/${type}`;if(d?.state!=='COMMITTED'||d.path!==path)throw new IntakeError('Archivo no disponible.',404);const bytes=(await bucket.file(path).download())[0];if(bytes.length!==d.size||digest(bytes)!==d.sha256)throw new IntakeError('No se pudo verificar el archivo.',500);validateDocumentBytes(bytes,d.mime);return {bytes,mime:d.mime as string};}

/** Only an explicit administrative review is recorded; opening a document is not review. */
export async function markNoteIntakeReviewed(db:Firestore,id:unknown,actor:string){
 const r=ref(db,id);
 await db.runTransaction(async tx=>{const doc=await tx.get(r);if(doc.get('status')!=='SUBMITTED')throw new IntakeError('Solo se pueden revisar solicitudes recibidas.',409);if(!doc.get('reviewedAt'))tx.update(r,{reviewedAt:new Date().toISOString(),reviewedBy:actor});});
 return readNoteIntake(db,r.id);
}
/** Bounded, resumable reconciliation. Transactions preserve existing/read alerts and review races. */
export async function recoverNoteIntakeAlerts(db:Firestore,cursor:unknown=null){
 let q=db.collection(intakeCollection).orderBy('__name__');if(cursor!==null)q=q.startAfter(intakeId(cursor));
 const page=await q.limit(50).get();let created=0;
 for(const row of page.docs){
  created+=await db.runTransaction(async tx=>{
   const d=await tx.get(row.ref),a=db.collection('alertas_admin').doc('independent_note_intake_'+row.id),old=await tx.get(a);
   if(old.exists||d.get('status')!=='SUBMITTED'||d.get('reviewedAt'))return 0;
   let personal;try{personal=parseIntakePersonal(d.get('personal'));}catch{return 0;}
   const docs=await Promise.all(intakeDocumentTypes.map(t=>tx.get(row.ref.collection('documents').doc(t))));if(docs.some(x=>x.get('state')!=='COMMITTED'))return 0;
   tx.create(a,{schemaVersion:intakeAlertSchema,tipo:intakeAlertType,intakeId:row.id,mensaje:`${personal.name} envió sus datos personales, DNI frente y dorso y comprobante de servicio. Pendiente de revisión en Documentación.`,fechaCreacion:FieldValue.serverTimestamp(),leida:false,recovered:true});return 1;
  });
 }
 return {created,scanned:page.size,nextCursor:page.size===50?page.docs.at(-1)!.id:null};
}
export async function listAffiliateNoteIntakes(db:Firestore,actor:PortalIdentity,cursor:unknown=null){
 await activePortalAffiliate(db,actor);
 let q=db.collection(intakeCollection).where('affiliateUid','==',actor.uid).orderBy('__name__');
 if(cursor!==null){const previous=await ref(db,cursor).get();if(previous.get('affiliateUid')!==actor.uid)throw new IntakeError('Página no disponible.',404);q=q.startAfter(previous);}
 const docs=await q.limit(21).get(),page=docs.docs.slice(0,20);
 return {items:page.map(d=>{const s=summary(d.id,d.data());return {id:s.id,createdAt:s.createdAt,expiresAt:s.expiresAt,status:s.status,expired:s.expired,name:s.name,reviewedAt:s.reviewedAt};}),nextCursor:docs.size>20?page.at(-1)!.id:null};
}
