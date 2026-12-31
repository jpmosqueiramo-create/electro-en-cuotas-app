import {createHash} from 'node:crypto';
import {FieldPath,type Firestore,type DocumentData} from 'firebase-admin/firestore';
import {readAdministrativeStatus} from './adminRecordRemovalServer';
import {clientSources,clientSearchText,type ClientSource,type ClientCandidate,type ClientCursor} from './historicalClientLookup';
export class ClientLookupError extends Error{constructor(message:string,readonly status=400){super(message);}}
const sourceKeys=Object.keys(clientSources) as ClientSource[];
function source(value:unknown):ClientSource{if(typeof value!=='string'||!Object.hasOwn(clientSources,value))throw new ClientLookupError('Origen inválido.');return value as ClientSource;}
function id(value:unknown):string{if(typeof value!=='string'||!value||value.startsWith('_')||value==='.'||value==='..'||value.includes('/')||Buffer.byteLength(value)>1500)throw new ClientLookupError('Referencia inválida.');return value;}
const object=(v:unknown):DocumentData=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
const text=(...values:unknown[])=>{for(const v of values)if(typeof v==='string'&&v.trim())return v.trim();return '';};
async function candidate(db:Firestore,s:ClientSource,key:string,data:DocumentData):Promise<ClientCandidate|null>{
 let p=object(data.datosPersonales),fields;
 if(s==='solicitudes'||s==='solicitudes_cuenta'){
  const state=await readAdministrativeStatus(db,{kind:'REQUEST',source:s,id:key});if(state&&state.state!=='ACTIVE')return null;
  fields={clientName:text(p.nombreCompleto,data.nombreCompleto,data.nombre),clientDocument:text(p.numeroDni,data.numeroDni,data.dni),phone:text(p.telefono,data.whatsapp,data.telefono),locality:text(p.localidad,data.localidad)};
 }else if(s==='ventas_anteriores_v1')fields={clientName:text(data.clientName),clientDocument:text(data.clientDocument),phone:text(data.phone),locality:text(data.locality)};
 else if(s==='independent_note_intakes'){
  if(data.status!=='SUBMITTED')return null;p=object(data.personal);fields={clientName:text(p.name),clientDocument:text(p.dni),phone:text(p.phone),locality:text(p.city)};
 }else if(s==='independent_promissory_notes'){
  p=object(data.input);fields={clientName:text(p.name),clientDocument:text(p.dni),phone:'',locality:''};
 }else{
  if(typeof data.budgetId!=='string'||!data.budgetId||data.budgetId.startsWith('_')||data.budgetId.includes('/'))return null;
  const budgetId=id(data.budgetId),version=data.version;if(!Number.isSafeInteger(version)||version<1)return null;
  const draft=db.doc(`presupuestos_v2/${budgetId}/contracts/v${version}`);
  const [request,submission,budgetState,contractState]=await Promise.all([draft.collection('requests').doc(key).get(),draft.collection('submissions').doc(key).get(),readAdministrativeStatus(db,{kind:'BUDGET',id:budgetId}),readAdministrativeStatus(db,{kind:'CONTRACT',id:budgetId,version})]);
  if(request.get('status')!=='SUBMITTED'||!submission.exists||(budgetState&&budgetState.state!=='ACTIVE')||(contractState&&contractState.state!=='ACTIVE'))return null;
  p=object(submission.get('personalData'));fields={clientName:text(p.fullName),clientDocument:text(p.dni),phone:text(p.whatsapp),locality:text(p.locality)};
 }
 if(!fields.clientName||fields.clientName.length>200||fields.clientDocument.length>50||fields.phone.length>50||fields.locality.length>120)return null;
 return {...fields,source:s,id:key,revision:createHash('sha256').update(JSON.stringify(fields)).digest('hex')};
}
export async function searchHistoricalClients(db:Firestore,query:unknown,rawCursor:unknown){
 if(typeof query!=='string'||query.length>120||clientSearchText(query).length<3)throw new ClientLookupError('Ingresá al menos 3 caracteres del nombre, DNI o teléfono.');
 const cursor=rawCursor??{};if(!cursor||typeof cursor!=='object'||Array.isArray(cursor)||Object.keys(cursor).some(k=>!Object.hasOwn(clientSources,k)))throw new ClientLookupError('Página inválida.');
 const previous=cursor as ClientCursor,next:ClientCursor={},tokens=clientSearchText(query).split(/\s+/);
 const results=await Promise.all(sourceKeys.map(async s=>{
  if(previous[s]===null){next[s]=null;return [];}
  let q=db.collection(s).orderBy(FieldPath.documentId()).limit(26);if(previous[s]!==undefined)q=q.startAfter(id(previous[s]));
  const page=await q.get(),docs=page.docs.slice(0,25);next[s]=page.size>25?docs.at(-1)!.id:null;
  const mapped=await Promise.all(docs.filter(d=>!d.id.startsWith('_')).map(d=>candidate(db,s,d.id,d.data())));
  return mapped.filter((c):c is ClientCandidate=>{if(!c)return false;const hay=clientSearchText(`${c.clientName} ${c.clientDocument} ${c.phone} ${c.locality}`);const numeric=[c.clientDocument,c.phone].map(s=>s.replace(/\D/g,''));return tokens.every(t=>hay.includes(t)||(/^\d+$/.test(t)&&numeric.some(n=>n.includes(t))));});
 }));
 return {items:results.flat(),nextCursor:Object.values(next).some(v=>v!==null)?next:null};
}
export async function resolveHistoricalClient(db:Firestore,rawSource:unknown,rawId:unknown,revision:unknown){
 const s=source(rawSource),key=id(rawId),doc=await db.collection(s).doc(key).get();
 const c=doc.exists?await candidate(db,s,key,doc.data()!):null;
 if(!c)throw new ClientLookupError('La ficha ya no está disponible. Volvé a buscar.',404);
 if(c.revision!==revision)throw new ClientLookupError('Los datos cambiaron. Volvé a buscar y seleccioná la ficha actualizada.',409);
 return c;
}
