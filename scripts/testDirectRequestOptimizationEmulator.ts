import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import type {Firestore,Transaction} from 'firebase-admin/firestore';
import {admin} from '../src/lib/firebaseAdmin';
import {sellerFixture,publishedFixture} from './testAffiliateDirectRequestsEmulator';
import {createDirectRequest,previewDirectRequest} from '../src/lib/directRequestsServer';
import {directRequestTransaction} from '../src/lib/directRequestTransaction';
import {contractRefs} from '../src/lib/contractV2Server';
import {loopTariffsPath} from '../src/lib/loopServiceTariffsServer';
function intercept(db:Firestore,before:(number:number)=>Promise<void>,after?:(number:number)=>Promise<void>):Firestore{
 let n=0;
 return new Proxy(db,{get(target,key){
  if(key==='runTransaction')return async <T>(work:(tx:Transaction)=>Promise<T>)=>{
   const step=++n;await before(step);const result=await target.runTransaction(work);await after?.(step);return result;
  };
  const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
 }});
}
async function main(){
 const db=admin.firestore(),seller=await sellerFixture(),{input,publication}=await publishedFixture(),actor={uid:seller.uid,email:seller.email!,emailVerified:true};
 const preview=await previewDirectRequest(db,input,actor);
 const command=()=>({action:'CREATE',input,id:randomUUID(),requestId:randomUUID(),secret:randomBytes(32).toString('base64url'),fingerprint:preview.fingerprint,confirmed:true});
 async function verifyOne(body:ReturnType<typeof command>){
  const result=await createDirectRequest(db,body,seller.uid,actor);assert.equal(result.requestId,body.requestId);assert.equal(result.secret,body.secret);
  const refs=contractRefs(db,body.id,1);assert.equal((await refs.family.collection('versions').get()).size,1);assert.equal((await db.collection('solicitudes_cuenta').where('originBudgetId','==',body.id).get()).size,1);
  assert.equal((await refs.budget.get()).get('estado'),'EMITIDO');assert.equal((await refs.acceptance.get()).exists,false);
 }
 // Recheck permission/publication between EVERY pair of persisted stages.
 for(const kind of ['seller','publication'])for(const step of [2,3,4,5]){
  const body=command(),pub=db.collection('catalogo_publico').doc(input.productId);
  const wrapped=intercept(db,async n=>{if(n===step){if(kind==='seller')await seller.vendor.update({activo:false});else await pub.update({publicado:false});}});
  await assert.rejects(createDirectRequest(wrapped,body,seller.uid,actor));
  assert.equal((await db.collection('contractClientDataRequests').doc(body.requestId).get()).exists,false);
  await seller.vendor.update({activo:true});await pub.set(publication);await verifyOne(body);
 }
 // No advisory SAVE scan is required, but ISSUE MUST still reject invalid tariffs.
 const tariffRef=db.doc(loopTariffsPath),tariffs=(await tariffRef.get()).data()!,economic=command();
 await assert.rejects(createDirectRequest(intercept(db,async n=>{if(n===4)await tariffRef.delete();}),economic,seller.uid,actor));
 assert.equal((await contractRefs(db,economic.id,1).budget.get()).get('estado'),'GENERADO');
 assert.equal((await db.collection('contractClientDataRequests').doc(economic.requestId).get()).exists,false);
 await tariffRef.set(tariffs);await verifyOne(economic);
 // A committed stage followed by a lost response resumes with the same identity.
 for(const step of [1,2,3,4,5]){
  const body=command();await assert.rejects(createDirectRequest(intercept(db,async()=>{},async n=>{if(n===step)throw Error('SIMULATED_RESPONSE_LOST');}),body,seller.uid,actor));await verifyOne(body);
 }
 // Retry of a failed Firestore attempt must NOT reuse previously approved reads.
 const aborted=command(),pub=db.collection('catalogo_publico').doc(input.productId);let attempts=0;
 const retryDb=new Proxy(db,{get(target,key){
  if(key==='runTransaction')return <T>(work:(tx:Transaction)=>Promise<T>)=>target.runTransaction(async tx=>{
   attempts++;if(attempts===2)await pub.update({publicado:false});
   const result=await work(tx);if(attempts===1)throw Object.assign(Error('SIMULATED_ABORT'),{code:10});return result;
  });
  const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
 }});
 await assert.rejects(createDirectRequest(retryDb,aborted,seller.uid,actor));assert.equal(attempts,2);
 assert.equal((await contractRefs(db,aborted.id,1).draft.collection('directRequest').doc('intent').get()).exists,false);
 await pub.set(publication);await verifyOne(aborted);
 // Cache never exposes projected/masked snapshots as complete, and cannot turn
 // an illegal read-after-write into a successful cached read.
 const doc=db.collection('synthetic_performance').doc(randomUUID());await doc.set({a:1,b:2});
 await db.runTransaction(async raw=>{const tx=directRequestTransaction(raw);const [masked]=await tx.getAll(doc,{fieldMask:['a']});assert.equal(masked.get('b'),undefined);const full=await tx.get(doc);assert.equal(full.get('b'),2);const [one,two]=await tx.getAll(doc,doc);assert.equal(one.get('a'),two.get('a'));tx.update(doc,{a:3});assert.throws(()=>tx.get(doc),/READ_AFTER_WRITE/);});
 await db.runTransaction(async raw=>{assert.equal((await directRequestTransaction(raw).get(doc)).get('a'),3);});
 console.log('DIRECT_REQUEST_OPTIMIZATION_SECURITY=PASS: stage-by-stage revocation/unpublication, mandatory economic eligibility, response loss at all five commits, fresh reads on Firestore retry, field masks, no read-after-write, no duplicate source/version');
 await admin.app().delete();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
