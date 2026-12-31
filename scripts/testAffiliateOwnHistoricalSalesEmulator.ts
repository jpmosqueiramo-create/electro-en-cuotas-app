import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {historicalSalesCommand,historicalSalesCollection} from '../src/lib/historicalSalesServer';
import {addHistoricalAdminComment,historicalComments,historicalSharesCollection,createHistoricalShare,createHistoricalGuestShare} from '../src/lib/historicalSalesSharingServer';
import {GET,POST} from '../src/app/api/afiliado/ventas-anteriores/propias/route';
import {CatalogBrowser} from './helpers/catalogBrowser';
async function main(){
 const db=admin.firestore(),prefix=randomUUID(),password='Synthetic-history-123',url='http://localhost:3000/api/afiliado/ventas-anteriores/propias';
 async function login(suffix:string,verified=true){const email=prefix+suffix+'@example.invalid',user=await admin.auth().createUser({email,password,emailVerified:verified});const r=await fetch('http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});assert.equal(r.status,200);return {uid:user.uid,email,emailVerified:verified,token:(await r.json()).idToken as string};}
 const seller=await login('seller'),other=await login('other'),unverified=await login('unverified',false),unlinked=await login('unlinked');
 const vendorId=prefix+'-vendor',otherId=prefix+'-other',saleId=prefix+'-00';
 for(const [id,actor] of [[vendorId,seller],[otherId,other],[prefix+'-unverified',unverified]] as const)await db.collection('vendedores').doc(id).set({authUid:actor.uid,activo:true,nombre:'Vendedor ficticio '+id});
 for(let i=0;i<27;i++)await historicalSalesCommand(db,{saleId:prefix+'-'+String(i).padStart(2,'0'),commandId:'create',expectedRevision:0,action:'CREATE',data:{vendorId,clientName:'Cliente ficticio '+String(i).padStart(2,'0'),clientDocument:'PRIVATE-DOC',phone:'PRIVATE-PHONE',product:i?'Producto sintético':'Lavarropas sintético',saleDate:'2024-01-01',notes:'PRIVATE-NOTE',originalReference:'PRIVATE-REF',installments:[{number:1,dueDate:'2024-02-01',amountCents:10000,paidCents:2000,paidOn:'2024-02-01'},{number:2,dueDate:'2024-03-01',amountCents:10000,paidCents:0,paidOn:null}]}},'synthetic-admin');
 const foreignId=prefix+'-foreign';await historicalSalesCommand(db,{saleId:foreignId,commandId:'create',expectedRevision:0,action:'CREATE',data:{vendorId:otherId,clientName:'Cliente AJENO',clientDocument:'',phone:'',notes:'',originalReference:'',product:'Producto ajeno',saleDate:'2024-01-01',installments:[{number:1,dueDate:null,amountCents:10000,paidCents:0,paidOn:null}]}},'synthetic-admin');
 // Synthetic financial fixture only, then immutable snapshots throughout portal tests.
 await historicalSalesCommand(db,{saleId,commandId:'fixture-pay',expectedRevision:1,action:'PAY',data:{installmentNumber:1,amountCents:500,paidOn:'2024-02-02',kind:'FOLLOW_UP',reference:'PRIVATE-PAY'}},'synthetic-admin');
 await historicalSalesCommand(db,{saleId,commandId:'fixture-reverse',expectedRevision:2,action:'REVERSE',data:{paymentId:'payment_fixture-pay',reason:'PRIVATE-REASON'}},'synthetic-admin');
 const ref=db.collection(historicalSalesCollection).doc(saleId),before=(await ref.get()).data()!,paymentsBefore=(await ref.collection('payments').get()).docs.map(d=>d.data()),sharesBefore=(await db.collection(historicalSharesCollection).get()).size;
 const get=(params:Record<string,string>={},token=seller.token)=>GET(new Request(url+'?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+token}}));
 const post=(body:unknown,token=seller.token,origin='http://localhost:3000')=>POST(new Request(url,{method:'POST',headers:{Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 for(const token of ['',other.token,unverified.token,unlinked.token])assert.equal((await get({saleId},token)).status,403);
 assert.equal((await get({},'')).status,403);assert.equal((await get({},unverified.token)).status,403);assert.equal((await get({},unlinked.token)).status,403);
 const page=await (await get()).json();assert.equal(page.items.length,25);assert(page.nextSaleCursor);const next=await(await get({saleCursor:page.nextSaleCursor})).json();assert.equal(next.items.length,2);assert.equal(next.nextSaleCursor,null);assert.equal(new Set([...page.items,...next.items].map(x=>x.id)).size,27);assert(!JSON.stringify(page).includes('PRIVATE-'));assert(!JSON.stringify(page).includes(foreignId));
 for(const query of [{vendorId:otherId},{shareId:randomUUID()},{saleId:foreignId},{saleId,paymentCursor:'x'},{saleCursor:'../x'},{saleId,cursor:'bad'}] as Record<string,string>[])assert.equal((await get(query)).status,403);
 const direct=await fetch('http://'+process.env.FIRESTORE_EMULATOR_HOST+'/v1/projects/demo-cuenta-hogar/databases/(default)/documents/'+historicalSalesCollection+'/'+saleId,{headers:{Authorization:'Bearer '+seller.token}});assert.equal(direct.status,403,'Raw Firestore remains private');
 const detail=await(await get({saleId})).json();assert.equal(detail.installments.length,2);assert.equal(detail.payments.length,2);assert.equal(detail.installments[0].paidCents,2000);assert.equal(detail.payments.filter((p:{reversed:boolean})=>p.reversed).length,1);assert(!JSON.stringify(detail).includes('PRIVATE-'));
 const note={saleId,commandId:randomUUID(),text:'Comentario compartido sintético'};
 for(const payload of [{...note,authorKind:'ADMIN'},{...note,shareId:randomUUID()},{...note,action:'PAY'},{...note,action:'REVERSE'},{...note,saleId:foreignId}])assert.equal((await post(payload)).status,403);
 assert.equal((await post(note,seller.token,'https://evil.invalid')).status,403);assert.equal((await post(note,'')).status,403);
 for(const response of await Promise.all([post(note),post(note)]))assert.equal(response.status,200);assert.equal((await post(note)).status,200);assert.equal((await post({...note,text:'Cambio'})).status,403);
 assert.equal((await ref.collection('affiliate_comments').get()).size,1);assert.equal((await db.collection('alertas_admin').where('saleId','==',saleId).get()).size,1);
 const stored=(await ref.collection('affiliate_comments').doc(note.commandId).get()).data()!;assert.equal(stored.shareId,null);assert.equal(stored.authorKind,'ACCOUNT');assert.equal(stored.actorUid,seller.uid);
 await addHistoricalAdminComment(db,{action:'ADMIN_COMMENT',saleId,commandId:randomUUID(),expectedRevision:3,text:'Administración: seguimiento conjunto sintético'},'synthetic-admin');
 assert((await(await get({saleId})).json()).items.some((n:{authorKind:string})=>n.authorKind==='ADMIN'));
 assert.equal((await db.collection(historicalSharesCollection).get()).size,sharesBefore,'Portal creates no shares');
 const accountId=randomUUID(),guestId=randomUUID(),guestToken='ab'.repeat(32);await createHistoricalShare(db,{action:'CREATE',id:accountId,vendorId,saleIds:[saleId]},'synthetic-admin');await createHistoricalGuestShare(db,{action:'CREATE_LINK',id:guestId,vendorId,saleIds:[saleId],accessToken:guestToken},'synthetic-admin');
 for(const access of [{shareId:accountId,actor:seller},{shareId:guestId,actor:{guestToken}}])assert.equal((await historicalComments(db,saleId,null,access)).items.length,2);
 if(process.env.OWN_HISTORY_BROWSER==='1'){
  const browser=await CatalogBrowser.open({origin:'http://localhost:3000',debugPort:19330});
  try{
   await browser.navigate('/login-afiliado');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'emulator auth');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(seller.email)},${JSON.stringify(password)}).then(()=>true)`);
   await browser.navigate('/afiliado/cuotas');await browser.until("!!document.querySelector('a[href=\"/afiliado/ventas-anteriores\"]')",'new tab');await browser.click('a[href="/afiliado/ventas-anteriores"]');
   await browser.until("document.querySelectorAll('[data-shared-sale]').length===25",'first page');assert.equal(await browser.evaluate("document.body.innerText.includes('Cliente AJENO')||document.body.innerText.includes('PRIVATE-')"),false);
   await browser.clickText('Cargar más ventas anteriores');await browser.until("document.querySelectorAll('[data-shared-sale]').length===27",'next page');
   await browser.change('input[type=search]','Lavarropas');await browser.until("document.querySelectorAll('[data-shared-sale]').length===1",'search');await browser.click('[data-shared-sale] button');await browser.until("!!document.querySelector('[data-testid=affiliate-sale-detail]')",'detail');
   assert.equal(await browser.evaluate("document.body.innerText.includes('Administración: seguimiento conjunto sintético')&&document.body.innerText.includes('Anulado · no suma al pagado')"),true);assert.equal(await browser.evaluate("document.querySelectorAll('[aria-label=\"Plan de cuotas\"] input').length"),0);
   await browser.change('textarea','Comentario sintético desde portal');await browser.evaluate("(()=>{const original=window.fetch.bind(window);let once=true;window.fetch=async(input,init)=>{const r=await original(input,init);if(once&&String(input).includes('/ventas-anteriores/propias')&&init?.method==='POST'&&r.ok){once=false;throw Error('Respuesta perdida sintética');}return r;};})()");
   await browser.clickText('Guardar comentario');await browser.until("document.body.innerText.includes('Respuesta perdida sintética')",'lost reply');await browser.clickText('Guardar comentario');await browser.until("document.body.innerText.includes('Comentario guardado.')",'retry');assert.equal((await ref.collection('affiliate_comments').get()).size,3);
   for(const width of [1280,390,320]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.overflow('own history '+width);await browser.screenshot('own-history-'+width+'.png');}
   await db.collection('vendedores').doc(vendorId).update({activo:false});await browser.clickText('Actualizar seguimiento');await browser.until("!document.querySelector('[data-testid=affiliate-sale-detail]')&&!!document.querySelector('[role=alert]')",'revocation clears data');await db.collection('vendedores').doc(vendorId).update({activo:true});
   for(const path of [`/seguimiento-ventas/${accountId}`,`/seguimiento-ventas/${guestId}?acceso=enlace#access=${guestToken}`]){
    if(path.includes('acceso=enlace'))await browser.evaluate('window.__FIREBASE_SIGN_OUT__().then(()=>true)');
    await browser.navigate(path);await browser.until("document.querySelectorAll('[data-shared-sale]').length===1",'existing link list');await browser.click('[data-shared-sale] button');
    await browser.until("document.body.innerText.includes('Comentario sintético desde portal')&&document.body.innerText.includes('Administración: seguimiento conjunto sintético')",'shared history on existing link');
    await browser.clickText('Actualizar seguimiento');await browser.until("!!document.querySelector('[data-testid=affiliate-sale-detail]')&&![...document.querySelectorAll('button')].find(b=>b.textContent==='Actualizar seguimiento')?.disabled",'link refresh');
   }
   assert.deepEqual(browser.externalFirebase,[]);assert.equal(browser.storageWrites,0);
  }finally{await browser.close();}
 }
 const {affiliateFollowUp,...financialAfter}=(await ref.get()).data()!;assert(affiliateFollowUp.count>=2);assert.deepEqual(financialAfter,before);assert.deepEqual((await ref.collection('payments').get()).docs.map(d=>d.data()),paymentsBefore);
 await ref.update({vendorId:otherId});assert.equal((await get({saleId})).status,403);assert.equal((await post({...note,commandId:randomUUID()})).status,403);assert.equal((await get({saleId},other.token)).status,200);await ref.update({vendorId});
 await db.collection('vendedores').doc(vendorId).update({activo:false});assert.equal((await get()).status,403);assert.equal((await post({...note,commandId:randomUUID()})).status,403);await db.collection('vendedores').doc(vendorId).update({activo:true});
 await db.collection('vendedores').doc(prefix+'-duplicate').set({activo:true,authUid:seller.uid,nombre:'Ambiguo'});assert.equal((await get()).status,403);await db.collection('vendedores').doc(prefix+'-duplicate').delete();
 await admin.auth().updateUser(seller.uid,{disabled:true});assert.equal((await get()).status,403);
 await admin.auth().updateUser(seller.uid,{disabled:false});await new Promise(resolve=>setTimeout(resolve,1100));await admin.auth().revokeRefreshTokens(seller.uid);assert.equal((await get()).status,403);
 console.log('OWN_HISTORY_PASS: verified active ownership, 25+2 pagination, no foreign/private data, read-only payments/reversal exclusion, shared comments and alerts, idempotency, no share creation, reassignment, deactivation, ambiguous profile, disabled/revoked Auth, raw Firestore denied, optional browser/mobile/lost response');await admin.app().delete();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
