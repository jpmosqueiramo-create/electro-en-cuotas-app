import {createHash} from 'node:crypto';
import {FieldPath,type Firestore,type Query,type DocumentData} from 'firebase-admin/firestore';
import {independentPromissoryNotePdf,validateIndependentNote,type IndependentNoteInput} from './independentPromissoryNote';
export const independentNoteCollection='independent_promissory_notes';
export class NoteHistoryError extends Error {constructor(message:string,readonly status=400){super(message);}}
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function noteId(value:unknown){if(typeof value!=='string'||!idPattern.test(value))throw new NoteHistoryError('Identificador inválido.');return value.toLowerCase();}
const hash=(value:Buffer|string)=>createHash('sha256').update(value).digest('hex');
const normalize=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function searchKeys(name:string){const full=normalize(name),keys=new Set<string>();for(const part of new Set([full,...full.split(' ')]))for(let n=1;n<=part.length;n++)keys.add(part.slice(0,n));return [...keys];}
export type IndependentNoteSummary={id:string;name:string;dni:string;amountCents:number;issueDate:string;dueDate:string;savedAt:string};
const summary=(id:string,data:DocumentData):IndependentNoteSummary=>({id,name:data.input.name,dni:data.input.dni,amountCents:data.amountCents,issueDate:data.input.issueDate,dueDate:data.input.dueDate,savedAt:data.savedAt});
export async function saveIndependentNote(db:Firestore,actor:string,commandId:unknown,input:unknown){
 const id=noteId(commandId),parsed=validateIndependentNote(input);
 const canonical:IndependentNoteInput={name:parsed.name,dni:parsed.dni,address:parsed.address,amount:`${Math.floor(parsed.amountCents/100)}.${String(parsed.amountCents%100).padStart(2,'0')}`,issueDate:parsed.issueDate,issuePlace:parsed.issuePlace,dueDate:parsed.dueDate,paymentPlace:parsed.paymentPlace};
 const fingerprint=hash(JSON.stringify({actor,input:canonical})),ref=db.collection(independentNoteCollection).doc(id);
 // One immutable record: metadata, exact PDF and idempotency are committed together.
 const bytes=Buffer.from(independentPromissoryNotePdf(canonical));if(bytes.length>262144)throw new NoteHistoryError('El PDF supera el tamaño permitido.');
 return db.runTransaction(async tx=>{
  const deleted=await tx.get(ref.collection('lifecycle').doc('deleted'));
  if(deleted.exists)throw new NoteHistoryError('Este pagaré fue eliminado definitivamente. No se puede recuperar ni reintentar su guardado.',409);
  const old=await tx.get(ref);
  if(old.exists){if(old.get('fingerprint')!==fingerprint)throw new NoteHistoryError('Esta confirmación ya corresponde a otros datos. Revisá el historial.',409);return {item:summary(id,old.data()!),duplicate:true};}
  const data={schemaVersion:1,rendererVersion:'INDEPENDENT_ARS_V2',input:canonical,amountCents:parsed.amountCents,searchKeys:searchKeys(canonical.name),savedAt:new Date().toISOString(),savedBy:actor,fingerprint,pdfBytes:bytes,pdfSha256:hash(bytes)};
  tx.create(ref,data);return {item:summary(id,data),duplicate:false};
 });
}
export async function listIndependentNotes(db:Firestore,search:unknown='',cursor:unknown=null){
 if(typeof search!=='string'||search.length>120)throw new NoteHistoryError('Búsqueda inválida.');
 const raw=search.trim(),numeric=/^[0-9. ]+$/.test(raw)&&!!raw,dni=raw.replace(/[. ]/g,'');
 if(numeric&&!/^\d{7,8}$/.test(dni))throw new NoteHistoryError('Ingresá el DNI completo con 7 u 8 dígitos.');
 const term=normalize(raw);if(raw&&!term)throw new NoteHistoryError('Ingresá un nombre o DNI válido.');
 let q:Query=db.collection(independentNoteCollection);
 // Single-field indexes only. Search pages use document ID order, recent pages use savedAt.
 q=numeric?q.where('input.dni','==',dni).orderBy(FieldPath.documentId()):term?q.where('searchKeys','array-contains',term).orderBy(FieldPath.documentId()):q.orderBy('savedAt','desc');
 if(cursor!==null){const previous=await db.collection(independentNoteCollection).doc(noteId(cursor)).get();if(!previous.exists||numeric&&previous.get('input.dni')!==dni||!numeric&&term&&!previous.get('searchKeys')?.includes(term))throw new NoteHistoryError('La página ya no corresponde a esta búsqueda. Volvé a buscar.');q=q.startAfter(previous);}
 const docs=await q.select('input.name','input.dni','input.issueDate','input.dueDate','amountCents','savedAt').limit(21).get();
 const page=docs.docs.slice(0,20);return {items:page.map(d=>summary(d.id,d.data())),nextCursor:docs.size>20?page[page.length-1].id:null};
}
export async function readIndependentNotePdf(db:Firestore,id:unknown){
 const doc=await db.collection(independentNoteCollection).doc(noteId(id)).get();if(!doc.exists)throw new NoteHistoryError('Pagaré no encontrado.',404);
 const bytes=doc.get('pdfBytes');
 if(!Buffer.isBuffer(bytes)||bytes.length>262144||bytes.subarray(0,5).toString()!=='%PDF-'||hash(bytes)!==doc.get('pdfSha256'))throw new NoteHistoryError('No se pudo verificar el PDF guardado. No se regeneró ni modificó el documento.',500);
 return bytes;
}

/** Delete the single record containing the immutable PDF. Keep only an opaque replay barrier. */
export async function deleteIndependentNote(db:Firestore,actor:string,id:unknown,expectedSavedAt:unknown){
 if(typeof expectedSavedAt!=='string'||!Number.isFinite(Date.parse(expectedSavedAt)))throw new NoteHistoryError('Confirmación de eliminación inválida.');
 const ref=db.collection(independentNoteCollection).doc(noteId(id)),marker=ref.collection('lifecycle').doc('deleted');
 return db.runTransaction(async tx=>{
  const [old,deleted]=await Promise.all([tx.get(ref),tx.get(marker)]);
  if(deleted.exists){if(old.exists)throw new NoteHistoryError('Estado inconsistente. Consultá a Administración.',409);return {deleted:true};}
  if(!old.exists)throw new NoteHistoryError('Pagaré no encontrado.',404);
  if(old.get('savedAt')!==expectedSavedAt)throw new NoteHistoryError('El registro cambió. Actualizá el historial y confirmá nuevamente.',409);
  tx.create(marker,{schemaVersion:1,deletedAt:new Date().toISOString(),deletedBy:actor});
  tx.delete(ref);return {deleted:true};
 });
}
