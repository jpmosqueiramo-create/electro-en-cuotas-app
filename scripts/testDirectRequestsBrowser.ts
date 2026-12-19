import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {admin} from '../src/lib/firebaseAdmin';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {guideTestOwner,syntheticPassword} from './testDispatchGuidesEmulator';
import {seedDirectProduct} from './testDirectRequestsEmulator';
import {addressPayload} from './testContractV2';
async function main(){
 const {owner}=await guideTestOwner(),input=await seedDirectProduct();
 const browser=await CatalogBrowser.open({origin:'http://localhost:3000',debugPort:19328});
 const select=async(name:string,value:string)=>browser.evaluate(`(()=>{const s=document.querySelector('[name="${name}"]');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 try{
  await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'login');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(owner.email)},${JSON.stringify(syntheticPassword)}).then(()=>true)`);
  await browser.navigate('/admin/solicitudes');await browser.until("!!document.querySelector('a[href=\"/admin/solicitudes/directa\"]')",'direct request entry');await browser.click('a[href="/admin/solicitudes/directa"]');
  await browser.until(`!!document.querySelector('option[value="${input.productId}"]')&&!document.querySelector('fieldset').disabled`,'catalog loaded');
  await select('productId',input.productId);await select('plan','8');
  for(const key of ['name','whatsapp','locality'] as const)await browser.change(`[name="${key}"]`,input[key]);
  await browser.clickText('Revisar solicitud');await browser.until("!!document.querySelector('[aria-label=\"Condiciones de la solicitud\"]')",'preview');
  await browser.click('input[type=checkbox]');await browser.change('[name="name"]','Persona sintética navegador');assert.equal(await browser.evaluate("!!document.querySelector('[aria-label=\"Condiciones de la solicitud\"]')"),false,'Editing invalidates approval');
  await browser.clickText('Revisar solicitud');await browser.until("!!document.querySelector('[aria-label=\"Condiciones de la solicitud\"]')",'new preview');
  for(const width of [1280,390]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.overflow('direct admin '+width);await browser.screenshot('direct-admin-'+width+'.png');}
  await browser.click('input[type=checkbox]');await browser.clickText('Crear solicitud y enlace');await browser.until("document.body.innerText.includes('Solicitud preparada')",'created');
  const link=await browser.evaluate<string>("document.querySelector('input[readonly]').value");const target=new URL(link);const requestId=target.pathname.split('/').at(-1)!;
  const index=(await admin.firestore().collection('contractClientDataRequests').doc(requestId).get()).data()!;
  await browser.evaluate('window.__FIREBASE_SIGN_OUT__().then(()=>true)');await browser.navigate(target.pathname+target.hash);await browser.until("!!document.querySelector('[data-testid=direct-conditions]')",'public terms');
  assert.equal(await browser.evaluate('location.hash'),'');assert.ok(!await browser.evaluate("document.body.innerText.includes('PROVEEDOR-SINTETICO-PRIVADO')"));
  for(const [key,value] of Object.entries(addressPayload.personalData)){if(key==='province')await select(key,value);else await browser.change(`[name="${key}"]`,value);}
  await browser.change('input[inputmode="decimal"]','120000');
  await browser.click('[aria-label="Autorizo la compra del producto"]');await browser.click('[aria-label="Autorizo el tratamiento de mis datos"]');
  assert.equal(await browser.evaluate("document.querySelector('button[type=submit]').disabled"),true);
  await browser.click('[data-testid=direct-conditions] input[type=checkbox]');
  for(const width of [1280,390]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.overflow('direct public '+width);await browser.screenshot('direct-client-'+width+'.png');}
  await browser.clickText('Enviar datos');await browser.until("!!document.querySelector('[data-testid=client-data-success]')",'data received');
  const r=admin.firestore().collection('presupuestos_v2').doc(index.budgetId);assert.equal((await r.collection('contracts').doc('v1').collection('submissions').doc(requestId).get()).get('personalData.fullName'),addressPayload.personalData.fullName);assert.equal((await r.collection('acceptances').doc('1').get()).exists,false);
  await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'admin login');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(owner.email)},${JSON.stringify(syntheticPassword)}).then(()=>true)`);
  await browser.navigate('/admin/solicitudes/solicitudes_cuenta/budget_manual_'+index.budgetId);await browser.until("document.body.innerText.includes('Datos recibidos')&&document.body.innerText.includes('Plan solicitado: 8')",'admin review');
  await browser.evaluate('window.confirm=()=>true');await browser.clickText('Preparar nuevo enlace de datos');await browser.until("!!document.querySelector('input[readonly]')",'renewed direct link');
  const renewed=new URL(await browser.evaluate<string>("document.querySelector('input[readonly]').value"));
  assert.equal((await r.collection('versions').get()).size,1,'Renewing does not duplicate the budget');
  await browser.clickText('Revocar enlace directo');await browser.until("document.body.innerText.includes('Revocado')",'revoked');
  await browser.navigate(renewed.pathname+renewed.hash);await browser.until("document.body.innerText.includes('El enlace no está disponible.')",'revoked form denied');
  assert.deepEqual(browser.externalFirebase,[]);assert.equal(browser.storageWrites,0);console.log('DIRECT_REQUESTS_BROWSER=PASS: Solicitudes entry, catalog/plan, approval reset, creation, anonymous form, conditions, personal data, administrator recovery, desktop/mobile, no production traffic');
 }finally{await browser.close();await admin.app().delete();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
