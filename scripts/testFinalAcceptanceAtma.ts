import './helpers/requireSafeEmulatorEnvironment';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {catalogEconomicsTestRuntime} from '../src/lib/productionV2/catalogEconomicsTestPackage';
import {startProductionBrowserServer} from './helpers/productionAdapterBrowserServer';
import {transportAuthorization} from '../src/lib/transportAuthorizationServer';
import {productionPaths} from '../src/lib/productionV2/freeze';
import {issueContractEditor} from '../src/lib/productionV2/simpleIssuance';
import {getBudgetDocumentationBucket} from '../src/lib/budgetDocumentationStorage';
import {readIssuedDocument} from '../src/lib/productionV2/documents';
import {readFinancial} from '../src/lib/operationFinancialV2Server';
import {readFulfillment} from '../src/lib/operationFulfillmentV2Server';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {productionReadyFixture} from './helpers/productionAdapterFixtures';
import {contractCommand,getContract} from '../src/lib/contractV2Server';
import {prepareClientProposal} from '../src/lib/clientProposalServer';
import {finalAcceptance} from '../src/lib/finalAcceptanceServer';
import {admin} from '../src/lib/firebaseAdmin';
import {loopReferenceTariffs} from '../src/lib/loopServiceTariffs';
import {saveLoopTariffs} from '../src/lib/loopServiceTariffsServer';
import {assertLoopContractForIssuance} from '../src/lib/finalProposalIssuance';

