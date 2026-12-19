import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import type {Firestore,Transaction} from 'firebase-admin/firestore';
import {admin} from '../src/lib/firebaseAdmin';
import * as optimized from '../src/lib/directRequestsServer';
import {sellerFixture,publishedFixture} from './testAffiliateDirectRequestsEmulator';
import {contractRefs} from '../src/lib/contractV2Server';
const baselineSha='0726df27d4637579cbd10cc042a7d1ac1f602190';
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
function measured(db:Firestore,latency:number){
 const metrics={transactions:0,attempts:0,transactionalReadCalls:0};
 const proxy=new Proxy(db,{get(target,key){
  if(key==='runTransaction')return async <T>(work:(tx:Transaction)=>Promise<T>)=>{
   metrics.transactions++;
   return target.runTransaction(async tx=>{metrics.attempts++;
    const wrapped=new Proxy(tx,{get(t,k){
     if(k==='get'||k==='getAll')return async (...args:unknown[])=>{
      metrics.transactionalReadCalls++;if(latency)await delay(latency);
      return Reflect.apply(Reflect.get(t,k,t),t,args);
     };
     const value=Reflect.get(t,k,t);return typeof value==='function'?value.bind(t):value;
    }});
    return work(wrapped);
   });
  };
  const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
 }});
 return {db:proxy,metrics};
}
const median=(values:number[])=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
async function main(){
 const temp=mkdtempSync(join(tmpdir(),'ch-direct-benchmark-'));
 try{
  const source=execFileSync('git',['show',baselineSha+':src/lib/directRequestsServer.ts'],{encoding:'utf8'});
  // Preserve the old service verbatim except relative imports. Shared V2 services
  // remain unchanged by this optimization and are used by both implementations.
  const baselinePath=join(temp,'baseline.ts');writeFileSync(baselinePath,source.replace(/from '(\.\/[^']+)'/g,(_,path:string)=>`from '${resolve('src/lib',path)}'`));
  const baseline=await import(pathToFileURL(baselinePath).href) as typeof optimized;
  const db=admin.firestore(),seller=await sellerFixture(),{input}=await publishedFixture();
  const actor={uid:seller.uid,email:seller.email!,emailVerified:true};
  const reports=[];
  for(const latency of [0,80]){
   const samples:{kind:string;ms:number;transactions:number;attempts:number;transactionalReadCalls:number}[]=[];
   for(let round=-1;round<5;round++){
    for(const kind of round%2===0?['optimized','baseline']:['baseline','optimized']){
     const service=kind==='baseline'?baseline:optimized;
     const preview=await service.previewDirectRequest(db,input,actor);
     const body={action:'CREATE',input,id:randomUUID(),requestId:randomUUID(),secret:randomBytes(32).toString('base64url'),fingerprint:preview.fingerprint,confirmed:true};
     const instrument=measured(db,latency),start=performance.now();
     const result=await service.createDirectRequest(instrument.db,body,seller.uid,actor);
     const ms=performance.now()-start;
     assert.equal(instrument.metrics.transactions,kind==='baseline'?8:5);
     assert.equal(instrument.metrics.attempts,instrument.metrics.transactions,'Uncontended benchmark must not hide retries');
     const refs=contractRefs(db,result.id,1),budget=(await refs.budget.get()).data()!;
     assert.equal(budget.estado,'EMITIDO');assert.deepEqual(budget.options[0].referenceSnapshot.planesOfrecidos,preview.view.planesOfrecidos);
     assert.equal((await refs.acceptance.get()).exists,false);assert.equal((await refs.draft.get()).exists,false);
     assert.equal((await db.collection('solicitudes_cuenta').where('originBudgetId','==',result.id).get()).size,1);
     if(round>=0)samples.push({kind,ms,...instrument.metrics});
    }
   }
   const summarize=(kind:string)=>{const rows=samples.filter(r=>r.kind===kind);return {samples:rows.length,medianMs:Math.round(median(rows.map(r=>r.ms))),transactions:rows[0].transactions,transactionalReadCalls:rows[0].transactionalReadCalls};};
   const before=summarize('baseline'),after=summarize('optimized');
   assert(after.transactionalReadCalls<before.transactionalReadCalls);
   if(latency)assert(after.medianMs<before.medianMs,'Latency-injected comparison must improve');
   reports.push({injectedDelayPerTransactionalReadMs:latency,baseline:before,optimized:after,reductionPercent:Math.round((1-after.medianMs/before.medianMs)*100)});
  }
  const report={baselineSha,scope:'Domain create service only; HTTP authentication and outside-transaction reads are not counted as transactional read calls. Injected delay is synthetic, not a production prediction.',reports};
  writeFileSync('/private/tmp/ch-direct-performance-results.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  console.log('DIRECT_REQUEST_PERFORMANCE_EMULATOR=PASS');
 }finally{rmSync(temp,{recursive:true,force:true});await admin.app().delete();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
