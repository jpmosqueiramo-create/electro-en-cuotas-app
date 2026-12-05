import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {fixture,addressPayload} from './testContractV2';
import {acceptBudgetV2} from '../src/lib/budgetAcceptanceV2Server';
import {contractRefs} from '../src/lib/contractV2Server';
import {readCreditReview} from '../src/lib/creditReviewV2Server';
import {reviewCommand,png} from './testCreditReviewV2Emulator';
import {catalogEconomicsTestRuntime} from '../src/lib/productionV2/catalogEconomicsTestPackage';
import {saveLoopTariffs} from '../src/lib/loopServiceTariffsServer';
import {loopReferenceTariffs} from '../src/lib/loopServiceTariffs';
import {readIssuedDocument} from '../src/lib/productionV2/documents';
import {getBudgetDocumentationBucket} from '../src/lib/budgetDocumentationStorage';
import {mkdirSync,writeFileSync} from 'node:fs';
import {productionPaths} from '../src/lib/productionV2/freeze';
import {financialRef} from '../src/lib/operationFinancialV2Server';
import {readDelivery} from '../src/lib/operationDeliveryV2Server';
import {startProductionBrowserServer} from './helpers/productionAdapterBrowserServer';
import {CatalogBrowser} from './helpers/catalogBrowser';
async function main(){
 const db=admin.firestore(),email=process.env.NEXT_PUBLIC_ADMIN_EMAIL!,password='Emulator-only-123',actor=(await admin.auth().createUser({email,password,emailVerified:true})).uid;
 const runtime=catalogEconomicsTestRuntime(db,admin.auth(),[actor]);
 await saveLoopTariffs(db,loopReferenceTariffs,0,actor);
 await db.doc(productionPaths.counter).create({schemaVersion:'CONTRACT_NUMBER_COUNTER_V1',policyId:'CONTRACT_NUMBERING_V1',executionMode:'PRODUCTION',active:true,lastAllocatedSequence:'0',initializationAuthorizationReference:'SYNTHETIC_GUIDE_ONLY'});
 const id='guide-'+randomUUID(),{b}=fixture(id),r=contractRefs(db,id,1);const atma=b.options.findIndex(option=>option.optionId==='option-1');
 b.options[atma]={...b.options[atma],referenceSnapshot:{...b.options[atma].referenceSnapshot,nombre:'Horno Atma'}};
 b.clienteSnapshot.nombre=addressPayload.personalData.fullName;b.clienteSnapshot.dni=addressPayload.personalData.dni;
 await db.collection(b.sourceCollection).doc(b.solicitudId).set({nombreCompleto:b.clienteSnapshot.nombre,dni:b.clienteSnapshot.dni,numeroDni:b.clienteSnapshot.dni,localidad:b.clienteSnapshot.localidad});
 await r.family.create({sourceCollection:b.sourceCollection,solicitudId:b.solicitudId,lastVersion:1});await r.budget.create(b);
 await acceptBudgetV2(db,{budgetId:id,version:1,acceptedOptionId:'option-1',preferredPlanCuotas:12,commandId:'accept'},actor);
 const original=JSON.stringify((await r.budget.get()).data());
 const server=await startProductionBrowserServer(runtime),browser=await CatalogBrowser.open();
 const guide="document.querySelector('[data-testid=operation-progress-guide]')";
 const next="document.querySelector('[data-testid=operation-progress-next]')";
 async function waitNext(text:string){await browser.until(`${next}?.textContent.includes(${JSON.stringify(text)})`,text);}
 async function primary(){await browser.click('[data-testid=operation-progress-primary]');}
 async function row(key:string){await browser.evaluate(`${guide}.querySelector('details').open=true`);await browser.click(`[data-progress-step=${key}] button`);}
 async function select(selector:string,value:string){await browser.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);}
 try{
  await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'auth');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(email)},${JSON.stringify(password)}).then(()=>true)`);
  await browser.navigate(`/admin/operaciones/${id}/1`);await waitNext('Preparar ficha');assert.equal((await r.draft.get()).exists,false);
  await primary();assert.equal((await r.draft.get()).exists,false,'guide navigation never creates a draft');
  await browser.clickText('Preparar borrador contractual');await waitNext('Datos personales');await browser.until("document.querySelector('[data-testid=contract-request]')?.disabled===false",'created draft');
  await browser.clickText('Solicitar datos personales y laborales');await browser.until("!!document.querySelector('[data-testid=client-open-link]')",'private link');
  const url=new URL(await browser.evaluate<string>("document.querySelector('[data-testid=client-open-link]').href"));
  await browser.navigate(url.pathname+url.hash);
  await browser.until("!!document.querySelector('input[name=fullName]')",'formulario del cliente');
  for(const [key,value] of Object.entries(addressPayload.personalData)){
   if(key==='province')await select('select[name=province]',value);else await browser.change('input[name='+key+']',value);
  }
  await browser.change('input[name=cuil]','20123456786');
  await browser.click('[aria-label="Autorizo el tratamiento de mis datos"]');
  assert.equal(await browser.evaluate("document.querySelector('button[type=submit]').disabled"),true);
  await browser.click('[aria-label="Autorizo la compra del producto"]');
  await browser.click('button[type=submit]');
  await browser.until("document.querySelector('[data-testid=client-data-success]')?.textContent.includes('MC-')",'constancia del mandato');
  await browser.navigate(`/admin/operaciones/${id}/1`);await waitNext('El cliente ya envió datos');await primary();assert.equal(await browser.evaluate("document.querySelector('[data-testid=client-data-review]').open"),true);
  const apply=browser.clickText('Aplicar datos recibidos');await browser.delay(200);await browser.command('Page.handleJavaScriptDialog',{accept:true});await apply;await waitNext('Documentación e identidad');
  await row('personal');await browser.change('[data-testid=contract-personal] input[name=address]','Cambio local sin guardar');await waitNext('guardá los cambios');await primary();assert.equal(await browser.evaluate("document.querySelector('[data-testid=contract-personal]').open"),true);assert.notEqual((await r.draft.get()).data()!.personalData.address,'Cambio local sin guardar');
  await browser.navigate(`/admin/operaciones/${id}/1`);await waitNext('Documentación e identidad');await primary();await browser.until("document.querySelector('[data-testid=operation-step-documents]').getAttribute('aria-current')==='step'",'documentation target');
  await reviewCommand(id,'VERIFY_IDENTITY',{evidence:'Identidad sintética del escenario de guía'});const sourcePage='/admin/solicitudes/'+b.sourceCollection+'/'+encodeURIComponent(b.solicitudId);
  async function openDocumentation(){
   await browser.navigate(sourcePage);
   await browser.until("[...document.querySelectorAll('summary')].some(el=>el.textContent==='Documentación y aprobación de la solicitud')",'documentación de la solicitud');
   await browser.evaluate("[...document.querySelectorAll('summary')].find(el=>el.textContent==='Documentación y aprobación de la solicitud').click()");
  }
  await openDocumentation();
  await browser.until("[...document.querySelectorAll('button')].some(el=>el.textContent==='Pedir documentación al cliente')",'pedido de documentación');
  await browser.clickText('Pedir documentación al cliente');
  await browser.until("!!document.querySelector('a[href*=\"wa.me\"]')?.href.includes('subir-documentos') || [...document.querySelectorAll('a')].some(a=>a.textContent==='Enviar enlace por WhatsApp')",'enlace documental');
  const whatsapp=await browser.evaluate<string>("[...document.querySelectorAll('a')].find(a=>a.textContent==='Enviar enlace por WhatsApp').href");
  const uploadUrl=new URL(new URL(whatsapp).searchParams.get('text')!.split(' ').at(-1)!);
  await browser.navigate(uploadUrl.pathname+uploadUrl.hash);
  await browser.until("document.querySelectorAll('input[type=file]').length===3",'tres pendientes');
  for(let i=3;i>0;i--){
   await browser.evaluate(`(()=>{const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('${png.toString('base64')}'),c=>c.charCodeAt(0))],'prueba.png',{type:'image/png'}));const input=document.querySelector('input[type=file]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
   await browser.until("document.querySelectorAll('input[type=file]').length==="+(i-1),'archivo recibido');
  }
  await openDocumentation();
  await browser.until("[...document.querySelectorAll('[data-slot-status]')].filter(el=>el.textContent==='Recibido · pendiente de revisión').length===3",'archivos pendientes de revisión en la misma solicitud');
  const received=await readCreditReview(db,id,1);assert.equal(received.approved,false);
  for(const doc of received.documents.filter(d=>d.required)){
   assert.equal(doc.choices.length,1);
   await reviewCommand(id,'REVIEW_DOCUMENT',{type:doc.type,attachmentId:doc.choices[0].id,status:'VERIFIED',validUntil:'2099-12-31',note:'Archivo recibido por enlace y revisado en Emulator'});
  }
  await browser.navigate(`/admin/operaciones/${id}/1`);await browser.until("!!document.querySelector('[data-testid=operation-progress-guide]')",'regreso al expediente');
  await waitNext('Aprobación de la solicitud');await primary();assert.equal(await browser.evaluate("document.querySelector('[data-testid=credit-advanced]').open"),true);
  await reviewCommand(id,'DECIDE',{state:'IN_REVIEW',resolution:'Revisión sintética',notes:'Sólo Emulator'});await reviewCommand(id,'DECIDE',{state:'APPROVED',resolution:'Aprobación sintética',notes:'Sólo Emulator'});
  await browser.clickText('Actualizar guía');await waitNext('Confeccionar contrato');
  const {sendToLogistics,fulfillmentRef}=await import('../src/lib/operationFulfillmentV2Server');
  const sends=await Promise.all([1,2].map(()=>sendToLogistics(db,id,1,actor)));
  assert.equal(sends[0].sentAt,sends[1].sentAt);
  const handoff=await fulfillmentRef(db,id,1).parent.doc('logisticsHandoff').get();
  const record=(await r.draft.collection('submissions').doc(handoff.get('submissionId')).get()).get('purchaseMandate');
  assert.equal(record.number,handoff.get('mandateNumber'));assert.equal(record.product,'Horno Atma');assert.match(record.userAgent,/Chrome/);
  for(const width of [1280,390,320]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});await browser.evaluate(`${guide}.scrollIntoView({block:'start'})`);await browser.overflow('progress '+width);await browser.screenshot('operation-guide-'+width+'.png');}
  await primary();await browser.until("!!document.querySelector('[data-testid=contract-unified-editor]')",'contract editor');
  await browser.change('[aria-label=Cantidad]','1');await select('[aria-label=Condición]','NEW');await browser.change('[aria-label="Primera cuota"]','2026-12-05');await browser.change('[aria-label="Día habitual"]','5');await browser.change('[aria-label="Lugar de emisión"]','Localidad sintética');
  async function inputFor(label:string,value:string){
   const selector=await browser.evaluate<string>(`(()=>{const l=[...document.querySelectorAll('label')].find(el=>el.firstChild?.textContent.trim()===${JSON.stringify(label)}); const field=l?.querySelector('select,input');if(!field)throw Error('Campo ausente: '+${JSON.stringify(label)});field.dataset.atmaField='current';return field.tagName;})()`);
   if(selector==='SELECT')await select('[data-atma-field=current]',value);else await browser.change('[data-atma-field=current]',value);
   await browser.evaluate("delete document.querySelector('[data-atma-field=current]').dataset.atmaField");
  }
  await inputFor('Categoría del producto','C');
  await inputFor('CUIT del proveedor','20123456786');
  await inputFor('Vencimiento único del pagaré','2027-11-05');
  await inputFor('Lugar completo de pago del pagaré','Domicilio demo, Lincoln');
  await select('[aria-label="Canal de aceptación"]','WHATSAPP');
  await browser.change('[aria-label="Fecha y hora de envío de la propuesta"]','2026-10-19T12:00');
  await browser.change('[aria-label="Fecha y hora de aceptación del cliente"]','2026-10-19T13:00');
  await waitNext('guardá los cambios');await browser.clickText('Guardar datos del contrato');await waitNext('Conformidad del cliente');await primary();
  await browser.clickText('Preparar propuesta y mensaje');await browser.until("!!document.querySelector('[aria-label=\"Mensaje de aceptación para el cliente\"]')",'propuesta guardada');
  await browser.change('[aria-label="Referencia de la evidencia de conformidad"]','Respuesta sintética ACEPTO, exclusiva de Emulator');await browser.clickText('Registrar conformidad recibida');await waitNext('Emitir contrato');await primary();
  await browser.until("document.querySelector('[data-testid=emit-contract-pair]')?.disabled===false",'explicit issue allowed');await browser.click('[data-testid=emit-contract-pair]');await waitNext('Dejar vigente el plan de cuotas');await primary();
  await browser.until("document.querySelector('[data-testid=first-installment-payment] button')?.disabled===false",'first payment enabled');await browser.change('[aria-label="Referencia primera cuota"]','PAGO SINTÉTICO SOLO EMULATOR');
  const payment=browser.clickText('Confirmar primera cuota recibida');await browser.delay(200);await browser.command('Page.handleJavaScriptDialog',{accept:true});await payment;await waitNext('Plan de cuotas vigente');
  assert.equal((await financialRef(db,id,1).get()).exists,true);assert.equal((await readDelivery(db,id,1,{uid:actor,admin:true})).state.status,'PREPARING','activation never implies signatures or delivery');
  await browser.evaluate(`${guide}.scrollIntoView({block:'start'})`);await browser.screenshot('operation-guide-active-320.png');
  if(process.env.ATMA_PDF_OUTPUT){
   mkdirSync(process.env.ATMA_PDF_OUTPUT,{recursive:true});
   for(const kind of ['MANDATE','PAGARE'] as const)writeFileSync(process.env.ATMA_PDF_OUTPUT+'/'+kind+'.pdf',await readIssuedDocument(runtime,await getBudgetDocumentationBucket(),id,1,kind,actor));
  }
  const plan=(await financialRef(db,id,1).get()).data()!;
  assert.equal(plan.installments.length,12);assert.equal(plan.accounting.paymentCount,1);assert.equal(plan.accounting.paidByInstallment[0],plan.installments[0].amountCents);
  const counter=(await db.doc(productionPaths.counter).get()).data()!.lastAllocatedSequence;assert.equal(counter,'1');
  assert.equal(JSON.stringify((await r.budget.get()).data()),original);assert.deepEqual(browser.externalFirebase,[]);
  console.log('OPERATION_GUIDE_BROWSER_ACCEPTED_INTAKE_APPLY_DOCS_APPROVAL_EDITOR_CONFORMITY_ISSUE_FIRST_PAYMENT_ACTIVE_1280_390_320=PASS');
 }finally{await browser.close();await server.stop();await admin.app().delete();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
