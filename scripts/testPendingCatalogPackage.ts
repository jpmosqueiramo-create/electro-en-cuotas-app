// Run from the candidate checkout against an operation created by the V7 runtime.
import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {contractRefs} from '../src/lib/contractV2Server';
import {catalogEconomicsTestRuntime} from '../src/lib/productionV2/catalogEconomicsTestPackage';
import {issueContractEditor} from '../src/lib/productionV2/simpleIssuance';
import {getBudgetDocumentationBucket} from '../src/lib/budgetDocumentationStorage';
async function main(){
 const [id,actor,stage]=process.argv.slice(2),db=admin.firestore();
 const draft=contractRefs(db,id,1).draft,before=await draft.get();
 assert(before.exists);assert.equal(before.get('developmentPackageId'),undefined);
 const runtime=catalogEconomicsTestRuntime(db,admin.auth(),[actor]),bucket=await getBudgetDocumentationBucket();
 await assert.rejects(issueContractEditor(runtime,bucket,id,1,{commandId:randomUUID(),expectedRevision:before.get('revision'),confirmed:true},actor),/V7_REQUIRES_COMPATIBLE_RENDERER/);
 assert.deepEqual((await draft.get()).data(),before.data());
 console.log(stage+' V7 conservada');
}
main().then(()=>admin.app().delete()).catch(e=>{console.error(e);process.exitCode=1;});
