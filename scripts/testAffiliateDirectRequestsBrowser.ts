import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {admin} from '../src/lib/firebaseAdmin';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {sellerFixture,sellerPassword,publishedFixture} from './testAffiliateDirectRequestsEmulator';
import {guideTestOwner,syntheticPassword} from './testDispatchGuidesEmulator';
import {addressPayload} from './testContractV2';
async function main(){
 const {owner}=await guideTestOwner(),seller=await sellerFixture(),other=await sellerFixture(),{input}=await publishedFixture();
 const browser=await CatalogBrowser.open({origin:'http://localhost:3000',debugPort:19329});
 const select=async(name:string,value:string)=>browser.evaluate(`(()=>{const s=document.querySelector('[name="${name}"]');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 async function login(email:string,password:string){await browser.navigate('/login-afiliado');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'auth');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(email)},${JSON.stringify(password)}).then(()=>true)`);}
 try{
  await login(seller.email!,sellerPassword);await browser.navigate('/afiliado/catalogo');await browser.until(`!!document.querySelector('[data-affiliate-reference="${input.productId}"]')`,'published reference');
  await browser.evaluate(`([...document.querySelector('[data-affiliate-reference="${input.productId}"]').querySelectorAll('button')].find(b=>b.textContent==='Crear solicitud directa')).click()`);await browser.until("!!document.querySelector('[data-testid=affiliate-direct-request]')",'seller form');
  for(const key of ['name','whatsapp','locality'] as const)await browser.change(`[name="${key}"]`,input[key]);await browser.clickText('Revisar solicitud');await browser.until("!!document.querySelector('[data-testid=affiliate-direct-preview]')",'preview');
  await browser.click('input[type=checkbox]');await browser.change('[name=name]','Cliente ficticio del vendedor');assert.equal(await browser.evaluate("!!document.querySelector('[data-testid=affiliate-direct-preview]')"),false);
  await browser.clickText('Revisar solicitud');await browser.until("!!document.querySelector('[data-testid=affiliate-direct-preview]')",'new preview');
  for(const width of [1280,390,320]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.overflow('seller direct '+width);await browser.screenshot('affiliate-direct-form-'+width+'.png');}
  await browser.click('input[type=checkbox]');await browser.clickText('Crear enlace para el cliente');await browser.until("!!document.querySelector('[aria-label=\"Enlace de solicitud directa\"]')",'created');
  const target=new URL(await browser.evaluate<string>("document.querySelector('[aria-label=\"Enlace de solicitud directa\"]').value")),requestId=target.pathname.split('/').at(-1)!;
  await browser.until("document.querySelector('[data-testid=affiliate-direct-history]').innerText.includes('Cliente ficticio del vendedor')",'own history');
  await browser.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copiedDirect=value;}}})");await browser.clickText('Copiar enlace');assert.equal(await browser.evaluate('window.__copiedDirect'),target.href);
  const index=(await admin.firestore().collection('contractClientDataRequests').doc(requestId).get()).data()!,source=admin.firestore().collection('solicitudes_cuenta').doc('budget_manual_'+index.budgetId);assert.equal((await source.get()).get('afiliadoAuthUid'),seller.uid);
  await browser.evaluate('window.__FIREBASE_SIGN_OUT__().then(()=>true)');await login(other.email!,sellerPassword);await browser.navigate('/afiliado/catalogo');await browser.until("document.body.innerText.includes('Todavía no preparaste solicitudes directas.')",'other seller empty history');assert.equal(await browser.evaluate("document.body.innerText.includes('Cliente ficticio del vendedor')"),false);
  await browser.evaluate('window.__FIREBASE_SIGN_OUT__().then(()=>true)');await browser.navigate(target.pathname+target.hash);await browser.until("!!document.querySelector('[data-testid=direct-conditions]')",'client public form');
  assert.equal(await browser.evaluate('location.hash'),'');for(const text of ['PRIVATE-DESCRIPTION','PROVEEDOR-SINTETICO-PRIVADO'])assert.equal(await browser.evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`),false);
  for(const [key,value] of Object.entries(addressPayload.personalData)){if(key==='province')await select(key,value);else await browser.change(`[name="${key}"]`,value);}await browser.change('input[inputmode="decimal"]','120000');await browser.click('[aria-label="Autorizo la compra del producto"]');await browser.click('[aria-label="Autorizo el tratamiento de mis datos"]');await browser.click('[data-testid=direct-conditions] input[type=checkbox]');await browser.clickText('Enviar datos');await browser.until("!!document.querySelector('[data-testid=client-data-success]')",'client data');
  await login(owner.email!,syntheticPassword);await browser.navigate('/admin/solicitudes/solicitudes_cuenta/budget_manual_'+index.budgetId);await browser.until("document.body.innerText.includes('Datos recibidos')&&document.body.innerText.includes('Origen: vendedor afiliado')",'admin review and attribution');
  assert.equal((await admin.firestore().collection('presupuestos_v2').doc(index.budgetId).collection('acceptances').doc('1').get()).exists,false);assert.deepEqual(browser.externalFirebase,[]);assert.equal(browser.storageWrites,0);
  console.log('AFFILIATE_DIRECT_BROWSER=PASS: published-only selector, preview approval invalidation, own request/link/copy, separate seller history, anonymous full intake, administrator review/attribution, desktop/mobile, no external Firebase or messages');
 }finally{await browser.close();await admin.app().delete();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
