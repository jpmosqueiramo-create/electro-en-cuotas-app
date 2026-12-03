import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {admin} from '../src/lib/firebaseAdmin';
import {contractRefs,createQuoteDataRequest,getContract,publicContractData} from '../src/lib/contractV2Server';
import {DATA_AUTHORIZATION_VERSION} from '../src/lib/clientFlowMessages';
import {addressPayload,fixture} from './testContractV2';

async function main(){
  const db=admin.firestore(),id=crypto.randomUUID(),refs=contractRefs(db,id,1);
  const {b}=fixture(id);
  b.solicitudId=id;
  await db.collection(b.sourceCollection).doc(id).set({productoNombre:'Horno demo'});
  await refs.budget.set(b);
  const first=await createQuoteDataRequest(db,id,1,'demo-admin');
  const second=await createQuoteDataRequest(db,id,1,'demo-admin');
  await assert.rejects(()=>publicContractData(db,first.requestId,first.secret));
  const read=()=>publicContractData(db,second.requestId,second.secret);
  assert.deepEqual(((await read()) as {products:string[]}).products,b.options.map(o=>o.referenceSnapshot.nombre));
  const payload={personalData:addressPayload.personalData,employmentData:addressPayload.employmentData,monthlyIncome:'120000',dataAuthorization:{version:DATA_AUTHORIZATION_VERSION,accepted:true}};
  for(let i=0;i<2;i++)assert.deepEqual(await publicContractData(db,second.requestId,second.secret,payload),{received:true});
  await assert.rejects(read);
  assert.equal(((await getContract(db,id,1)).submissions[0] as {monthlyIncome?:string}).monthlyIncome,'120000');
  assert.equal((await refs.acceptance.get()).exists,false);
  assert.equal((await refs.draft.get()).exists,false);
  assert.equal((await db.collection('alertas_admin').doc('client_data_'+second.requestId).get()).data()?.solicitudId,id);
  console.log('Cotización, recepción idempotente y revisión sin aceptación verificadas.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
