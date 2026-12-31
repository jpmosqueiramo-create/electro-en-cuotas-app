import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {historicalSalesCommand,historicalSalesCollection} from '../src/lib/historicalSalesServer';
import {createHistoricalShare,createHistoricalGuestShare,historicalComments,revokeHistoricalShare} from '../src/lib/historicalSalesSharingServer';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {GET,POST} from '../src/app/api/seguimiento-ventas/[shareId]/route';
async function main(){
 const db=admin.firestore(),id=randomUUID(),vendorId=randomUUID(),uid='synthetic-'+randomUUID();
 await db.collection('vendedores').doc(vendorId).set({activo:true,nombre:'Vendedor sintético',authUid:uid});
 await historicalSalesCommand(db,{saleId:id,commandId:'create',expectedRevision:0,action:'CREATE',data:{vendorId,clientName:'Cliente ficticio',clientDocument:'PRIVATE-DOC',phone:'PRIVATE-PHONE',product:'Producto sintético',saleDate:'2024-01-01',originalReference:'PRIVATE-REF',notes:'PRIVATE-NOTE',installments:[1,2].map(number=>({number,dueDate:null,amountCents:100000,paidCents:number===1?100:0,paidOn:number===1?'2024-02-01':null}))}},'synthetic-admin');
 let revision=1;
 for(let i=0;i<52;i++)await historicalSalesCommand(db,{saleId:id,commandId:'pay-'+String(i).padStart(2,'0'),expectedRevision:revision++,action:'PAY',data:{installmentNumber:i%2+1,amountCents:100,paidOn:'2024-03-01',kind:'FOLLOW_UP',reference:'PRIVATE-REF'}},'synthetic-admin');
 await historicalSalesCommand(db,{saleId:id,commandId:'undo',expectedRevision:revision++,action:'REVERSE',data:{paymentId:'payment_pay-00',reason:'PRIVATE-REASON'}},'synthetic-admin');
 const accountId=randomUUID(),guestId=randomUUID(),accessToken=randomBytes(32).toString('hex');
 await createHistoricalShare(db,{action:'CREATE',id:accountId,vendorId,saleIds:[id]},'synthetic-admin');
 await createHistoricalGuestShare(db,{action:'CREATE_LINK',id:guestId,vendorId,saleIds:[id],accessToken},'synthetic-admin');
 const before=(await db.collection(historicalSalesCollection).doc(id).get()).data();
 for(const access of [{shareId:accountId,actor:{uid,email:'synthetic@example.invalid',emailVerified:true}},{shareId:guestId,actor:{guestToken:accessToken}}]){
  const first=await historicalComments(db,id,null,access);assert.equal(first.payments.length,50);assert(first.nextPaymentCursor);
  const last=await historicalComments(db,id,null,access,first.nextPaymentCursor,first.paymentRevision);assert.equal(last.payments.length,3);assert.equal(last.nextPaymentCursor,null);
  const payments=[...first.payments,...last.payments];assert.equal(new Set(payments.map(p=>p.id)).size,53);assert.equal(payments.filter(p=>p.reversed).length,1);assert.equal(payments.filter(p=>p.historical).length,1);
  for(const p of payments){assert.deepEqual(Object.keys(p).sort(),['id','installmentNumber','amountCents','paidOn','reversed','historical'].sort());assert.equal(p.amountCents,100);assert.equal(p.paidOn,p.historical?'2024-02-01':'2024-03-01');}
  for(const row of first.installments)assert.equal(payments.filter(p=>p.installmentNumber===row.number&&!p.reversed).reduce((sum,p)=>sum+p.amountCents,0),row.paidCents);
  assert(!JSON.stringify(payments).includes('PRIVATE-'));await assert.rejects(historicalComments(db,id,null,access,'missing',revision));await assert.rejects(historicalComments(db,id,null,access,first.nextPaymentCursor,revision-1));
 }
 assert.deepEqual((await db.collection(historicalSalesCollection).doc(id).get()).data(),before);
 const ctx={params:Promise.resolve({shareId:guestId})},url='http://localhost:3300/api/seguimiento-ventas/'+guestId,headers={Cookie:'ch_historical_link='+accessToken};
 const first=await historicalComments(db,id,null,{shareId:guestId,actor:{guestToken:accessToken}});
 const next=await GET(new Request(url+'?'+new URLSearchParams({saleId:id,paymentCursor:first.nextPaymentCursor!,paymentRevision:String(first.paymentRevision)}),{headers}),ctx);assert.equal(next.status,200);assert.equal((await next.json()).payments.length,3);
 for(const query of [{paymentCursor:'missing'},{saleId:id,paymentCursor:first.nextPaymentCursor!},{saleId:id,paymentCursor:first.nextPaymentCursor!,paymentRevision:'0'},{saleId:randomUUID()}])assert.equal((await GET(new Request(url+'?'+new URLSearchParams(Object.entries(query).filter((entry):entry is [string,string]=>typeof entry[1]==='string')),{headers}),ctx)).status,403);
 for(const action of ['PAY','REVERSE'])assert.equal((await POST(new Request(url,{method:'POST',headers:{...headers,Origin:'http://localhost:3300','Content-Type':'application/json'},body:JSON.stringify({action,saleId:id,commandId:randomUUID(),text:'invalid'})}),ctx)).status,403);
 if(process.env.HISTORY_BROWSER==='1'){
  const browser=await CatalogBrowser.open({origin:'http://localhost:3300',debugPort:19327});
  try{
   await browser.navigate(`/seguimiento-ventas/${guestId}?acceso=enlace#access=${accessToken}`);
   await browser.until("!!document.querySelector('[data-shared-sale]')",'history sale');await browser.click('[data-shared-sale] button');
   await browser.until("document.querySelectorAll('[data-shared-payment]').length===50",'first 50 payments');
   assert.equal(await browser.evaluate("document.body.innerText.includes('Historial parcial')"),true);
   await browser.clickText('Ver pagos anteriores');await browser.until("document.querySelectorAll('[data-shared-payment]').length===53",'all payments');
   assert.equal(await browser.evaluate("document.body.innerText.includes('Historial parcial')"),false);
   assert.equal(await browser.evaluate("document.body.innerText.includes('Anulado · no suma al pagado')&&document.body.innerText.includes('Registro histórico')"),true);
   assert.equal(await browser.evaluate("document.querySelectorAll('[aria-label=\"Plan de cuotas\"] button,[aria-label=\"Plan de cuotas\"] input').length"),0);
   for(const width of [1280,390,320]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.evaluate("document.querySelector('[aria-label=\"Plan de cuotas\"]').scrollIntoView({block:'start'})");await browser.overflow('payments '+width);await browser.screenshot('historical-payments-'+width+'.png');}
   assert.deepEqual(browser.externalFirebase,[]);assert.equal(browser.storageWrites,0);
   console.log('PASS payment history browser: 50+3, partial indication, dates/amounts, annulled/historical labels, read-only controls, desktop/mobile');
  }finally{await browser.close();}
 }
 await historicalSalesCommand(db,{saleId:id,commandId:'new' ,expectedRevision:revision++,action:'PAY',data:{installmentNumber:1,amountCents:100,paidOn:'2024-04-01',kind:'FOLLOW_UP',reference:''}},'synthetic-admin');
 await assert.rejects(historicalComments(db,id,null,{shareId:guestId,actor:{guestToken:accessToken}},first.nextPaymentCursor,first.paymentRevision));
 await revokeHistoricalShare(db,guestId,'synthetic-admin');assert.equal((await GET(new Request(url+'?saleId='+id,{headers}),ctx)).status,403);
 console.log('PASS shared payment history: account/guest, 53 records, same-date pagination, amounts/dates, partials, reversal exclusion, historical attribution, privacy allowlist, stale revisions, foreign sales, revoked links and PAY/REVERSE denied');
 await admin.app().delete();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
