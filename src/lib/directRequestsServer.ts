import {createHash} from 'node:crypto';
import type {Firestore,Transaction} from 'firebase-admin/firestore';
import {activePortalAffiliate,type PortalIdentity} from './legacyPortalServer';
import {affiliateReference} from './catalogChannels';
import {buildBudgetOptionV2,toClientBudgetOptionV2} from './budgetReferenceV2';
import {createBudgetReferenceDraft} from './budgetReferenceDraft';
import {budgetV2ExactObject,budgetV2OpaqueId,BudgetV2DomainError,type BudgetV2} from './budgetV2';
import {persistReviewedBudget} from './budgetEligibilityServer';
import {persistBudgetV2} from './budgetV2Persistence';
import {directRequestTransaction} from './directRequestTransaction';
import {contractRefs,createQuoteDataRequest} from './contractV2Server';
import {assertAdministrativeRecordActive} from './adminRecordRemovalServer';
import {stable} from './contractV2';

const hash=(v:unknown)=>createHash('sha256').update(stable(v)).digest('hex');
function fail(message='Solicitud directa inválida.'):never {throw new BudgetV2DomainError(message);}
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(v);
export type DirectInput={productId:string;plan:number;name:string;whatsapp:string;locality:string};
function parse(value:unknown):DirectInput{
 const p=budgetV2ExactObject(value,['productId','plan','name','whatsapp','locality']);
 if(!budgetV2OpaqueId(p.productId)||!Number.isSafeInteger(p.plan)||Number(p.plan)<1||Number(p.plan)>18)fail();
 for(const k of ['name','whatsapp','locality'])if(typeof p[k]!=='string'||String(p[k]).length>200||/[<>\x00-\x1f]/.test(String(p[k])))fail();
 if(!String(p.name).trim()||!/^\+?[\d ()-]{7,30}$/.test(String(p.whatsapp)))fail('Completá nombre y WhatsApp del destinatario.');
 return {...p,name:String(p.name).trim(),whatsapp:String(p.whatsapp).trim(),locality:String(p.locality).trim()} as DirectInput;
}
// Server-only intent under the existing contracts root. No public collection or pricing engine.
const intentRef=(db:Firestore,id:string)=>contractRefs(db,id,1).draft.collection('directRequest').doc('intent');
async function prepareDirectPreview(db:Firestore,value:unknown,tx?:Transaction,affiliate?:PortalIdentity){
 const input=parse(value),product=db.collection('productos').doc(input.productId);
 const refs=[product,...(affiliate?[db.collection('catalogo_publico').doc(input.productId)]:[])];
 const [owner,records]=await Promise.all([
  affiliate?activePortalAffiliate(db,affiliate,tx):Promise.resolve(null),
  tx?tx.getAll(...refs):db.getAll(...refs),
 ]);
 const raw=records[0].data();
 // Private catalogue references imported by the existing bulk loader deliberately
 // retain activo:false. V2 eligibility is defined by the reference and its plans.
 if(!raw)fail('La referencia no está disponible.');
 const draft=createBudgetReferenceDraft(raw);
 let published:ReturnType<typeof affiliateReference>=null;
 if(affiliate){
  published=affiliateReference(input.productId,records[1].data(),raw);
  if(input.plan===12)draft.factoresPlanes[12]=3;
  if(!published)fail('La referencia no está publicada.');
  draft.descripcion=published.descripcion;draft.imagenUrls=[...published.imagenUrls];
 }
 if(!draft.planesActivos[input.plan])fail('El plan no está habilitado.');
 for(let n=1;n<=18;n++)draft.planesActivos[n]=n===input.plan;
 const option=buildBudgetOptionV2('direct-option',{draft,source:'EXISTING_REFERENCE',referenceId:input.productId,fechaCotizacion:'2000-01-01T00:00:00.000Z'});
 let view=toClientBudgetOptionV2(option);
 let publication:unknown=null;
 if(affiliate){
  const plan=published?.planesPublicados.find(p=>p.cuotas===input.plan);
  if(!published||!plan||plan.cuotaEstimada!==option.referenceSnapshot.planesOfrecidos[0].cuotaEstimada||published.nombre!==option.referenceSnapshot.nombre)fail('Las condiciones publicadas requieren revisión administrativa.');
  // Seller preview contains only the public projection; never private free text.
  view={optionId:option.optionId,nombre:published.nombre,descripcion:published.descripcion,imagenUrls:published.imagenUrls,planesOfrecidos:[plan]};
  publication=view;
 }
 return {input,option,fingerprint:hash({input,option,...(affiliate?{publication}:{})}),view,owner:owner?{id:owner.id,uid:owner.uid,email:owner.email}:null};
}
export async function previewDirectRequest(db:Firestore,value:unknown,affiliate?:PortalIdentity){
 return affiliate?db.runTransaction(tx=>prepareDirectPreview(db,value,tx,affiliate)):prepareDirectPreview(db,value);
}
/** Guard every existing service transaction, including issuance and link creation.
 * A concurrent seller suspension or unpublication conflicts with these reads.
 */
