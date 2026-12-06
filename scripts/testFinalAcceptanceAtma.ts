import './helpers/requireSafeEmulatorEnvironment';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {catalogEconomicsTestRuntime} from '../src/lib/productionV2/catalogEconomicsTestPackage';
import {startProductionBrowserServer} from './helpers/productionAdapterBrowserServer';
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
 const db=admin.firestore(),actor='atma-test';
 await saveLoopTariffs(db,loopReferenceTariffs,0,actor);
 const f=await productionReadyFixture(actor,true,true);
 const cmd=async(action:string,data:Record<string,unknown>)=>contractCommand(db,f.id,1,{action,commandId:randomUUID(),expectedRevision:(await f.r.draft.get()).get('revision'),...data},actor);
 const {draft:d}=await cmd('RETURN_TO_DRAFT',{reason:'Prueba de aceptación final'});
 // Give all three synthetic origin snapshots the same example product.
 const b=(await f.r.budget.get()).data()!,a=(await f.r.acceptance.get()).data()!;
 b.options.find((o:{optionId:string})=>o.optionId===a.acceptedOptionId).referenceSnapshot.nombre='Horno Atma';
 await Promise.all([f.r.budget.update({options:b.options}),f.r.acceptance.update({'optionSnapshot.referenceSnapshot.nombre':'Horno Atma'}),f.r.draft.update({'acceptedReferenceSnapshot.nombre':'Horno Atma'})]);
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
   }finally{await browser.close();}
  }finally{await server.stop();}
 }
 const result=await step('accept',view.phrase);assert(result.acceptedAt);assert.equal((await step('accept',view.phrase)).acceptedAt,result.acceptedAt);
 const loaded=await getContract(db,f.id,1);assert(loaded.clientConformity?.confirmed);
 assert.equal(assertLoopContractForIssuance(loaded.draft!).acceptanceChannel,'WEB_LINK');
 const receipts=await db.collection(b.sourceCollection).doc(b.solicitudId).collection('aceptacionesFinales').get();
 assert.equal(receipts.size,1);assert.equal(receipts.docs[0].get('sentAt'),sent.sentAt);assert.equal(receipts.docs[0].get('text'),view.phrase);
 console.log('Atma: contrato, anexos I a III y pagaré revisados. Envío y aceptación registrados en la solicitud. Reintento sin duplicado.');
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
