import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {historicalSalesCommand} from '../src/lib/historicalSalesServer';
import {createHistoricalGuestShare,revokeHistoricalShare} from '../src/lib/historicalSalesSharingServer';
import {CatalogBrowser} from './helpers/catalogBrowser';
async function main(){
 const db=admin.firestore(),prefix=randomUUID(),vendorId=prefix+'-vendor',saleIds:string[]=[];
 await db.collection('vendedores').doc(vendorId).set({activo:true,nombre:'Vendedor búsqueda sintético'});
 for(let i=0;i<28;i++){
  const id=prefix+'-'+i;saleIds.push(id);
  await historicalSalesCommand(db,{saleId:id,commandId:'create',expectedRevision:0,action:'CREATE',data:{vendorId,clientDocument:'',phone:'',originalReference:'',notes:'',clientName:i===27?'Ángela sintética':`Cliente sintético ${String(i).padStart(2,'0')}`,product:i===27?'Heladera única':'Lavarropas sintético',saleDate:'2024-01-01',installments:[{number:1,dueDate:null,amountCents:10000,paidCents:i===0?0:1000,paidOn:i===0?null:`2024-02-${String(i+1).padStart(2,'0')}`}]}},'synthetic-admin');
 }
 const id=randomUUID(),accessToken=randomBytes(32).toString('hex');
 await createHistoricalGuestShare(db,{action:'CREATE_LINK',id,vendorId,saleIds,accessToken},'synthetic-admin');
 const browser=await CatalogBrowser.open({origin:'http://localhost:3300',debugPort:19327});
 try{
  await browser.navigate(`/seguimiento-ventas/${id}?acceso=enlace#access=${accessToken}`);
  await browser.until("document.body.innerText.includes('28 de 28 ventas')",'all pages loaded');
  assert.equal(await browser.evaluate("document.querySelectorAll('[data-shared-sale]').length"),25);
  assert.equal(await browser.evaluate("[...document.querySelectorAll('[data-testid=shared-paid-installments]')].every(e=>e.textContent==='Cuotas pagadas: 0 de 1')"),true);
  await browser.change('input[type=search]','angela unica');await browser.until("document.body.innerText.includes('1 de 28 ventas')",'accent-insensitive combined search beyond first page');
  assert.equal(await browser.evaluate("document.querySelector('[data-shared-sale]').getAttribute('data-shared-sale')"),saleIds[27]);
  await browser.click('[data-shared-sale] button');await browser.until("!!document.querySelector('textarea')",'detail');assert.equal(await browser.evaluate("document.querySelector('[data-testid=shared-paid-installments]').textContent"),'Cuotas pagadas: 0 de 1');
  assert.equal(await browser.evaluate("document.querySelectorAll('[data-shared-installment]').length"),1);
  assert.equal(await browser.evaluate("document.querySelectorAll('[data-shared-payment]').length"),1);
  assert.equal(await browser.evaluate("document.querySelector('[data-shared-payment]').innerText.includes('28/2/2024')&&document.querySelector('[data-shared-payment]').innerText.includes('10,00')&&document.querySelector('[data-shared-payment]').innerText.includes('Vigente')"),true);
  assert.equal(await browser.evaluate("document.querySelector('[data-shared-installment]').innerText.includes('Pago parcial')&&document.querySelector('[data-shared-installment]').innerText.includes('Sin fecha informada')&&document.querySelector('[data-shared-installment]').innerText.includes('28/2/2024')"),true);
  assert.equal(await browser.evaluate("document.querySelectorAll('[aria-label=\"Plan de cuotas\"] button,[aria-label=\"Plan de cuotas\"] input').length"),0);
  for(const width of [1280,390,320]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.evaluate("document.querySelector('[aria-label=\"Plan de cuotas\"]').scrollIntoView({block:'start'})");await browser.overflow('readonly plan '+width);await browser.screenshot('historical-plan-'+width+'.png');}
  await browser.clickText('Volver a las ventas');
  assert.equal(await browser.evaluate("document.querySelector('input[type=search]').value"),'angela unica');
  await browser.clickText('Actualizar seguimiento');await browser.until("[...document.querySelectorAll('button')].some(b=>b.textContent==='Actualizar seguimiento'&&!b.disabled)",'refresh complete');
  assert.equal(await browser.evaluate("document.querySelectorAll('[data-shared-sale]').length"),1);
  await browser.clickText('Limpiar búsqueda');
  async function order(value:string){await browser.evaluate(`(()=>{const e=document.querySelector('select');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);}
  await order('payment-desc');await browser.until(`document.querySelector('[data-shared-sale]')?.getAttribute('data-shared-sale')===${JSON.stringify(saleIds[27])}`,'latest payment across pages');
  await order('payment-asc');await browser.until(`document.querySelector('[data-shared-sale]')?.getAttribute('data-shared-sale')===${JSON.stringify(saleIds[1])}`,'oldest payment');
  await browser.clickText('Ver más ventas');assert.equal(await browser.evaluate("[...document.querySelectorAll('[data-shared-sale]')].at(-1).getAttribute('data-shared-sale')"),saleIds[0]);
  await order('name-asc');await browser.until("document.querySelector('[data-shared-sale] h2')?.textContent==='Ángela sintética'",'name ordering');
  await order('product-asc');await browser.until("document.querySelector('[data-shared-sale]')?.innerText.includes('Heladera única')",'product ordering');
  for(const width of [1280,390,320]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.evaluate('window.scrollTo(0,0)');await browser.overflow('seller search '+width);await browser.screenshot('historical-search-'+width+'.png');}
  await browser.change('input[type=search]','inexistente');await browser.until("document.body.innerText.includes('No hay ventas que coincidan')",'empty results');
  await revokeHistoricalShare(db,id,'synthetic-admin');await browser.clickText('Actualizar seguimiento');await browser.until("document.body.innerText.includes('Reabrí el enlace original')",'revocation clears search and data');assert.equal(await browser.evaluate("document.querySelectorAll('[data-shared-sale]').length"),0);
  assert.deepEqual(browser.externalFirebase,[]);assert.equal(browser.storageWrites,0);
  console.log('PASS search browser: 28 synthetic sales, global search/order, dates/nulls, preserved filters/detail/refresh, empty results, desktop/mobile, revoke, no external Firebase');
 }finally{await browser.close();await admin.app().delete();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
