import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {GET as affiliateCatalog} from '../src/app/api/afiliado/catalogo/route';
import {GET as publicDetail} from '../src/app/api/catalogo/[id]/route';
import {catalogVisibilityPath} from '../src/lib/catalogVisibility';
import {catalogShareUrl} from '../src/lib/catalogShareUrl';
import {publicFixture,publicSensitivePaths} from './helpers/catalogC4Fixtures';
import {CatalogBrowser} from './helpers/catalogBrowser';
async function main(){
 const db=admin.firestore(),prefix='share-'+randomUUID(),password='Synthetic-catalog-123';
 async function user(kind:string,verified=true){const email=prefix+'-'+kind+'@example.invalid';const u=await admin.auth().createUser({email,password,emailVerified:verified});const r=await fetch('http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});assert.equal(r.status,200);return {...u,token:(await r.json()).idToken as string};}
 const seller=await user('seller'),client=await user('client'),unverified=await user('unverified',false);
 const vendor=db.collection('vendedores').doc(prefix);await vendor.set({activo:true,authUid:seller.uid,nombre:'Vendedor sintético'});await db.collection('vendedores').doc(prefix+'-unverified').set({activo:true,authUid:unverified.uid});
 await db.doc(catalogVisibilityPath).set({schemaVersion:1,homeVisible:false,revision:1});
 const id=prefix+'-published',hidden=prefix+'-unpublished',expired=prefix+'-expired',consultation=prefix+'-consultation';
 const offer={cash:100000,cashEnabled:true,net:80000,plans:[{count:3,payment:123456,total:370368,cftea:20,calendar:'ENTREGA_30D',days:[0,30,60]}],from:'2000-01-01',until:'2099-12-31',territory:'Zona sintética',availability:'Sujeto a confirmación'};
 const product={...publicFixture(id,'Producto compartible sintético'),planesPublicados:[{cuotas:3,cuotaEstimada:99999}],offer,estimatedPlanCounts:[],enabledPlanCounts:[3],costo:777,proveedor:'PRIVATE-PROVIDER'};
 await db.collection('catalogo_publico').doc(id).set(product);
 await db.collection('catalogo_publico').doc(hidden).set({...product,referenciaId:hidden,publicado:false});
 await db.collection('catalogo_publico').doc(expired).set({...product,referenciaId:expired,nombre:'Oferta vencida sintética',offer:{...offer,until:'2001-01-01'}});
 await db.collection('catalogo_publico').doc(consultation).set({...publicFixture(consultation,'Consulta sintética'),planesPublicados:[]});
 await db.collection('productos').doc(prefix+'-private').set({nombre:'PRIVATE-CATALOG',costo:999,publicado:false});
 const req=(token?:string)=>new Request('http://localhost:3300/api/afiliado/catalogo',{headers:token?{Authorization:'Bearer '+token}:{}});
 for(const token of [undefined,client.token,unverified.token])assert.equal((await affiliateCatalog(req(token))).status,403);
 const response=await affiliateCatalog(req(seller.token));assert.equal(response.status,200);const items=(await response.json()).items;
 assert(!items.some((p:{referenciaId:string})=>p.referenciaId===hidden));const published=items.find((p:{referenciaId:string})=>p.referenciaId===id);assert.deepEqual(publicSensitivePaths(items),[]);assert.equal(JSON.stringify(items).includes('PRIVATE-'),false);
 const detail=await publicDetail(new Request('http://localhost:3300/api/catalogo/'+id),{params:Promise.resolve({id})});assert.equal(detail.status,200);assert.deepEqual(published,await detail.json());assert.equal(published.planesPublicados[0].cuotaEstimada,1234.56);
 assert.equal(items.find((p:{referenciaId:string})=>p.referenciaId===expired).planesPublicados.length,0);assert.equal(items.find((p:{referenciaId:string})=>p.referenciaId===consultation).planesPublicados.length,0);
 assert.equal((await publicDetail(new Request('http://localhost:3300'),{params:Promise.resolve({id:hidden})})).status,404);
 assert.equal(catalogShareUrl(id),'https://www.cuentahogar.com.ar/servicio-de-compra/'+id);assert.throws(()=>catalogShareUrl('../secret'));
 await vendor.update({activo:false});assert.equal((await affiliateCatalog(req(seller.token))).status,403);await vendor.update({activo:true});
 if(process.env.AFFILIATE_SHARE_BROWSER==='1'){
  const browser=await CatalogBrowser.open({origin:'http://localhost:3300',debugPort:19327});
  try{
   await browser.navigate('/servicio-de-compra');await browser.until("!!document.querySelector('#contacto')&&performance.getEntriesByType('resource').some(e=>e.name.endsWith('/api/catalogo-visibilidad'))",'hidden public catalog');assert.equal(await browser.evaluate("!!document.querySelector('[data-testid=service-public-catalog]')"),false);
   await browser.navigate('/login-afiliado');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'auth');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(seller.email)},${JSON.stringify(password)}).then(()=>true)`);await browser.navigate('/afiliado/catalogo');await browser.until(`!!document.querySelector('[data-affiliate-reference="${id}"]')`,'published seller catalog');
   assert.equal(await browser.evaluate(`document.querySelector('[data-affiliate-reference="${id}"]').innerText.includes('1.234,56')`),true);assert.equal(await browser.evaluate(`!!document.querySelector('[data-affiliate-reference="${hidden}"]')`),false);
   assert.equal(await browser.evaluate(`document.querySelector('[data-affiliate-reference="${expired}"]').innerText.includes('Sin cuotas publicadas vigentes')`),true);
   const share=await browser.evaluate<string>(`document.querySelector('[data-affiliate-reference="${id}"] a[aria-label^="Compartir por WhatsApp"]').href`);const message=new URL(share).searchParams.get('text')!;assert(message.includes(catalogShareUrl(id)));assert(!message.includes(seller.uid));assert(!message.includes('99999'));assert(!message.includes('PRIVATE-'));
   await browser.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copiedProduct=value;}}})");await browser.evaluate(`([...document.querySelector('[data-affiliate-reference="${id}"]').querySelectorAll('button')].find(b=>b.textContent==='Copiar enlace')).click()`);await browser.until("document.body.innerText.includes('Enlace copiado.')",'copy confirmation');assert.equal(await browser.evaluate('window.__copiedProduct'),catalogShareUrl(id));
   await browser.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied')}}})");await browser.evaluate(`([...document.querySelector('[data-affiliate-reference="${id}"]').querySelectorAll('button')].find(b=>b.textContent==='Copiar enlace')).click()`);await browser.until(`!!document.querySelector('[data-affiliate-reference="${id}"] input[readonly]')`,'manual copy fallback');
   for(const width of [1280,390,320]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.evaluate(`document.querySelector('[data-affiliate-reference="${id}"]').scrollIntoView({block:'start'})`);await browser.overflow('seller share '+width);await browser.screenshot('affiliate-product-share-'+width+'.png');}
   await browser.evaluate('window.__FIREBASE_SIGN_OUT__().then(()=>true)');await browser.navigate('/servicio-de-compra/'+id);await browser.until("document.body.innerText.includes('1.234,56')",'anonymous shared detail with current amount');assert.equal(await browser.evaluate("!!document.querySelector('input[type=password]')"),false);assert.equal(await browser.evaluate("document.body.innerText.includes('PRIVATE-')"),false);
   for(const width of [1280,390,320]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.overflow('client share '+width);}
   assert.deepEqual(browser.externalFirebase,[]);assert.equal(browser.storageWrites,0);
  }finally{await browser.close();}
 }
 assert.deepEqual((await db.collection('catalogo_publico').doc(id).get()).data(),product);assert.equal((await db.doc(catalogVisibilityPath).get()).get('homeVisible'),false);
 await db.collection('catalogo_publico').doc(id).update({publicado:false});assert.equal((await publicDetail(new Request('http://localhost:3300'),{params:Promise.resolve({id})})).status,404);
 await admin.auth().updateUser(seller.uid,{disabled:true});assert.equal((await affiliateCatalog(req(seller.token))).status,403);
 console.log('PASS affiliate sharing: hidden public catalog, active verified seller only, published products only, current detail parity/no stale prices, no private fields, revoked seller/unpublished detail denied; browser copy/fallback/WhatsApp URL/anonymous client/desktop/mobile without sending messages');await admin.app().delete();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