function scopedDirectDb(db:Firestore,guard:(tx:Transaction)=>Promise<void>):Firestore{
 return new Proxy(db,{get(target,key){
  if(key==='runTransaction')return <T>(work:(tx:Transaction)=>Promise<T>)=>target.runTransaction(async raw=>{const tx=directRequestTransaction(raw);await guard(tx);return work(tx);});
  const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
 }});
}
async function ownedIntent(db:Firestore,tx:Transaction,id:string,affiliate:PortalIdentity){
 if(!budgetV2OpaqueId(id))fail();
 const owner=await activePortalAffiliate(db,affiliate,tx),intent=(await tx.get(intentRef(db,id))).data();
 if(!intent||intent.actor!==affiliate.uid||intent.affiliateOwner?.uid!==affiliate.uid||intent.affiliateOwner?.id!==owner.id)fail();
 return intent;
}
export async function createDirectRequest(db:Firestore,value:unknown,actor:string,affiliate?:PortalIdentity){
 const c=budgetV2ExactObject(value,['action','input','id','fingerprint','confirmed','requestId','secret']);
 if(c.action!=='CREATE'||!uuid(c.id)||!uuid(c.requestId)||typeof c.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(c.fingerprint)||c.confirmed!==true||typeof c.secret!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(c.secret))fail();
 const input=parse(c.input),id=c.id as string,requestId=c.requestId as string,secret=c.secret as string;
 if(affiliate&&affiliate.uid!==actor)fail();
 const signature=hash({input,fingerprint:c.fingerprint,requestId,tokenHash:hash(secret)}),ref=intentRef(db,id);
 // The intent, owner and approved snapshot are validated in the same attempt.
 // A retry reads fresh permissions/publication; no cache crosses transactions.
 const {intent,owner}=await db.runTransaction(async raw=>{
  const tx=directRequestTransaction(raw);
  const [checks,[old,family]]=await Promise.all([
   affiliate?prepareDirectPreview(db,input,tx,affiliate):Promise.resolve(null),
   tx.getAll(ref,contractRefs(db,id,1).family),
  ]);
  if(checks&&checks.fingerprint!==c.fingerprint)fail('Las condiciones cambiaron.');
  if(old.exists)return {intent:old.data()!,owner:checks?.owner??null};
  if(family.exists)fail('Identidad ya utilizada.');
  const preview=checks??await prepareDirectPreview(db,input,tx);
  if(preview.fingerprint!==c.fingerprint)fail('El producto o sus condiciones cambiaron. Revisá la vista previa.');
  const now=new Date().toISOString();
  const budget:BudgetV2={schemaVersion:'BUDGET_V2',id,version:1,sourceCollection:'solicitudes_cuenta',solicitudId:'budget_manual_'+id,clienteSnapshot:{nombre:input.name,whatsapp:input.whatsapp,localidad:input.locality,dni:'',cuil:''},options:[{...preview.option,referenceSnapshot:{...preview.option.referenceSnapshot,fechaCotizacion:now}}],estado:'GENERADO',revision:0,revisionOf:null,createdAt:now,updatedAt:now,issuedAt:null};
  const owner=preview.owner;
  const record={schemaVersion:'DIRECT_REQUEST_V1',signature,actor,requestId,plan:input.plan,budget,createdAt:now,...(owner?{affiliateOwner:{id:owner.id,uid:owner.uid,email:owner.email},previewFingerprint:c.fingerprint}:{})};
  tx.create(ref,record);return {intent:record,owner};
 });
 const writer=affiliate?scopedDirectDb(db,async tx=>{const current=await prepareDirectPreview(db,input,tx,affiliate);if(current.fingerprint!==c.fingerprint||current.owner?.id!==owner?.id)fail('Las condiciones cambiaron.');}):db;
 if(intent.signature!==signature||intent.actor!==actor||(affiliate&&(intent.affiliateOwner?.id!==owner?.id||intent.affiliateOwner?.uid!==affiliate.uid)))fail('El reintento no corresponde a la solicitud original.');
 // Stable commands allow resuming after any lost response, without duplicate sources or versions.
 // SAVE uses the same V2 persistence. Its unused advisory warnings are not read
 // twice: ISSUE below still enforces current economic eligibility atomically.
 const saved={budget:await persistBudgetV2(writer,{action:'SAVE',commandId:'direct-save-'+id,budget:intent.budget,expectedRevision:0,privateOptionIds:[],createManualSource:true},actor)};
 if(owner){
  const source=db.collection(saved.budget.sourceCollection).doc(saved.budget.solicitudId),index=db.collection('vendedores').doc(owner.id).collection('directRequests').doc(id);
  await writer.runTransaction(async tx=>{
   const [existing,entry]=await tx.getAll(source,index);
   if(existing.get('originBudgetId')!==id||existing.get('createdBy')!==actor||
      (existing.get('afiliadoAuthUid')&&existing.get('afiliadoAuthUid')!==owner.uid)||
      (existing.get('afiliadoId')&&existing.get('afiliadoId')!==owner.id))fail();
   if(entry.exists){if(entry.get('uid')!==owner.uid||entry.get('budgetId')!==id)fail();return;}
   tx.update(source,{afiliadoAuthUid:owner.uid,afiliadoId:owner.id,afiliadoEmail:owner.email,originDirectRequestId:id});
   tx.create(index,{schemaVersion:'AFFILIATE_DIRECT_REQUEST_INDEX_V1',uid:owner.uid,budgetId:id,clientName:input.name,productName:saved.budget.options[0].referenceSnapshot.nombre,plan:input.plan,createdAt:intent!.createdAt});
  });
 }
 const issued=await persistReviewedBudget(writer,{action:'ISSUE',commandId:'direct-issue-'+id,budget:saved.budget,expectedRevision:saved.budget.revision,privateOptionIds:[]},actor);
 const intake=await createQuoteDataRequest(writer,id,1,actor,{requestId,secret,directPlan:input.plan});
 return {id,version:1,source:issued.budget.sourceCollection,sourceId:issued.budget.solicitudId,...intake};
}
export async function directRequestStatus(db:Firestore,id:string,affiliate?:PortalIdentity){
 if(affiliate)await db.runTransaction(tx=>ownedIntent(db,tx,id,affiliate));
 if(!budgetV2OpaqueId(id))fail();
 const intent=(await intentRef(db,id).get()).data();if(!intent)return {direct:false};
 await db.runTransaction(tx=>assertAdministrativeRecordActive(db,tx,{kind:'BUDGET',id}));
 const r=contractRefs(db,id,1),current=(await r.draft.collection('quoteIntake').doc('current').get()).data();
 const request=current?(await r.draft.collection('requests').doc(current.requestId).get()).data():null;
 return {direct:true,...(!affiliate&&intent.affiliateOwner?{affiliateEmail:intent.affiliateOwner.email}:{}),plan:intent.plan,requestId:current?.requestId??null,status:request?.status??'PREPARING',expiresAt:request?.expiresAt??null};
}
export async function revokeDirectRequest(db:Firestore,id:string,requestId:string,actor:string,affiliate?:PortalIdentity){
 if(!budgetV2OpaqueId(id)||!budgetV2OpaqueId(requestId))fail();
 const r=contractRefs(db,id,1);
 await db.runTransaction(async tx=>{
  if(affiliate){if(affiliate.uid!==actor)fail();await ownedIntent(db,tx,id,affiliate);}
  await assertAdministrativeRecordActive(db,tx,{kind:'BUDGET',id});
  const [intent,current,request]=await Promise.all([tx.get(intentRef(db,id)),tx.get(r.draft.collection('quoteIntake').doc('current')),tx.get(r.draft.collection('requests').doc(requestId))]);
  if(!intent.exists||current.get('requestId')!==requestId||!request.exists)fail('El enlace cambió. Actualizá antes de revocar.');
  if(request.get('status')!=='REVOKED')tx.update(request.ref,{status:'REVOKED',revokedAt:new Date().toISOString(),revokedBy:actor});
 });return {revoked:true};
}

