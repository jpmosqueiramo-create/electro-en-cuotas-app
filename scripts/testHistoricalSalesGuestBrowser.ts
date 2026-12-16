import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {historicalSalesCommand,historicalSalesCollection} from '../src/lib/historicalSalesServer';
import {CatalogBrowser} from './helpers/catalogBrowser';
async function main(){
 const db=admin.firestore(),prefix='browser-guest-'+randomUUID(),password='Browser-synthetic-123';
 const adminEmail=process.env.NEXT_PUBLIC_ADMIN_EMAIL!;
 async function user(email:string){const old=await admin.auth().getUserByEmail(email).catch(()=>null);return old?admin.auth().updateUser(old.uid,{password,emailVerified:true,disabled:false}):admin.auth().createUser({email,password,emailVerified:true});}
 const owner=await user(adminEmail);
 const vendorId=prefix+'-vendor',otherVendorId=prefix+'-other';
 await db.collection('vendedores').doc(vendorId).set({activo:true,nombre:'Vendedora navegador sintética'});
 await db.collection('vendedores').doc(otherVendorId).set({activo:true,authUid:prefix+'otheruid',nombre:'Otra vendedora sintética'});
 const saleId=prefix+'-sale',otherSaleId=prefix+'-otherSale';
 for(const [id,vendor,name] of [[saleId,vendorId,'Clienta navegador ficticia'],[otherSaleId,otherVendorId,'Clienta ajena ficticia']])await historicalSalesCommand(db,{saleId:id,commandId:'create',expectedRevision:0,action:'CREATE',data:{vendorId:vendor,clientName:name,clientDocument:'PRIVATE-DNI',phone:'PRIVATE-PHONE',product:'Lavarropas sintético',saleDate:'2024-01-01',originalReference:'PRIVATE-REF',notes:'PRIVATE-ADMIN',installments:[{number:1,dueDate:null,amountCents:10000,paidCents:2000,paidOn:'2024-02-01'}]}},owner.uid);
 const before=(await db.collection(historicalSalesCollection).doc(saleId).get()).data()!;
 const browser=await CatalogBrowser.open({origin:'http://localhost:3300',debugPort:19327});
 try{
  await browser.command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'local auth');
  await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(adminEmail)},${JSON.stringify(password)}).then(()=>true)`);
  await browser.navigate('/admin/ventas-anteriores');await browser.until("!!document.querySelector('[data-testid=historical-sales]')",'admin historical');
  async function choose(label:string,value:string){await browser.evaluate(`(()=>{const l=[...document.querySelectorAll('label')].find(l=>l.textContent.trim().startsWith(${JSON.stringify(label)}));const e=l.querySelector('select');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);}
  // Focus loads all pages so affiliates beyond the first 100 sales are discoverable.
  await browser.evaluate(`(()=>{const l=[...document.querySelectorAll('label')].find(l=>l.textContent.trim().startsWith('Filtrar por vendedor afiliado'));l.querySelector('select').focus();})()`);
  await browser.until(`!!document.querySelector('option[value="vendor:${vendorId}"]')`,'vendor filter');
  await choose('Filtrar por vendedor afiliado','vendor:'+vendorId);
  await browser.until(`document.querySelectorAll('[data-historical-sale]').length===1&&!!document.querySelector('[data-historical-sale="${saleId}"]')`,'only seller sales');
  await choose('Acceso al seguimiento','LINK');
  assert.equal(await browser.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Generar enlace de seguimiento').disabled"),true);
  await browser.click('[aria-label="Compartir seguimiento"] input[type=checkbox]');
  await browser.clickText('Generar enlace de seguimiento');
  await browser.until("!!document.querySelector('input[readonly]')?.value.includes('/seguimiento-ventas/')",'share created');
  const url=await browser.evaluate<string>("document.querySelector('input[readonly]').value");
  assert(!url.includes(vendorId)&&!url.includes('Clienta'));const parsed=new URL(url),path=parsed.pathname+parsed.search+parsed.hash;assert(parsed.hash.startsWith('#access='));assert.equal(parsed.search,'?acceso=enlace');
  await browser.overflow('share desktop');await browser.screenshot('historical-guest-admin-1280.png');
  await browser.evaluate('window.__FIREBASE_SIGN_OUT__().then(()=>true)');await browser.navigate(path);
  await browser.until(`!!document.querySelector('[data-shared-sale="${saleId}"]')`,'guest access without account');
  assert.equal(await browser.evaluate("!!document.querySelector('input[type=password]')"),false);
  assert.equal(await browser.evaluate('location.hash'),'');
  assert.equal(await browser.evaluate("document.cookie.includes('ch_historical_link')"),false);
  await browser.navigate(parsed.pathname+parsed.search);
  await browser.until(`!!document.querySelector('[data-shared-sale="${saleId}"]')`,'guest cookie reload');
  assert.equal(await browser.evaluate("document.querySelectorAll('[data-shared-sale]').length"),1);
  const visible=await browser.evaluate<string>('document.body.innerText');assert(visible.includes('1/2/2024'));assert(!visible.includes('PRIVATE-'));assert(!visible.includes('Clienta ajena'));
  await browser.click(`[data-shared-sale="${saleId}"] button`);await browser.until("!!document.querySelector('textarea')",'seller detail');
  await browser.change('textarea','Conversé con la clienta ficticia. Contactar nuevamente el viernes.');
  // Lost response after a confirmed server write: same command must not duplicate the note.
  await browser.evaluate(`(()=>{const original=window.fetch.bind(window);let once=true;window.fetch=async(input,init)=>{const r=await original(input,init);if(once&&String(input).startsWith('/api/seguimiento-ventas/')&&init?.method==='POST'&&r.ok){once=false;throw Error('Respuesta perdida sintética');}return r;};})()`);
  await browser.clickText('Guardar comentario');await browser.until("document.body.innerText.includes('Respuesta perdida sintética')",'lost reply');
  assert.equal(await browser.evaluate("document.querySelector('textarea').value"),'Conversé con la clienta ficticia. Contactar nuevamente el viernes.');
  await browser.clickText('Guardar comentario');await browser.until("document.body.innerText.includes('Comentario guardado.')",'retry note');
  assert.equal((await db.collection(historicalSalesCollection).doc(saleId).collection('affiliate_comments').get()).size,1);
  await browser.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await browser.overflow('seller mobile');await browser.screenshot('historical-guest-seller-390.png');
  await browser.command('Emulation.setDeviceMetricsOverride',{width:320,height:740,deviceScaleFactor:1,mobile:true});await browser.overflow('seller small mobile');
  await browser.command('Page.reload');await browser.until(`!!document.querySelector('[data-shared-sale="${saleId}"]')`,'reload session');await browser.click(`[data-shared-sale="${saleId}"] button`);await browser.until("document.querySelectorAll('li').length>0&&document.body.innerText.includes('Contactar nuevamente el viernes.')",'persisted comment');
  assert.equal(await browser.evaluate("document.body.innerText.includes('identidad no verificada')"),true);
  await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(adminEmail)},${JSON.stringify(password)}).then(()=>true)`);await browser.navigate('/admin/ventas-anteriores');
  await browser.until("!!document.querySelector('[data-testid=historical-sales]')",'return admin');
  await browser.evaluate(`(()=>{const l=[...document.querySelectorAll('label')].find(l=>l.textContent.trim().startsWith('Filtrar por vendedor afiliado'));l.querySelector('select').focus();})()`);await browser.until(`!!document.querySelector('option[value="vendor:${vendorId}"]')`,'vendor again');await choose('Filtrar por vendedor afiliado','vendor:'+vendorId);
  await browser.until(`document.querySelector('[data-historical-sale="${saleId}"]')?.innerText.includes('Contactar nuevamente el viernes.')`,'comment visible in admin filtered list');
  await browser.click(`[data-historical-sale="${saleId}"] button`);await browser.until("!!document.querySelector('[aria-label=\"Comentarios del vendedor afiliado\"] li')",'admin history');await browser.overflow('admin mobile comment');await browser.evaluate("document.querySelector('[aria-label=\"Comentarios del vendedor afiliado\"]').scrollIntoView({block:'start'})");await browser.screenshot('historical-guest-admin-comment-320.png');
  await browser.clickText('Cerrar detalle');await browser.evaluate("document.querySelector('[aria-label=\"Compartir seguimiento\"] details').open=true");await browser.clickText('Revocar enlace');await browser.until("document.body.innerText.includes('Revocado')",'revoked');
  await browser.evaluate('window.__FIREBASE_SIGN_OUT__().then(()=>true)');await browser.navigate(path);await browser.until("document.body.innerText.includes('Enlace no disponible, vencido o revocado')",'revoked guest link denied');assert.equal(await browser.evaluate("document.querySelectorAll('[data-shared-sale]').length"),0);
  const {affiliateFollowUp,...after}=(await db.collection(historicalSalesCollection).doc(saleId).get()).data()!;assert.equal(affiliateFollowUp.count,1);assert.deepEqual(after,before);
  assert.deepEqual(browser.externalFirebase,[]);assert.equal(browser.storageWrites,0);
  console.log('PASS guest browser: admin explicit opt-in, no-account access, fragment removed, HttpOnly scoped cookie/reload, scope, dates, response-loss retry, unverified attribution/admin history, revoke, desktop/390/320, no external Firebase or financial changes');
 }finally{await browser.close();await admin.app().delete();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
