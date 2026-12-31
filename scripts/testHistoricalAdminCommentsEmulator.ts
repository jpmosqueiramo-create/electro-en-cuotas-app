import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {historicalSalesCommand,historicalSalesCollection} from '../src/lib/historicalSalesServer';
import {createHistoricalShare,createHistoricalGuestShare,historicalComments,revokeHistoricalShare} from '../src/lib/historicalSalesSharingServer';
import {historicalCommentAuthor} from '../src/lib/historicalSalesSharing';
import {POST as adminPost} from '../src/app/api/admin/ventas-anteriores/seguimiento/route';
import {POST as guestPost} from '../src/app/api/seguimiento-ventas/[shareId]/route';
import {POST as sellerPost} from '../src/app/api/afiliado/ventas-anteriores/route';
import {CatalogBrowser} from './helpers/catalogBrowser';
async function main(){
 const db=admin.firestore(),prefix=randomUUID(),password='Synthetic-admin-comment-123',adminEmail=process.env.NEXT_PUBLIC_ADMIN_EMAIL!;
 async function login(email:string){const old=await admin.auth().getUserByEmail(email).catch(()=>null);const u=old?await admin.auth().updateUser(old.uid,{password,emailVerified:true,disabled:false}):await admin.auth().createUser({email,password,emailVerified:true});const r=await fetch('http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});assert.equal(r.status,200);return {uid:u.uid,email,emailVerified:true,token:(await r.json()).idToken as string};}
 const owner=await login(adminEmail),seller=await login(prefix+'@example.invalid'),vendorId=prefix+'-vendor',saleId=prefix+'-sale';
 await db.collection('vendedores').doc(vendorId).set({activo:true,nombre:'Vendedor colaboración sintético',authUid:seller.uid});
 await historicalSalesCommand(db,{saleId,commandId:'create',expectedRevision:0,action:'CREATE',data:{vendorId,clientName:'Cliente colaboración ficticio',clientDocument:'PRIVATE-DOC',phone:'PRIVATE-PHONE',product:'Producto sintético',saleDate:'2024-01-01',originalReference:'PRIVATE-REF',notes:'PRIVATE-NOTE',followUpComment:'PRIVATE-FOLLOWUP',installments:[{number:1,dueDate:null,amountCents:10000,paidCents:1000,paidOn:'2024-02-01'}]}},owner.uid);
 const before=(await db.collection(historicalSalesCollection).doc(saleId).get()).data()!;
 const guestId=randomUUID(),accountId=randomUUID(),accessToken=randomBytes(32).toString('hex');
 await createHistoricalGuestShare(db,{action:'CREATE_LINK',id:guestId,vendorId,saleIds:[saleId],accessToken},owner.uid);await createHistoricalShare(db,{action:'CREATE',id:accountId,vendorId,saleIds:[saleId]},owner.uid);
 const body={action:'ADMIN_COMMENT',saleId,commandId:randomUUID(),expectedRevision:1,text:'Administración: consultar nuevamente el viernes.'};
 const post=(payload:unknown,token:string=owner.token,origin='http://localhost:3300')=>adminPost(new Request('http://localhost:3300/api/admin/ventas-anteriores/seguimiento',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(payload)}));
 assert.equal((await post(body,'')).status,401);assert.equal((await post(body,seller.token)).status,403);assert.equal((await post(body,owner.token,'https://evil.invalid')).status,403);
 assert.equal((await post({...body,expectedRevision:2})).status,409);assert.equal((await post({...body,authorKind:'ADMIN'})).status,409);
 const results=await Promise.all([post(body),post(body)]);for(const result of results)assert.equal(result.status,200);assert.equal((await post(body)).status,200);assert.equal((await post({...body,text:'Cambio no autorizado'})).status,409);
 assert.equal((await db.collection(historicalSalesCollection).doc(saleId).collection('affiliate_comments').get()).size,1);
 assert.equal((await db.collection('alertas_admin').where('saleId','==',saleId).get()).size,0,'no self alert');
 for(const access of [{shareId:guestId,actor:{guestToken:accessToken}},{shareId:accountId,actor:seller}]){const detail=await historicalComments(db,saleId,null,access);assert.equal(detail.items[0].text,body.text);assert.equal(historicalCommentAuthor(detail.items[0]),'Administración');assert(!JSON.stringify(detail).includes('PRIVATE-'));assert(!JSON.stringify(detail.items).includes(owner.uid));}
 assert.equal((await guestPost(new Request('http://localhost:3300/api/seguimiento-ventas/'+guestId,{method:'POST',headers:{Origin:'http://localhost:3300','Content-Type':'application/json',Cookie:'ch_historical_link='+accessToken},body:JSON.stringify(body)}),{params:Promise.resolve({shareId:guestId})})).status,403);
 assert.equal((await sellerPost(new Request('http://localhost:3300/api/afiliado/ventas-anteriores',{method:'POST',headers:{Authorization:'Bearer '+seller.token,Origin:'http://localhost:3300','Content-Type':'application/json'},body:JSON.stringify(body)}))).status,403);
 if(process.env.ADMIN_COMMENT_BROWSER==='1'){
  const browser=await CatalogBrowser.open({origin:'http://localhost:3300',debugPort:19327});
  try{
   await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'local auth');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(adminEmail)},${JSON.stringify(password)}).then(()=>true)`);
   await browser.navigate('/admin/ventas-anteriores');await browser.until(`!!document.querySelector('[data-historical-sale="${saleId}"]')`,'admin sale');await browser.click(`[data-historical-sale="${saleId}"] button`);await browser.until("!!document.querySelector('textarea[aria-label=\"Comentario para compartir con el vendedor\"]')",'admin comment form');
   await browser.change('textarea[aria-label="Comentario para compartir con el vendedor"]','Seguimiento conjunto sintético desde Administración.');
   await browser.evaluate(`(()=>{const original=window.fetch.bind(window);let once=true;window.fetch=async(input,init)=>{const r=await original(input,init);if(once&&String(input).startsWith('/api/admin/ventas-anteriores/seguimiento')&&init?.method==='POST'&&r.ok){once=false;throw Error('Respuesta perdida sintética');}return r;};})()`);
   await browser.clickText('Publicar comentario para el vendedor');await browser.until("document.body.innerText.includes('Respuesta perdida sintética')",'lost reply');
   assert.equal(await browser.evaluate("document.querySelector('textarea[aria-label=\"Comentario para compartir con el vendedor\"]').value"),'Seguimiento conjunto sintético desde Administración.');
   await browser.clickText('Publicar comentario para el vendedor');await browser.until("document.body.innerText.includes('Comentario publicado.')",'published');assert.equal((await db.collection(historicalSalesCollection).doc(saleId).collection('affiliate_comments').get()).size,2);
   for(const width of [1280,390,320]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.evaluate("document.querySelector('[aria-label=\"Comentarios del vendedor afiliado\"]').scrollIntoView({block:'start'})");await browser.overflow('admin comment '+width);await browser.screenshot('admin-shared-comment-'+width+'.png');}
   await browser.clickText('Cerrar detalle');await browser.clickText('Actualizar listado');await browser.until(`document.querySelector('[data-historical-sale="${saleId}"]')?.innerText.includes('Seguimiento conjunto sintético')`,'admin list summary');
   await browser.evaluate('window.__FIREBASE_SIGN_OUT__().then(()=>true)');await browser.navigate(`/seguimiento-ventas/${guestId}?acceso=enlace#access=${accessToken}`);await browser.until("!!document.querySelector('[data-shared-sale]')",'guest list');await browser.click('[data-shared-sale] button');await browser.until("document.body.innerText.includes('Seguimiento conjunto sintético desde Administración.')",'admin message visible to guest');
   assert.equal(await browser.evaluate("document.body.innerText.includes('PRIVATE-')"),false);await browser.change('textarea','Recibido, haré el seguimiento.');await browser.clickText('Guardar comentario');await browser.until("document.body.innerText.includes('Comentario guardado.')",'seller reply');assert.equal((await db.collection('alertas_admin').where('saleId','==',saleId).get()).size,1);
   await browser.overflow('shared conversation mobile');await browser.screenshot('seller-admin-conversation-320.png');assert.deepEqual(browser.externalFirebase,[]);assert.equal(browser.storageWrites,0);
  }finally{await browser.close();}
 }
 const {affiliateFollowUp,...financialAfter}=(await db.collection(historicalSalesCollection).doc(saleId).get()).data()!;assert.deepEqual(financialAfter,before);assert(affiliateFollowUp.count>=1);
 await db.collection('vendedores').doc(vendorId).update({activo:false});assert.equal((await post({...body,commandId:randomUUID()})).status,409);await db.collection('vendedores').doc(vendorId).update({activo:true});
 await revokeHistoricalShare(db,guestId,owner.uid);await assert.rejects(historicalComments(db,saleId,null,{shareId:guestId,actor:{guestToken:accessToken}}));
 await admin.auth().updateUser(owner.uid,{disabled:true});assert.equal((await post({...body,commandId:randomUUID()})).status,401);await admin.auth().updateUser(owner.uid,{disabled:false});
 console.log('PASS admin comments: verified admin only, concurrent/idempotent retry, stale revision, origin and impersonation denied, both seller modes, private notes excluded, no financial changes or self alerts, seller reply alert, revocation, optional browser desktop/mobile/lost reply');
 await admin.app().delete();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
