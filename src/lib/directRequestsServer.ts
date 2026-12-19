import {createHash} from 'node:crypto';
import type {Firestore} from 'firebase-admin/firestore';
import {buildBudgetOptionV2,toClientBudgetOptionV2} from './budgetReferenceV2';
import {createBudgetReferenceDraft} from './budgetReferenceDraft';
import {budgetV2ExactObject,budgetV2OpaqueId,BudgetV2DomainError,type BudgetV2} from './budgetV2';
import {persistReviewedBudget} from './budgetEligibilityServer';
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
export async function previewDirectRequest(db:Firestore,value:unknown){
 const input=parse(value),raw=(await db.collection('productos').doc(input.productId).get()).data();
 if(!raw||raw.activo===false)fail('La referencia no está disponible.');
 const draft=createBudgetReferenceDraft(raw);
 if(!draft.planesActivos[input.plan])fail('El plan no está habilitado.');
 for(let n=1;n<=18;n++)draft.planesActivos[n]=n===input.plan;
 const option=buildBudgetOptionV2('direct-option',{draft,source:'EXISTING_REFERENCE',referenceId:input.productId,fechaCotizacion:'2000-01-01T00:00:00.000Z'});
 return {input,option,fingerprint:hash({input,option}),view:toClientBudgetOptionV2(option)};
}
export async function createDirectRequest(db:Firestore,value:unknown,actor:string){
 const c=budgetV2ExactObject(value,['action','input','id','fingerprint','confirmed','requestId','secret']);
 if(c.action!=='CREATE'||!uuid(c.id)||!uuid(c.requestId)||typeof c.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(c.fingerprint)||c.confirmed!==true||typeof c.secret!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(c.secret))fail();
 const input=parse(c.input),id=c.id as string,requestId=c.requestId as string,secret=c.secret as string;
 const signature=hash({input,fingerprint:c.fingerprint,requestId,tokenHash:hash(secret)}),ref=intentRef(db,id);
 let intent=(await ref.get()).data();
 if(!intent){
  const preview=await previewDirectRequest(db,input);if(preview.fingerprint!==c.fingerprint)fail('El producto o sus condiciones cambiaron. Revisá la vista previa.');
  const now=new Date().toISOString();
  const budget:BudgetV2={schemaVersion:'BUDGET_V2',id,version:1,sourceCollection:'solicitudes_cuenta',solicitudId:'budget_manual_'+id,clienteSnapshot:{nombre:input.name,whatsapp:input.whatsapp,localidad:input.locality,dni:'',cuil:''},options:[{...preview.option,referenceSnapshot:{...preview.option.referenceSnapshot,fechaCotizacion:now}}],estado:'GENERADO',revision:0,revisionOf:null,createdAt:now,updatedAt:now,issuedAt:null};
  intent=await db.runTransaction(async tx=>{
   const old=await tx.get(ref);if(old.exists)return old.data()!;
   if((await tx.get(contractRefs(db,id,1).family)).exists)fail('Identidad ya utilizada.');
   const record={schemaVersion:'DIRECT_REQUEST_V1',signature,actor,requestId,plan:input.plan,budget,createdAt:now};tx.create(ref,record);return record;
  });
 }
 if(intent.signature!==signature||intent.actor!==actor)fail('El reintento no corresponde a la solicitud original.');
 // Stable commands allow resuming after any lost response, without duplicate sources or versions.
 const saved=await persistReviewedBudget(db,{action:'SAVE',commandId:'direct-save-'+id,budget:intent.budget,expectedRevision:0,privateOptionIds:[],createManualSource:true},actor);
 const issued=await persistReviewedBudget(db,{action:'ISSUE',commandId:'direct-issue-'+id,budget:saved.budget,expectedRevision:saved.budget.revision,privateOptionIds:[]},actor);
 const intake=await createQuoteDataRequest(db,id,1,actor,{requestId,secret,directPlan:input.plan});
 return {id,version:1,source:issued.budget.sourceCollection,sourceId:issued.budget.solicitudId,...intake};
}
export async function directRequestStatus(db:Firestore,id:string){
 if(!budgetV2OpaqueId(id))fail();
 const intent=(await intentRef(db,id).get()).data();if(!intent)return {direct:false};
 await db.runTransaction(tx=>assertAdministrativeRecordActive(db,tx,{kind:'BUDGET',id}));
 const r=contractRefs(db,id,1),current=(await r.draft.collection('quoteIntake').doc('current').get()).data();
 const request=current?(await r.draft.collection('requests').doc(current.requestId).get()).data():null;
 return {direct:true,plan:intent.plan,requestId:current?.requestId??null,status:request?.status??'PREPARING',expiresAt:request?.expiresAt??null};
}
export async function revokeDirectRequest(db:Firestore,id:string,requestId:string,actor:string){
 if(!budgetV2OpaqueId(id)||!budgetV2OpaqueId(requestId))fail();
 const r=contractRefs(db,id,1);
 await db.runTransaction(async tx=>{
  await assertAdministrativeRecordActive(db,tx,{kind:'BUDGET',id});
  const [intent,current,request]=await Promise.all([tx.get(intentRef(db,id)),tx.get(r.draft.collection('quoteIntake').doc('current')),tx.get(r.draft.collection('requests').doc(requestId))]);
  if(!intent.exists||current.get('requestId')!==requestId||!request.exists)fail('El enlace cambió. Actualizá antes de revocar.');
  if(request.get('status')!=='REVOKED')tx.update(request.ref,{status:'REVOKED',revokedAt:new Date().toISOString(),revokedBy:actor});
 });return {revoked:true};
}

export async function renewDirectRequestLink(db:Firestore,id:string,requestId:string,secret:string,actor:string){
 if(!budgetV2OpaqueId(id)||!uuid(requestId)||!/^[A-Za-z0-9_-]{43}$/.test(secret))fail();
 const intent=(await intentRef(db,id).get()).data();if(!intent)fail('No es una solicitud directa.');
 return createQuoteDataRequest(db,id,1,actor,{requestId,secret,directPlan:intent.plan});
}
