import './helpers/requireSafeEmulatorEnvironment';
import {readBudgetWorkflows} from '../src/lib/adminWorkflowServer';
import assert from 'node:assert/strict';
import {fulfillmentCommand,readFulfillment} from '../src/lib/operationFulfillmentV2Server';
import {prepareClientProposal,proposalMatchesDraft} from '../src/lib/clientProposalServer';
import {loopAnnexFields} from '../src/lib/productionV2/loopAnnexFields';
import {AUTOMATIC_CFT_POLICY,AUTOMATIC_CFT_BASIS} from '../src/lib/loopContractDisclosure';
import {randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs';
import {admin} from '../src/lib/firebaseAdmin';
import {productionReadyFixture} from './helpers/productionAdapterFixtures';
import {writeProductTariff} from '../src/lib/productTariffServer';
import {saveLoopTariffs,readLoopTariffs} from '../src/lib/loopServiceTariffsServer';
import {loopReferenceTariffs} from '../src/lib/loopServiceTariffs';
import {catalogEconomicsTestRuntime} from '../src/lib/productionV2/catalogEconomicsTestPackage';
import {assertFinalRenderer} from '../src/lib/productionV2/pdf';
import {validateFinalPackage,type FinalPackage} from '../src/lib/productionV2/catalog';
import {approvedFinalPackages} from '../src/lib/productionV2/catalog';
import {LOOP_PACKAGE_ID} from '../src/lib/productionV2/loopDocuments';
import {productionRuntimeForEmulator} from '../src/lib/productionV2/runtime';
import {contractCommand,getContract} from '../src/lib/contractV2Server';
import {productionPaths} from '../src/lib/productionV2/freeze';
import {issueContractEditor} from '../src/lib/productionV2/simpleIssuance';
import {getBudgetDocumentationBucket} from '../src/lib/budgetDocumentationStorage';
import {startProductionBrowserServer} from './helpers/productionAdapterBrowserServer';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {readIssuedDocument,readIssuedDocumentDownload} from '../src/lib/productionV2/documents';
async function main(){
 const db=admin.firestore(),actor=(await admin.auth().createUser({email:process.env.NEXT_PUBLIC_ADMIN_EMAIL!,emailVerified:true,password:'Synthetic-only-123'})).uid;
 const config=await saveLoopTariffs(db,loopReferenceTariffs,0,actor);assert.equal(config.revision,1);await assert.rejects(saveLoopTariffs(db,loopReferenceTariffs,0,actor),/otra sesión/);
 const p3=process.argv.includes('--product-tariffs'),productId='synthetic-loop-product';
 const adjustment={commandId:randomUUID(),productId,category:'C',expectedRevision:0,generalRevision:1,mode:'PARTICULAR',reason:'Ajuste sintético de gestión',
  tariff:{...loopReferenceTariffs.C,managementCents:4500000},extra:{description:'Traslado adicional',cents:50000,appliesTo:'INSTALLMENTS'},validUntil:null};
 if(p3){await db.collection('productos').doc(productId).create({categoriaLogistica:'C'});const [first,second]=await Promise.allSettled([writeProductTariff(db,actor,adjustment),writeProductTariff(db,actor,{...adjustment,commandId:randomUUID()})]);
  assert.equal([first,second].filter(result=>result.status==='fulfilled').length,1);
  const history=db.collection('catalogo_tarifas_particulares').doc(productId).collection('revisions');
  assert.equal((await history.get()).size,1);
  await assert.rejects(writeProductTariff(db,actor,{...adjustment,productId:'../invalid'}));
  await assert.rejects(writeProductTariff(db,actor,{...adjustment,commandId:randomUUID(),expectedRevision:1,tariff:{...adjustment.tariff,managementCents:-1}}));
 }
 const f=await productionReadyFixture(actor,true,true,p3?productId:undefined);
 const cmd=async(action:string,data:Record<string,unknown>={})=>contractCommand(db,f.id,1,{action,commandId:randomUUID(),expectedRevision:(await f.r.draft.get()).data()!.revision,...data},actor);
 await cmd('RETURN_TO_DRAFT',{reason:'Prueba sintética del nuevo paquete'});
 const d=(await f.r.draft.get()).data()!;
 const fields={personalData:d.personalData,employmentData:d.employmentData,productDetails:d.productDetails,contractPlanCuotas:12,firstInstallmentDueDate:'2026-12-05',preferredMonthlyDueDay:9,issuePlace:'Localidad sintética',loopServices:{category:'C',tariffRevision:1,otherServicesCents:0,cftAnnualPercent:321.123,cftBasis:'CFT SINTETICO: no es validación fiscal ni legal',supplierTaxId:'20123456786',notePaymentPlace:'Domicilio sintético de pago',noteDueDate:'2027-11-09',acceptanceChannel:'WHATSAPP',proposalSentAt:'2026-10-19T12:00',clientAcceptedAt:'2026-10-19T13:00'}};
 if(p3)await assert.rejects(cmd('SAVE_CONTRACT_EDITOR',{...fields,loopServices:{...fields.loopServices,category:'A'}}),/categoría/);
 const saved=await cmd('SAVE_CONTRACT_EDITOR',fields);assert.equal(saved.draft.commercialPreparation!.loop!.serviceGrossCents,p3?19550000:19000000);
 const auto=saved.draft.commercialPreparation!.loop!;assert.equal(auto.cftPolicy,AUTOMATIC_CFT_POLICY);assert.equal(auto.cftBasis,AUTOMATIC_CFT_BASIS);assert.equal(auto.cftAnnualPercent,auto.effectiveAnnualRate!*100);assert.notEqual(auto.cftAnnualPercent,321.123);assert.equal(auto.cftCalculation!.baseCents,auto.cashPriceCents);assert.equal(auto.cftCalculation!.chargesCents,auto.financeGrossCents);
 assert.equal((await getContract(db,f.id,1)).clientConformity?.confirmed,false);
 // Concurrent global tariff edits cannot silently change an already prepared operation.
 await saveLoopTariffs(db,{...loopReferenceTariffs,C:{...loopReferenceTariffs.C,deliveryCents:12000000}},1,actor);
 const preserved=await cmd('SAVE_CONTRACT_EDITOR',fields);assert.equal(preserved.draft.commercialPreparation!.loop!.serviceGrossCents,p3?19550000:19000000);assert.equal((await readLoopTariffs(db)).revision,2);
 const logistics=await readFulfillment(db,f.id,1);
 assert.equal((await f.r.draft.get()).get('documentEdition'),'V9-cb6a203ac641');
 await assert.rejects(db.runTransaction(tx=>loopAnnexFields(db,tx,f.id,1,logistics.identity.operationId,preserved.draft,{})),/ACCEPTED_EDITION_REQUIRED/);
 await fulfillmentCommand(db,f.id,1,{commandId:randomUUID(),operationId:logistics.identity.operationId,expectedRevision:logistics.state.revision,action:'UPDATE_PRODUCT_SERIAL',data:{productSerial:'SYNTHETIC-SERIAL-ANNEX'}},actor);
 const proposal=await prepareClientProposal(db,f.id,1,{commandId:randomUUID(),expectedRevision:(await f.r.draft.get()).data()!.revision},actor);
 if(p3){
  const evidence=(await f.r.draft.collection('clientProposals').doc(proposal.commandId).get()).get('economicSnapshot');
  assert.equal(evidence.documentEdition,'V9-cb6a203ac641');
  const record=(await f.r.draft.collection('clientProposals').doc(proposal.commandId).get()).data()!;
  assert.equal(proposalMatchesDraft({...record,economicSnapshot:{...evidence,acquisitionCents:0}},preserved.draft),false);
  assert.equal(proposalMatchesDraft({...record,economicSnapshot:{...evidence,source:{...evidence.source,revision:99}}},preserved.draft),false);
  assert.equal(evidence.source.revision,1);assert.equal(evidence.source.mode,'PARTICULAR');
  assert.equal(evidence.commercialCashCents,evidence.acquisitionCents+14500000);
  const head=db.collection('catalogo_tarifas_particulares').doc(productId);
  const rev=await head.collection('revisions').doc('1').get();
  await writeProductTariff(db,actor,{...adjustment,expectedRevision:1,generalRevision:2,commandId:randomUUID(),mode:'GENERAL'});
  assert.equal((await head.get()).get('mode'),'GENERAL');assert.deepEqual((await rev.ref.get()).data(),rev.data());
  assert.deepEqual((await f.r.draft.collection('clientProposals').doc(proposal.commandId).get()).get('economicSnapshot'),evidence);
 }
 await assert.rejects(()=>db.runTransaction(tx=>loopAnnexFields(db,tx,f.id,1,logistics.identity.operationId,preserved.draft,{proposalCommandId:'missing-proposal'})),/PROPOSAL_MISMATCH/);
 await cmd('RECORD_CLIENT_CONFORMITY',{proposalCommandId:proposal.commandId,evidence:'Respuesta WhatsApp sintética conservada. No es aceptación de un cliente real.'});
 const historical=approvedFinalPackages.find(x=>x.id===LOOP_PACKAGE_ID)!;assert(historical);
 let p=historical;
 if(process.argv.includes('--candidate')){
  const candidate=JSON.parse(readFileSync('docs/catalogo-economico/paquete-v9-candidato.json','utf8')) as FinalPackage;
  assert(!approvedFinalPackages.some(installed=>installed.id===candidate.id));
  assert.deepEqual(candidate.templates,historical.templates);
  assert.deepEqual(candidate.issuer,historical.issuer);
  assert.equal(candidate.resourcesHash,historical.resourcesHash);
  validateFinalPackage(historical);
  assertFinalRenderer(candidate);
  assert.throws(()=>assertFinalRenderer({...candidate,rendererHash:historical.rendererHash}));
  p=candidate;
 }
 const runtime=process.argv.includes('--candidate')?catalogEconomicsTestRuntime(db,admin.auth(),[actor]):productionRuntimeForEmulator(db,admin.auth(),[p],[actor]),bucket=await getBudgetDocumentationBucket();
 await db.doc(productionPaths.counter).create({schemaVersion:'CONTRACT_NUMBER_COUNTER_V1',policyId:'CONTRACT_NUMBERING_V1',executionMode:'PRODUCTION',active:true,lastAllocatedSequence:'0',initializationAuthorizationReference:'SYNTHETIC_ONLY'});
 const request={commandId:randomUUID(),expectedRevision:(await f.r.draft.get()).data()!.revision,confirmed:true};
 if (process.argv.includes('--interrupt-document-response')) {
  const serviceFetch = globalThis.fetch;
  let interrupted = false;
  globalThis.fetch = async (...args) => {
   const response = await serviceFetch(...args);
   if (!interrupted && String(args[0]) === process.env.DOCUMENT_SERVICE_AUDIENCE + '/v1/render' && response.ok) {
    interrupted = true;
    await response.arrayBuffer();
    throw Error('DOCUMENT_RESPONSE_LOST');
   }
   return response;
  };
  try {
   await assert.rejects(issueContractEditor(runtime,bucket,f.id,1,request,actor),/DOCUMENT_RESPONSE_LOST/);
   assert(interrupted);
   assert.equal((await db.doc(productionPaths.counter).get()).get('lastAllocatedSequence'),'0');
  } finally {
   globalThis.fetch = serviceFetch;
  }
 }
 if(p3){
  const interrupted=new Proxy(bucket,{get(target,key){if(key==='file')return ()=>{throw Error('INTERRUPTED_STORAGE_TEST');};return Reflect.get(target,key,target);}});
  await assert.rejects(issueContractEditor(runtime,interrupted,f.id,1,request,actor),/INTERRUPTED_STORAGE_TEST/);
  assert.equal((await db.doc(productionPaths.counter).get()).get('lastAllocatedSequence'),'1');
 }
 const result=await issueContractEditor(runtime,bucket,f.id,1,request,actor);assert.equal(result.contractNumber,'CH-000001');
 assert.equal((await readBudgetWorkflows(db,f.r.family))[0].stage,'LOGISTICS');
 const issued=(await db.collection(productionPaths.snapshots).doc(result.snapshotId).get()).data()!;
 assert.equal(issued.documentContext.parameters.documentEdition,'V9-cb6a203ac641');
 if(p3){
  const offered=(await f.r.draft.collection('clientProposals').doc(proposal.commandId).get()).get('projection');
  if(process.env.P55_SYNTHETIC_OUTPUT){
   writeFileSync(process.env.P55_SYNTHETIC_OUTPUT+'/snapshot.json',JSON.stringify({issued,offered,reference:proposal.reference}),{mode:0o600});
  }
  const m=offered.modalities;
  assert.deepEqual(JSON.parse(issued.documentContext.parameters.modalitiesJson),m);
  assert.equal(m.cashServices,14500000);assert.equal(m.planServices,19550000);assert.equal(m.exclusive,5050000);
  assert.equal(m.extra,50000);assert.equal(m.assistance,5000000);assert.equal(m.cashCents,72500000);
  assert.equal(m.subtotal,77550000);assert.equal(m.charges,offered.total*100-m.cashCents);
  assert(m.rate>offered.effectiveAnnualRate);assert.equal(m.finance,offered.financeVatCents+offered.financeNetCents);
  console.log('P32',JSON.stringify({factor:preserved.draft.economicTerms!.factorSnapshot,cuota:offered.installmentAmount,total:offered.total,tea:offered.effectiveAnnualRate,...m}));
  if(process.env.P32_OUTPUT)writeFileSync(process.env.P32_OUTPUT+'/propuesta.pdf',Buffer.from(proposal.pdfBase64,'base64'));
  const frozen=JSON.parse(issued.documentContext.parameters.commercialPreparationJson).loop;
  assert.equal(frozen.tariff.managementCents,4500000);assert.equal(frozen.otherServicesCents,50000);
  assert.deepEqual(frozen,preserved.draft.commercialPreparation!.loop);
 }
 assert.equal(issued.documentContext.parameters.loopProductSerial,'SYNTHETIC-SERIAL-ANNEX');assert.equal(issued.documentContext.parameters.loopAcceptedProposalReference,proposal.reference);assert.match(issued.documentContext.parameters.loopAcceptedProposalPdfHash,/^[a-f0-9]{64}$/);
 const currentLogistics=await readFulfillment(db,f.id,1);await fulfillmentCommand(db,f.id,1,{commandId:randomUUID(),operationId:logistics.identity.operationId,expectedRevision:currentLogistics.state.revision,action:'UPDATE_PRODUCT_SERIAL',data:{productSerial:'SYNTHETIC-RECORDED-LATER'}},actor);
 assert.equal((await db.collection(productionPaths.snapshots).doc(result.snapshotId).get()).data()!.documentContext.parameters.loopProductSerial,'SYNTHETIC-SERIAL-ANNEX');
 assert.equal((await issueContractEditor(runtime,bucket,f.id,1,request,actor)).replay,true);assert.equal((await db.doc(productionPaths.counter).get()).data()!.lastAllocatedSequence,'1');
 mkdirSync('/tmp/loop-v2-review',{recursive:true});for(const kind of ['MANDATE','PAGARE'] as const){const bytes=await readIssuedDocument(runtime,bucket,f.id,1,kind,actor);assert(bytes.length>1000);const download=await readIssuedDocumentDownload(runtime,bucket,f.id,1,kind,actor);assert.deepEqual(download.bytes,bytes);assert.match(download.filename,new RegExp('^'+(kind==='MANDATE'?'Contrato':'Pagare')+'-CH-000001-'));assert.ok(download.filename.endsWith('.pdf'));assert.ok(!download.filename.includes(issued.personalData.dni));writeFileSync(`/tmp/loop-v2-review/${kind.toLowerCase()}-synthetic.pdf`,bytes);}
 const isolated=await productionReadyFixture(actor,true,true);await assert.rejects(issueContractEditor(runtime,bucket,isolated.id,1,{commandId:randomUUID(),expectedRevision:isolated.ready.revision,confirmed:true},actor));
 if(process.env.LOOP_BROWSER==='1'){
  const latest=(await isolated.r.draft.get()).data()!;
  await contractCommand(db,isolated.id,1,{action:'RETURN_TO_DRAFT',commandId:randomUUID(),expectedRevision:latest.revision,reason:'Edición sintética UI'},actor);
  await contractCommand(db,isolated.id,1,{action:'SAVE_CONTRACT_EDITOR',commandId:randomUUID(),expectedRevision:(await isolated.r.draft.get()).data()!.revision,...fields,loopServices:{...fields.loopServices,tariffRevision:2}},actor);
  const server=await startProductionBrowserServer(runtime),browser=await CatalogBrowser.open();
  try{
   assert.equal((await fetch('http://localhost:3000/api/admin/catalogo/tarifas-servicios')).status,401);
   await browser.command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
   await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'Emulator auth');
   await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(process.env.NEXT_PUBLIC_ADMIN_EMAIL)},'Synthetic-only-123').then(()=>true)`);
   await browser.navigate('/admin/productos');await browser.until("!!document.querySelector('[data-testid=loop-service-tariffs] input')",'Tariff configuration');
   await browser.evaluate("document.querySelector('[data-testid=loop-service-tariffs]').open=true");
   const beforePriceSave=await readLoopTariffs(db);
   await browser.clickText('Preparar aumento del 20 %');await browser.clickText('Preparar aumento del 20 %');
   assert.equal(await browser.evaluate("document.querySelector('[data-testid=loop-service-tariffs] input').value"),'48000');
   assert.deepEqual(await readLoopTariffs(db),beforePriceSave,'Preparing prices does not write them');
   await browser.clickText('Guardar tarifas de categorías');
   await browser.until("document.querySelector('[data-testid=loop-service-tariffs]').innerText.includes('Tarifas guardadas')",'Tariff save response');
   assert.equal((await readLoopTariffs(db)).tariffs!.A.managementCents,4800000);
   await browser.screenshot('loop-tariffs-1280.png');await browser.overflow('catalog tariffs desktop');
   await browser.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await browser.screenshot('loop-tariffs-390.png');await browser.overflow('catalog tariffs mobile');
   await browser.navigate(`/admin/operaciones/${isolated.id}/1?section=contract&editor=1`);await browser.until("!!document.querySelector('[data-testid=contract-unified-editor]')",'Contract editor');
   await browser.until("document.body.innerText.includes('Amortización por fechas reales')",'Live breakdown');
   assert.equal(await browser.evaluate("document.body.innerText.includes('40% del excedente')"),false);
   assert.equal(await browser.evaluate("document.querySelector('[aria-label=\"CFT efectivo anual automático (%)\"]').readOnly"),true);
   const cftBefore=(await isolated.r.draft.get()).data()!.commercialPreparation.loop.cftAnnualPercent;
   await browser.evaluate("document.querySelector('[aria-label=\"CFT efectivo anual automático (%)\"]').scrollIntoView({block:'center'})");await browser.screenshot('automatic-cft-390.png');await browser.overflow('automatic CFT mobile');
   assert.equal(await browser.evaluate("document.querySelector('[aria-label=\"CFT efectivo anual automático (%)\"]').value"),cftBefore.toLocaleString('es-AR',{maximumFractionDigits:6}));
   await browser.evaluate("document.querySelector('[data-testid=contract-editor-economics]').scrollIntoView({block:'start'})");await browser.screenshot('loop-contract-390.png');await browser.overflow('contract mobile');
   const before=(await isolated.r.draft.get()).data()!;
   await browser.change('[aria-label="Lugar de emisión"]','Localidad sintética UI');await browser.clickText('Guardar datos del contrato');await browser.until("document.body.innerText.includes('Cambios guardados.')",'Save complete contract breakdown');
   const after=(await isolated.r.draft.get()).data()!;assert.equal(after.revision,before.revision+1);assert.equal(after.commercialPreparation.loop.serviceGrossCents,21000000);assert.equal(after.commercialPreparation.loop.tariffRevision,2);assert.equal(after.economicTerms.contractTotal,before.economicTerms.contractTotal);
   await browser.command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});await browser.screenshot('loop-contract-1280.png');await browser.overflow('contract desktop');
   await browser.navigate(`/admin/operaciones/${f.id}/1?section=logistics`);await browser.until("!!document.querySelector('[data-testid=logistics-product-serial]')",'serial field');
   await browser.clickText('Registrar serie o IMEI',"document.querySelector('[data-testid=logistics-product-serial]')");await browser.change('[aria-label="Serie o IMEI del producto"]','SYNTHETIC-SERIAL-UI');await browser.clickText('Confirmar acción operativa',"document.querySelector('[data-testid=fulfillment]')");await browser.until("document.querySelector('[data-testid=logistics-product-serial]').textContent.includes('SYNTHETIC-SERIAL-UI')",'serial saved');assert.equal((await readFulfillment(db,f.id,1)).state.productSerial,'SYNTHETIC-SERIAL-UI');
   for(const width of [1280,390]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.evaluate("document.querySelector('[data-testid=logistics-product-serial]').scrollIntoView({block:'center'})");await browser.overflow('annex logistics '+width);await browser.screenshot('annex-logistics-'+width+'.png');}
   await browser.until("!!document.querySelector('[data-testid=signed-delivery-receipt]')",'signed receipt guide');assert.ok(await browser.evaluate("document.querySelector('[data-testid=signed-delivery-receipt]').textContent.includes('original firmado')"));
   await browser.navigate(`/admin/operaciones/${f.id}/1?section=contract&editor=1`);
   await browser.until("[...document.querySelectorAll('button')].some(b=>b.textContent==='Descargar contrato y anexos')",'named contract downloads');
   const downloadPath='/tmp/contract-named-downloads-'+Date.now();mkdirSync(downloadPath,{recursive:true});await browser.command('Browser.setDownloadBehavior',{behavior:'allow',downloadPath,eventsEnabled:true});
   for(const kind of ['MANDATE','PAGARE'] as const){
    const expected=(await readIssuedDocumentDownload(runtime,bucket,f.id,1,kind,actor)).filename;
    await browser.clickText(kind==='MANDATE'?'Descargar contrato y anexos':'Descargar pagaré');
    for(let i=0;i<300&&!existsSync(downloadPath+'/'+expected);i++)await new Promise(r=>setTimeout(r,100));
    assert.ok(existsSync(downloadPath+'/'+expected),expected);assert.equal(readFileSync(downloadPath+'/'+expected).subarray(0,5).toString(),'%PDF-');
   }
   await browser.overflow('contract named downloads mobile');
   assert.equal(browser.externalFirebase.length,0);assert.equal(browser.storageWrites,0);
   console.log('LOOP_BROWSER_ADMIN_TARIFFS_CONTRACT_SAVE_SYNC_1280_390_NO_EXTERNAL_FIREBASE = PASS');
  }finally{await browser.close();await server.stop();}
 }
 console.log('LOOP_EMULATOR_TARIFF_HISTORY_STALE_CONSENT_FINAL_PACKAGE_PRINTABLE_PDF_IDEMPOTENT_CH = PASS');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
