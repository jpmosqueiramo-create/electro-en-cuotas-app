import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {fixture} from './testContractV2';
import {newContractDraft} from '../src/lib/contractV2';
import {contractCommand,contractRefs} from '../src/lib/contractV2Server';
import {catalogEconomicsTestRuntime} from '../src/lib/productionV2/catalogEconomicsTestPackage';
import {issueContractEditor} from '../src/lib/productionV2/simpleIssuance';
import {getBudgetDocumentationBucket} from '../src/lib/budgetDocumentationStorage';
async function main(){
 const db=admin.firestore(),actor=(await admin.auth().createUser({email:process.env.NEXT_PUBLIC_ADMIN_EMAIL!,emailVerified:true})).uid;
 const runtime=catalogEconomicsTestRuntime(db,admin.auth(),[actor]);
 for(let i=0;i<2;i++){
  const id='historico-sintetico-'+randomUUID(),{b,a}=fixture(id),r=contractRefs(db,id,1);
  const d=newContractDraft(b,a,actor,a.acceptedAt);
  await db.runTransaction(async tx=>{tx.create(r.budget,b);tx.create(r.acceptance,a);tx.create(r.draft,d);});
  await contractCommand(db,id,1,{commandId:randomUUID(),action:'OPEN_OR_CREATE'},actor);
  await assert.rejects(issueContractEditor(runtime,await getBudgetDocumentationBucket(),id,1,{commandId:randomUUID(),expectedRevision:d.revision,confirmed:true},actor),/V7_REQUIRES_COMPATIBLE_RENDERER/);
  assert.deepEqual((await r.draft.get()).data(),d);
  assert.deepEqual((await r.acceptance.get()).data(),a);
  assert.deepEqual((await r.budget.get()).data(),b);
  assert.equal((await r.draft.collection('documentPolicy').doc('origin').get()).exists,false);
 }
 console.log('Dos borradores sin paquete de origen: apertura, bloqueo de emisión nueva y condiciones históricas conservadas.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>admin.app().delete());