async function run(){
 const db=admin.firestore(),actor=(await admin.auth().createUser({email:process.env.NEXT_PUBLIC_ADMIN_EMAIL!,emailVerified:true,password:'Emulator-only-123'})).uid;
 await saveLoopTariffs(db,loopReferenceTariffs,0,actor);
 const f=await productionReadyFixture(actor,true,true,undefined,'Horno Atma');
 const cmd=async(action:string,data:Record<string,unknown>)=>contractCommand(db,f.id,1,{action,commandId:randomUUID(),expectedRevision:(await f.r.draft.get()).get('revision'),...data},actor);
 const {draft:d}=await cmd('RETURN_TO_DRAFT',{reason:'Prueba de aceptación final'});
 const b=f.b;
 const saved=await cmd('SAVE_CONTRACT_EDITOR',{personalData:d.personalData,employmentData:d.employmentData,productDetails:d.productDetails,contractPlanCuotas:12,firstInstallmentDueDate:'2026-12-09',preferredMonthlyDueDay:10,issuePlace:'Lugar sintético',loopServices:{category:'A',tariffRevision:1,otherServicesCents:0,cftAnnualPercent:null,cftBasis:'',supplierTaxId:'20123456786',notePaymentPlace:'Domicilio sintético',noteDueDate:'2027-11-10',acceptanceChannel:'',proposalSentAt:'',clientAcceptedAt:''}});
 const p=await prepareClientProposal(db,f.id,1,{commandId:randomUUID(),expectedRevision:saved.draft.revision},actor);
 const token=randomBytes(32).toString('hex');
 const step=(action:Parameters<typeof finalAcceptance>[5],text?:string)=>finalAcceptance(db,f.id,1,p.commandId,token,action,['prepare','sent'].includes(action)?actor:undefined,text);
 await step('prepare');
 await assert.rejects(finalAcceptance(db,f.id,1,p.commandId,randomBytes(32).toString('hex'),'read'));
 const view=await step('read');assert('phrase' in view);
 for(const term of ['Horno Atma','Anexo I','Anexo II','Anexo III','PAGARÉ','10/11/2027'])assert(JSON.stringify(view.blocks).includes(term),term);
 await assert.rejects(step('accept',view.phrase));const sent=await step('sent');await assert.rejects(step('accept','Acepto'));
 if(process.argv.includes('--browser')){
  const server=await startProductionBrowserServer(catalogEconomicsTestRuntime(db,admin.auth(),[actor]));
  try{
   const browser=await CatalogBrowser.open();
   try{
    await browser.navigate('/aceptacion-final#'+[f.id,1,p.commandId,token].join('/'));
    await browser.until("document.body.innerText.includes('Horno Atma') && document.body.innerText.includes('PAGARÉ')",'documentos del horno');
    await browser.change('textarea',view.phrase);
    await browser.clickText('Enviar mi aceptación');
    await browser.until("document.body.innerText.includes('Aceptación registrada el')",'constancia');
    await browser.until("document.body.innerText.includes('Autorizo el traslado a este domicilio')",'domicilio');
    await browser.clickText('Autorizo el traslado a este domicilio');
    await browser.until("document.body.innerText.includes('Traslado autorizado')",'traslado confirmado');
   }finally{await browser.close();}
  }finally{await server.stop();}
 }
 const result=await step('accept',view.phrase);assert(result.acceptedAt);assert.equal((await step('accept',view.phrase)).acceptedAt,result.acceptedAt);
 const loaded=await getContract(db,f.id,1);assert(loaded.clientConformity?.confirmed);
 assert.equal(assertLoopContractForIssuance(loaded.draft!).acceptanceChannel,'WEB_LINK');
 const receipts=await db.collection(b.sourceCollection).doc(b.solicitudId).collection('aceptacionesFinales').get();
 assert.equal(receipts.size,1);assert.equal(receipts.docs[0].get('sentAt'),sent.sentAt);assert.equal(receipts.docs[0].get('text'),view.phrase);
 const tracking=await readFulfillment(db,f.id,1);assert.equal(tracking.state.productName,'Horno Atma');
 const funds=await readFinancial(db,f.id,1,{uid:actor,admin:true},'ADMIN');assert.equal(funds.active,false);
 const runtime=catalogEconomicsTestRuntime(db,admin.auth(),[actor]),bucket=await getBudgetDocumentationBucket();
 await db.doc(productionPaths.counter).create({schemaVersion:'CONTRACT_NUMBER_COUNTER_V1',policyId:'CONTRACT_NUMBERING_V1',executionMode:'PRODUCTION',active:true,lastAllocatedSequence:'0',initializationAuthorizationReference:'SYNTHETIC_ONLY'});
 const issued=await issueContractEditor(runtime,bucket,f.id,1,{commandId:randomUUID(),expectedRevision:loaded.draft!.revision,confirmed:true},actor);
 console.log('Emitido',issued.contractNumber);
 for(const kind of ['MANDATE','PAGARE'] as const){
  const bytes=await readIssuedDocument(runtime,bucket,f.id,1,kind,actor);
  assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  if(process.env.ATMA_DEMO_OUT)writeFileSync(process.env.ATMA_DEMO_OUT+'/'+kind+'.pdf',bytes);
 }
 const sourceLink={command:p.commandId,secret:token};
 const transport=(action:Parameters<typeof transportAuthorization>[3],options:Parameters<typeof transportAuthorization>[4])=>transportAuthorization(db,f.id,1,action,options);
 const details=await transport('read',sourceLink);
 assert('digest' in details);
 const confirmed=await transport('authorize',{...sourceLink,digest:details.digest});
 assert('at' in confirmed);assert.equal(confirmed.status,'AUTHORIZED');
 const logistics=await transport('status',{actor});assert('product' in logistics);assert.equal(logistics.product,'Horno Atma');assert.equal(logistics.at,confirmed.at);
 const invite=await transport('invite',{actor,destination:'Domicilio de prueba 123, Lincoln, Buenos Aires, CP 6070'});
 assert('secret' in invite);
 const only={secret:invite.secret,command:'traslado'};
 const corrected=await transport('read',only);assert('digest' in corrected);
 await assert.rejects(transport('authorize',{...only,digest:details.digest}));
 assert.equal((await transport('correction',{...only,digest:corrected.digest})).status,'CORRECTION');
 const next=await transport('invite',{actor,destination:'Domicilio de prueba 125, Lincoln, Buenos Aires, CP 6070'});assert('secret' in next);
 await assert.rejects(transport('read',only));
 const reply={secret:next.secret,command:'traslado',digest:next.digest};
 if(process.argv.includes('--browser')){
  const server=await startProductionBrowserServer(runtime);
  try{
   const browser=await CatalogBrowser.open();
   try{
    await browser.navigate('/aceptacion-final#'+[f.id,1,'traslado',invite.secret].join('/'));
    await browser.until("document.body.innerText.includes('Solicitá a Logística un enlace vigente')",'enlace anterior vencido');
    const timeOrigin=await browser.evaluate<number>('performance.timeOrigin');
    await browser.navigate('/aceptacion-final#'+[f.id,1,'traslado',next.secret].join('/'));
    await browser.until("document.body.innerText.includes('Domicilio de prueba 125')",'destino corregido');
    assert.equal(await browser.evaluate('performance.timeOrigin'),timeOrigin);
    assert.equal(await browser.evaluate("!!document.querySelector('[role=alert],blockquote')"),false);
    await browser.clickText('Autorizo el traslado a este domicilio');
    await browser.until("document.body.innerText.includes('Traslado autorizado')",'constancia del traslado');
    await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'login');
    await browser.evaluate("window.__FIREBASE_SIGN_IN__('admin@example.invalid','Emulator-only-123').then(()=>true)");
    await browser.navigate('/admin/operaciones/'+f.id+'/1?section=logistics');
    await browser.until("document.body.innerText.includes('Traslado autorizado')&&document.body.innerText.includes('Domicilio de prueba 125')",'constancia en Logística');
   }finally{await browser.close();}
  }finally{await server.stop();}
 }
 const receipt=await transport('authorize',reply);const replay=await transport('authorize',reply);assert('at' in replay&&'at' in receipt);assert.equal(replay.at,receipt.at);
 assert.equal((await transport('status',{actor})).status,'AUTHORIZED');
 assert.equal((await f.r.draft.collection('transportAuthorization').doc('current').collection('responses').get()).size,3);
 console.log('ATMA_TRANSPORT_SAME_LINK_AND_STANDALONE_PASS');
 console.log('Atma: contrato, anexos I a III y pagaré revisados. Envío y aceptación registrados en la solicitud. Reintento sin duplicado.');
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
