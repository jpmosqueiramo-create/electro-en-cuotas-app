import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {admin} from '../src/lib/firebaseAdmin';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {adminEmail,adminPassword} from './helpers/adminSolicitudesFixtures';
import {historicalSalesCollection,historicalSaleDetail} from '../src/lib/historicalSalesServer';
export async function testHistoricalSalesBrowser(){
 const db=admin.firestore();await admin.auth().createUser({email:adminEmail,password:adminPassword,emailVerified:true});const browser=await CatalogBrowser.open();
 try{
  await browser.command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'Emulator auth');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(adminEmail)},${JSON.stringify(adminPassword)}).then(()=>true)`);
  await browser.navigate('/admin/ventas-anteriores');await browser.until("!!document.querySelector('[data-testid=historical-sales]')",'historical module');await browser.clickText('Cargar venta anterior');
  for(const [name,value]of [['clientName','María Pérez'],['product','Lavarropas anterior'],['saleDate','2024-01-01']] as const)await browser.change(`[name=${name}]`,value);
  assert.equal(await browser.evaluate("document.querySelectorAll('[data-historical-installment]').length"),12);
  assert.equal(await browser.evaluate("document.querySelectorAll('[data-testid=historical-create] input[type=date]').length"),13);
  for(let number=1;number<=12;number++)await browser.change(`[aria-label="Importe cuota ${number}"]`,'100');
  await browser.change('[aria-label="Fecha de pago cuota 1"]','2024-02-01');
  await browser.overflow('historical import desktop');await browser.screenshot('historical-import-1280.png');await browser.clickText('Revisar venta');await browser.until("!!document.querySelector('[data-testid=historical-confirm]')",'review import');await browser.evaluate(`(()=>{const original=window.fetch.bind(window);let arm=true,failNext=false;window.fetch=async(input,init)=>{const url=String(input);if(url==='/api/admin/ventas-anteriores'&&init?.method==='POST'){const r=await original(input,init);if(arm&&r.ok){arm=false;failNext=true;}return r;}if(failNext&&url==='/api/admin/ventas-anteriores'){failNext=false;return new Response(JSON.stringify({error:'Interrupción sintética tras guardar'}),{status:503,headers:{'Content-Type':'application/json'}});}return original(input,init);};})()`);await browser.clickText('Confirmar carga de venta anterior');await browser.until("document.body.innerText.includes('Interrupción sintética tras guardar')",'retry after saved response');await browser.clickText('Confirmar carga de venta anterior');await browser.until("!!document.querySelector('[data-testid=historical-detail]')&&!document.querySelector('[data-testid=historical-create]')",'saved historical sale');
  const sale=(await db.collection(historicalSalesCollection).get()).docs[0];assert.equal((await db.collection(historicalSalesCollection).get()).size,1);assert.equal((await sale.ref.collection('commands').get()).size,1);let detail=(await historicalSaleDetail(db,sale.id,null))!;assert.equal(detail.summary.paidCents,10000);assert.equal(detail.summary.balanceCents,110000);assert.equal(detail.lastPaidOnByInstallment[0],'2024-02-01');assert(detail.installments.every(row=>row.dueDate===null));assert.equal(detail.summary.overdueCount,0);assert.equal(detail.payments[0].kind,'HISTORICAL');
  await browser.clickText('Registrar pago de cuota 3');await browser.clickText('Confirmar pago de cuota 3');await browser.until("document.body.innerText.includes('Pago registrado.')",'follow up payment');detail=(await historicalSaleDetail(db,sale.id,null))!;assert.equal(detail.summary.balanceCents,100000);const payment=detail.payments.find(p=>p.kind==='FOLLOW_UP')!;assert.ok(payment);
  await browser.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await browser.navigate('/admin/ventas-anteriores');await browser.until("document.querySelectorAll('[data-historical-sale]').length===1",'persisted historical list');await browser.change('[aria-label="Buscar venta anterior"]','perez maria');assert.equal(await browser.evaluate("document.querySelectorAll('[data-historical-sale]').length"),1);await browser.clickText('Ver cuotas de María Pérez');await browser.until("!!document.querySelector('[data-tracked-installment=\"3\"]')",'mobile detail');assert.ok(await browser.evaluate("document.querySelector('[data-tracked-installment=\"1\"]').textContent.includes('1/2/2024')"));
  await browser.evaluate("document.querySelector('[data-testid=historical-detail]').scrollIntoView({block:'start'})");await browser.overflow('historical detail mobile');await browser.screenshot('historical-detail-390.png');
  await browser.evaluate("document.querySelector('[data-testid=historical-detail] details').open=true");await browser.clickText('Corregir este pago',`document.querySelector('[data-historical-payment="${payment.id}"]')`);await browser.change(`[data-historical-payment="${payment.id}"] input`,'Corrección sintética de la fecha');await browser.clickText('Confirmar corrección',`document.querySelector('[data-historical-payment="${payment.id}"]')`);await browser.until("document.body.innerText.includes('Pago revertido.')",'payment correction');assert.equal((await historicalSaleDetail(db,sale.id,null))!.summary.balanceCents,110000);
  await browser.overflow('historical correction mobile');for(const root of ['presupuestos_v2','ledger_movimientos','ledger_comisiones_movimientos'])assert.equal((await db.collection(root).get()).size,0,root);assert.deepEqual(browser.externalFirebase,[]);assert.equal(browser.storageWrites,0);
  await db.collection('vendedores').doc('vendor-usd').set({activo:true,nombre:'Afiliado de prueba',email:'demo@example.test'});
  await browser.clickText('Cargar venta anterior');
  async function choose(label:string,value:string){
    await browser.evaluate(`(()=>{const element=[...document.querySelectorAll('label')].find(l=>l.textContent.trim().startsWith(${JSON.stringify(label)})).querySelector('select');element.value=${JSON.stringify(value)};element.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  }
  await browser.until("!!document.querySelector('option[value=vendor-usd]')",'vendedores disponibles');await choose('Vendedor afiliado','vendor-usd');
  await choose('Cantidad de cuotas','8');await choose('Moneda de las cuotas','USD');
  assert.equal(await browser.evaluate("document.querySelectorAll('[data-historical-installment]').length"),8);
  for(const [k,v] of [['clientName','Cliente USD'],['product','Producto USD'],['saleDate','2024-01-01']])await browser.change('[name='+k+']',v);
  for(let n=1;n<=8;n++)await browser.change(`[aria-label="Importe cuota ${n}"]`,'100');
  await browser.clickText('Revisar venta');await browser.clickText('Confirmar carga de venta anterior');
  await browser.until("document.querySelector('[data-testid=historical-detail]')?.innerText.includes('Cliente USD')",'USD persisted');
  await browser.clickText('Registrar pago de cuota 1');
  await browser.change('[aria-label="Importe del pago"]','80');
  await browser.change('[data-testid=historical-payment-form] input[type=number]:not([aria-label])','125000');
  await browser.clickText('Confirmar pago de cuota 1');await browser.until("document.body.innerText.includes('Pago registrado.')",'USD paid in pesos');
  const usdDoc=(await db.collection(historicalSalesCollection).where('clientName','==','Cliente USD').get()).docs[0];
  const usd=await historicalSaleDetail(db,usdDoc.id,null);
  assert.equal(usd?.vendorId,'vendor-usd');assert.equal(usd?.summary.balanceCents,72000);assert.equal(usd?.payments[0].receivedArsCents,12500000);
  await browser.clickText('Registrar pago de cuota 2');
  assert.equal(await browser.evaluate(`document.querySelector('[aria-label="Importe del pago"]').value`),'120');
  await browser.change('[data-testid=historical-payment-form] input[type=number]:not([aria-label])','180000');
  await browser.clickText('Confirmar pago de cuota 2');
  await browser.until("!document.querySelector('[data-testid=historical-payment-form]')",'pago con arrastre guardado');
  const updated=await historicalSaleDetail(db,usdDoc.id,null);
  assert.deepEqual(updated?.paidByInstallment.slice(0,2),[10000,10000]);
  await browser.change('[aria-label="Buscar venta anterior"]','');
  await choose('Ordenar ventas por','recordedAt');
  await browser.until("document.querySelector('[data-historical-sale]')?.innerText.includes('Cliente USD') && document.querySelector('[data-historical-sale]')?.innerText.includes('Recibido en pesos')",'último cobro registrado');
  await choose('Ordenar ventas por','paidOn');
  await browser.until("document.querySelector('[data-historical-sale]')?.innerText.includes('Fecha de pago')",'último pago del cliente');
  await choose('Estado de cuotas','OVERDUE');
  await browser.until("document.querySelectorAll('[data-historical-sale]').length===1 && document.querySelector('[data-historical-sale]').innerText.includes('María Pérez') && document.querySelector('[data-historical-sale]').innerText.includes('Con cuotas vencidas')",'solo ventas con saldo y sin cobros recientes');
  console.log('HISTORICAL_SALES_BROWSER_CREATE_PAID_DATES_PARTIAL_FOLLOWUP_REVERSAL_SEARCH_RELOAD_1280_390=PASS');
 }finally{await browser.close();}
}
