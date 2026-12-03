import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {admin} from '../src/lib/firebaseAdmin';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {adminEmail,adminPassword} from './helpers/adminSolicitudesFixtures';
import {createCatalogReferenceDraft,buildCatalogReferencePrivatePatch} from '../src/lib/catalogReferenceEditor';
async function main(){
 const db=admin.firestore();
 assert.equal((await db.collection('productos').get()).size,0,'Use fresh demo emulators for supplier filter browser test');
 try {await admin.auth().createUser({email:adminEmail,password:adminPassword,emailVerified:true});}catch(e){if((e as {code?:string}).code!=='auth/email-already-exists')throw e;}
 const fixtures=[['filter-old','Lavarropas demo viejo','Proveedor Uno'],['filter-new','Lavarropas demo nuevo','Proveedor Dos'],['filter-fridge','Heladera demo',' Proveedor Uno '],['filter-none','Producto demo sin proveedor','']];
 for(const [id,nombre,proveedor] of fixtures){const draft=createCatalogReferenceDraft();Object.assign(draft,{nombre,proveedor,costoProveedor:'448199'});await db.doc(`productos/${id}`).set({...buildCatalogReferencePrivatePatch(draft),activo:false,publicado:false});}
 const snapshot=async()=>Promise.all(fixtures.map(async([id])=>(await db.doc(`productos/${id}`).get()).data()));
 const before=await snapshot();
 const browser=await CatalogBrowser.open({origin:process.env.CATALOG_FILTER_TEST_ORIGIN,debugPort:process.env.CATALOG_FILTER_TEST_DEBUG_PORT?Number(process.env.CATALOG_FILTER_TEST_DEBUG_PORT):undefined});
 try{
 await browser.command('Network.setBlockedURLs',{urls:['https://*.googleapis.com/*','https://api.openai.com/*']});
 await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'auth');
 await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(adminEmail)},${JSON.stringify(adminPassword)}).then(()=>true)`);
 for(const [name,width,height] of [['desktop',1280,800],['mobile',390,844],['mobile-small',320,740]] as const){
  await browser.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:name!=='desktop'});
  await browser.navigate('/admin/productos');
  await browser.until("!![...document.querySelectorAll('label')].find(x=>x.querySelector(':scope > span')?.textContent==='Proveedor')?.querySelector('select')&&document.querySelectorAll('[data-reference-row]').length>=4",'filter loaded');
  const select="[...document.querySelectorAll('label')].find(x=>x.querySelector(':scope > span')?.textContent==='Proveedor').querySelector('select')";
  const choose=async(value:string)=>{await browser.evaluate(`(()=>{const s=${select};Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,${JSON.stringify(value)});s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);};
  const ids=()=>browser.evaluate<string[]>("[...document.querySelectorAll('[data-reference-row]')].map(x=>x.dataset.referenceRow).sort()");
  assert.equal(await browser.evaluate(`(${select}).options.length`),4);
  await choose(JSON.stringify('Proveedor Uno'));await browser.until("document.querySelectorAll('[data-reference-row]').length===2",'supplier one');assert.deepEqual(await ids(),['filter-fridge','filter-old']);
  await browser.field('Buscar referencia','Lavarropas');await browser.until("document.querySelectorAll('[data-reference-row]').length===1",'combined search');assert.deepEqual(await ids(),['filter-old']);
  await choose(JSON.stringify('Proveedor Dos'));await browser.until("!!document.querySelector('[data-reference-row=filter-new]')",'supplier two');assert.deepEqual(await ids(),['filter-new']);
  await choose('missing');await browser.until("document.body.innerText.includes('No hay coincidencias')",'empty results');assert.deepEqual(await ids(),[]);
  await browser.field('Buscar referencia','');await browser.until("!!document.querySelector('[data-reference-row=filter-none]')",'missing supplier');assert.deepEqual(await ids(),['filter-none']);
  await browser.clickText('Restablecer filtros');await browser.until("document.querySelectorAll('[data-reference-row]').length===4",'reset all');
  await browser.overflow(`filter ${name}`);await browser.screenshot(`filter-${name}.png`);
  console.log(`SUPPLIER_FILTER_${name.toUpperCase()} = PASS`);
 }
 assert.deepEqual(await snapshot(),before);assert.deepEqual(browser.externalFirebase,[]);assert.equal(browser.storageWrites,0);console.log('NO_PRODUCT_MUTATIONS = PASS; EXTERNAL_FIREBASE_REQUESTS = 0');
 }finally{await browser.close();await admin.app().delete();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