export async function renewDirectRequestLink(db:Firestore,id:string,requestId:string,secret:string,actor:string,affiliate?:PortalIdentity){
 if(!budgetV2OpaqueId(id)||!uuid(requestId)||!/^[A-Za-z0-9_-]{43}$/.test(secret))fail();
 const intent=affiliate?await db.runTransaction(tx=>ownedIntent(db,tx,id,affiliate)):(await intentRef(db,id).get()).data();if(!intent)fail('No es una solicitud directa.');
 const writer=affiliate?scopedDirectDb(db,async tx=>{
  if(affiliate.uid!==actor)fail();await ownedIntent(db,tx,id,affiliate);
  const b=intent.budget as BudgetV2,c=b.clienteSnapshot;
  const current=await prepareDirectPreview(db,{productId:b.options[0].referenceSnapshot.referenceId,plan:intent.plan,name:c.nombre,whatsapp:c.whatsapp,locality:c.localidad},tx,affiliate);
  if(current.fingerprint!==intent.previewFingerprint)fail('Las condiciones cambiaron.');
 }):db;
 return createQuoteDataRequest(writer,id,1,actor,{requestId,secret,directPlan:intent.plan});
}

export async function listAffiliateDirectRequests(db:Firestore,affiliate:PortalIdentity){
 const owner=await db.runTransaction(tx=>activePortalAffiliate(db,affiliate,tx));
 const docs=await db.collection('vendedores').doc(owner.id).collection('directRequests').orderBy('createdAt','desc').limit(51).get();
 const results=await Promise.allSettled(docs.docs.slice(0,50).map(async doc=>{
  const r=doc.data();if(r.uid!==affiliate.uid||r.budgetId!==doc.id)fail();
  const status=await directRequestStatus(db,doc.id,affiliate);
  return {id:doc.id,clientName:String(r.clientName),productName:String(r.productName),createdAt:r.createdAt,...status};
 }));
 return {items:results.flatMap(r=>r.status==='fulfilled'?[r.value]:[]),hasMore:docs.size>50,unavailable:results.filter(r=>r.status==='rejected').length};
}
