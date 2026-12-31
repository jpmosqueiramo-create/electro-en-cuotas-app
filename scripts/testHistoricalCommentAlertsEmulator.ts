import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {historicalSalesCommand,historicalSalesCollection} from '../src/lib/historicalSalesServer';
import {addHistoricalComment,createHistoricalShare,createHistoricalGuestShare,revokeHistoricalShare} from '../src/lib/historicalSalesSharingServer';
import {resolveAlertAction} from '../src/lib/budgetAlertRouting';
import {CatalogBrowser} from './helpers/catalogBrowser';
async function main(){
 const db=admin.firestore(),prefix='comment-alert-'+randomUUID(),saleId=prefix+'-sale',vendorId=prefix+'-vendor',password='Synthetic-alert-123';
 const email=process.env.NEXT_PUBLIC_ADMIN_EMAIL!;
 const existing=await admin.auth().getUserByEmail(email).catch(()=>null);
 const owner=existing?await admin.auth().updateUser(existing.uid,{password,emailVerified:true}):await admin.auth().createUser({email,password,emailVerified:true});
 const seller=await admin.auth().createUser({email:prefix+'@example.invalid',password,emailVerified:true});
 const actor={uid:seller.uid,email:seller.email!,emailVerified:true};
 await db.collection('vendedores').doc(vendorId).set({activo:true,authUid:seller.uid,nombre:'Vendedora alertas ficticia'});
 await historicalSalesCommand(db,{saleId,commandId:'create',expectedRevision:0,action:'CREATE',data:{vendorId,clientName:'Cliente alertas ficticia',clientDocument:'PRIVATE-DNI',phone:'PRIVATE-PHONE',product:'Producto sintético',saleDate:'2024-01-01',originalReference:'PRIVATE-REF',notes:'PRIVATE-ADMIN',installments:[{number:1,dueDate:null,amountCents:10000,paidCents:0,paidOn:null}]}},owner.uid);
 const before=(await db.collection(historicalSalesCollection).doc(saleId).get()).data()!;
 const link=await createHistoricalShare(db,{action:'CREATE',id:randomUUID(),vendorId,saleIds:[saleId]},owner.uid);
 const raw={action:'CREATE_LINK',id:randomUUID(),vendorId,saleIds:[saleId],accessToken:randomBytes(32).toString('hex')};
 const guest=await createHistoricalGuestShare(db,raw,owner.uid),guestActor={guestToken:raw.accessToken};
 const ref=(id:string)=>db.collection('alertas_admin').doc('historical_comment_'+createHash('sha256').update(JSON.stringify([saleId,id])).digest('hex'));
 const alerts=db.collection('alertas_admin').where('saleId','==',saleId);
 const note={shareId:link.id,saleId,commandId:randomUUID(),text:'Comentario sintético con cuenta.'};
 await assert.rejects(addHistoricalComment(db,note,{uid:'foreign',email:'foreign@example.invalid',emailVerified:true}));assert.equal((await alerts.get()).size,0);
 await Promise.all([1,2,3].map(()=>addHistoricalComment(db,note,actor)));
 const saved=(await ref(note.commandId).get()).data()!;assert.equal((await alerts.get()).size,1);assert.equal(saved.authorKind,'ACCOUNT');assert.equal(saved.leida,false);assert(saved.fechaCreacion.toMillis()>0);assert(saved.mensaje.includes('Cliente alertas ficticia'));assert(saved.mensaje.includes(note.text));assert(!JSON.stringify(saved).includes('PRIVATE-'));
 assert.equal(resolveAlertAction(saved)?.href,`/admin/ventas-anteriores?saleId=${saleId}`);
 await ref(note.commandId).update({leida:true});await addHistoricalComment(db,note,actor);assert.equal((await ref(note.commandId).get()).get('leida'),true);
 const guestNote={...note,shareId:guest.id,commandId:randomUUID(),text:'Comentario sintético sin cuenta.'};
 await Promise.all([1,2].map(()=>addHistoricalComment(db,guestNote,guestActor)));
 const gs=(await ref(guestNote.commandId).get()).data()!;assert.equal(gs.authorKind,'LINK');assert(gs.mensaje.includes('identidad no verificada'));assert(!JSON.stringify(gs).includes(raw.accessToken));assert.equal((await alerts.get()).size,2);
 await ref(guestNote.commandId).update({leida:true});await addHistoricalComment(db,guestNote,guestActor);assert.equal((await ref(guestNote.commandId).get()).get('leida'),true);
 // Forced alert collision must roll back the comment and summary, not lose a notification silently.
 const blocked={...note,commandId:randomUUID()};await ref(blocked.commandId).create({syntheticCollision:true});
 await assert.rejects(addHistoricalComment(db,blocked,actor));assert.equal((await db.collection(historicalSalesCollection).doc(saleId).collection('affiliate_comments').doc(blocked.commandId).get()).exists,false);assert.equal((await db.collection(historicalSalesCollection).doc(saleId).get()).get('affiliateFollowUp.count'),2);await ref(blocked.commandId).delete();
 await revokeHistoricalShare(db,guest.id,owner.uid);await assert.rejects(addHistoricalComment(db,{...guestNote,commandId:randomUUID()},guestActor));assert.equal((await alerts.get()).size,2);
 for(const malformed of [{...saved,saleId:'../private'},{...saved,saleId:'x?token=private'},{...saved,schemaVersion:'fake'}])assert.equal(resolveAlertAction(malformed),null);
 const endpoint='http://'+process.env.FIRESTORE_EMULATOR_HOST+'/v1/projects/demo-cuenta-hogar/databases/(default)/documents/alertas_admin/'+ref(note.commandId).id;
 assert.equal((await fetch(endpoint)).status,403);
 const fields={tipo:{stringValue:saved.tipo},mensaje:{stringValue:'forged'},fechaCreacion:{timestampValue:new Date().toISOString()},leida:{booleanValue:false},schemaVersion:{stringValue:saved.schemaVersion},saleId:{stringValue:saleId}};
 assert.equal((await fetch(endpoint+'-forged',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields})})).status,403);
 const {affiliateFollowUp,...financial}=(await db.collection(historicalSalesCollection).doc(saleId).get()).data()!;assert.equal(affiliateFollowUp.count,2);assert.deepEqual(financial,before);
 console.log('PASS comment alerts: account/guest, concurrent replay, read state preserved, atomic rollback, private projection, revoked access, rules and validated destination; financial fields unchanged');
 if(process.env.COMMENT_ALERTS_BROWSER==='1'){
  const browser=await CatalogBrowser.open({origin:'http://localhost:3300',debugPort:19327});
  try{
   await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'auth');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(email)},${JSON.stringify(password)}).then(()=>true)`);
   await browser.navigate('/admin/ventas-anteriores');await browser.until("!!document.querySelector('[data-testid=admin-alerts-link]')",'alerts badge');
   const count=(await db.collection('alertas_admin').where('leida','==',false).get()).size;
   const liveText='AVISO NUEVO DE COMENTARIO SINTÉTICO '+prefix;const live={...note,commandId:randomUUID(),text:liveText};await addHistoricalComment(db,live,actor);
   await browser.until(`document.querySelector('[data-testid=admin-alerts-link]').getAttribute('aria-label')==='Alertas: ${count+1} sin leer'`,'realtime alert');
   await browser.click('[data-testid=admin-alerts-link]');await browser.until(`document.body.innerText.includes(${JSON.stringify(liveText)})`,'alert message');
   const select=`[...document.querySelectorAll('[data-testid=admin-alert]')].find(e=>e.innerText.includes(${JSON.stringify(liveText)}))`;
   await browser.until(`!!(${select})`,'alert card');
   assert.equal(await browser.evaluate(`${select}.querySelector('a').getAttribute('href')`),`/admin/ventas-anteriores?saleId=${saleId}`);
   for(const width of [1280,390,320]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.overflow('comment alerts '+width);await browser.screenshot('historical-comment-alerts-'+width+'.png');}
   await browser.evaluate(`${select}.querySelector('a').click()`);await browser.until(`!!document.querySelector('[aria-label="Comentarios del vendedor afiliado"]')&&document.body.innerText.includes(${JSON.stringify(liveText)})`,'linked sale comments');
   await browser.clickText('Cerrar detalle');await browser.click('[data-testid=admin-alerts-link]');await browser.until(`!!(${select})`,'return alerts');await browser.evaluate(`${select}.querySelector('button').click()`);await browser.until(`!document.body.innerText.includes(${JSON.stringify(liveText)})`,'marked read');
   // Firestore's client listener is optimistic; wait for the server acknowledgement before testing replay.
   for(let i=0;i<100&&!(await ref(live.commandId).get()).get('leida');i++)await browser.delay(100);
   assert.equal((await ref(live.commandId).get()).get('leida'),true);
   await addHistoricalComment(db,live,actor);assert.equal((await ref(live.commandId).get()).get('leida'),true);assert.deepEqual(browser.externalFirebase,[]);
   console.log('PASS browser: live notification badge, message, direct sale/comments, mark read, replay stays read, desktop/390/320, no external Firebase');
  }finally{await browser.close();}
 }
 await admin.app().delete();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
