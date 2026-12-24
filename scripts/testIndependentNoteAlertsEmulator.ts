import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {readFileSync,openSync,closeSync} from 'node:fs';
import {admin} from '../src/lib/firebaseAdmin';
import {p1Token} from './testPortalP1Emulator';
import {getBudgetDocumentationBucket} from '../src/lib/budgetDocumentationStorage';
import {intakeFixture,intakePng} from './testIndependentNoteIntakeEmulator';
import {intakeCollection,createNoteIntake,uploadNoteIntake,submitNoteIntake,revokeNoteIntake} from '../src/lib/independentNoteIntakeServer';
import {intakeAlertType,intakeAlertSchema,intakeDocumentTypes} from '../src/lib/independentNoteIntake';
import {resolveAlertAction} from '../src/lib/budgetAlertRouting';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {redirectFirestoreForBrowser} from './helpers/redirectFirestoreForBrowser';
async function main(){
 assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST,'127.0.0.1:9199');const db=admin.firestore(),bucket=await getBudgetDocumentationBucket();
 const email=process.env.NEXT_PUBLIC_ADMIN_EMAIL!,password='Synthetic-alert-intake-123',owner=await admin.auth().createUser({email,password,emailVerified:true});
 const other=await admin.auth().createUser({email:'intake-alert-outsider@example.test',emailVerified:true}),otherToken=await p1Token(other);
 const id=randomUUID(),secret=randomBytes(32).toString('base64url'),ar=(id:string)=>db.collection('alertas_admin').doc('independent_note_intake_'+id);
 const complete=async(key:string)=>{await createNoteIntake(db,key,secret,owner.uid);for(const type of intakeDocumentTypes)await uploadNoteIntake(db,bucket,key,secret,type,'image/png',intakePng);};
 await createNoteIntake(db,id,secret,owner.uid);assert.equal((await ar(id).get()).exists,false);await assert.rejects(()=>submitNoteIntake(db,id,secret,intakeFixture));await uploadNoteIntake(db,bucket,id,secret,'DNI_FRONT','image/png',intakePng);await assert.rejects(()=>submitNoteIntake(db,id,secret,intakeFixture));assert.equal((await ar(id).get()).exists,false);
 for(const type of intakeDocumentTypes.slice(1))await uploadNoteIntake(db,bucket,id,secret,type,'image/png',intakePng);assert.equal((await ar(id).get()).exists,false,'files alone do not notify');
 await assert.rejects(()=>submitNoteIntake(db,id,randomBytes(32).toString('base64url'),intakeFixture));await assert.rejects(()=>submitNoteIntake(db,id,secret,{...intakeFixture,amount:'100'}));assert.equal((await ar(id).get()).exists,false);
 await Promise.all([1,2,3].map(()=>submitNoteIntake(db,id,secret,intakeFixture)));const saved=(await ar(id).get()).data()!;assert.equal(saved.leida,false);assert(saved.fechaCreacion.toMillis()>0);assert.equal(saved.schemaVersion,intakeAlertSchema);assert.equal(saved.tipo,intakeAlertType);assert(saved.mensaje.includes(intakeFixture.name));
 assert.equal((await db.collection('alertas_admin').where('intakeId','==',id).get()).size,1);for(const privateValue of [secret,intakeFixture.dni,intakeFixture.address,intakeFixture.phone,intakeFixture.email,'storagePath','tokenHash'])assert(!JSON.stringify(saved).includes(privateValue));
 const href=`/admin/documentacion?noteIntake=${id}#solicitudes-datos`;assert.equal(resolveAlertAction(saved)?.href,href);for(const bad of [{...saved,intakeId:'../private'},{...saved,intakeId:id+'?token=secret'},{...saved,schemaVersion:'fake'}])assert.equal(resolveAlertAction(bad),null);
 await ar(id).update({leida:true});await submitNoteIntake(db,id,secret,intakeFixture);assert.equal((await ar(id).get()).get('leida'),true);assert.equal((await ar(id).get()).get('fechaCreacion').toMillis(),saved.fechaCreacion.toMillis());
 const collision=randomUUID();await complete(collision);await ar(collision).create({syntheticCollision:true});await assert.rejects(()=>submitNoteIntake(db,collision,secret,intakeFixture));assert.equal((await db.doc(`${intakeCollection}/${collision}`).get()).get('status'),'ACTIVE');assert.equal((await db.doc(`${intakeCollection}/${collision}`).get()).get('personal'),null);await ar(collision).delete();await submitNoteIntake(db,collision,secret,intakeFixture);await ar(collision).update({leida:true});
 const revoked=randomUUID();await complete(revoked);await revokeNoteIntake(db,revoked,owner.uid);await assert.rejects(()=>submitNoteIntake(db,revoked,secret,intakeFixture));assert.equal((await ar(revoked).get()).exists,false);
 const expired=randomUUID();await complete(expired);await db.doc(`${intakeCollection}/${expired}`).update({expiresAt:'2000-01-01T00:00:00Z'});await assert.rejects(()=>submitNoteIntake(db,expired,secret,intakeFixture));assert.equal((await ar(expired).get()).exists,false);
 const endpoint=`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-cuenta-hogar/databases/(default)/documents/alertas_admin/`;
 for(const t of ['',otherToken]){const headers={...(t?{Authorization:'Bearer '+t}:{}),'Content-Type':'application/json'};assert.equal((await fetch(endpoint+ar(id).id,{headers})).status,403);assert.equal((await fetch(endpoint+ar(id).id,{method:'PATCH',headers,body:JSON.stringify({fields:{leida:{booleanValue:true}}})})).status,403);assert.equal((await fetch(endpoint+'forged',{method:'PATCH',headers,body:JSON.stringify({fields:{tipo:{stringValue:intakeAlertType},schemaVersion:{stringValue:intakeAlertSchema},intakeId:{stringValue:id},mensaje:{stringValue:'forged'},fechaCreacion:{timestampValue:new Date().toISOString()},leida:{booleanValue:false}}})})).status,403);}
 console.log('NOTE_INTAKE_ALERT_ATOMIC_CONCURRENT_RETRY_READ_STATE_PRIVACY_ROUTING_RULES=PASS');
 // The Rules identity exists only in this new Auth emulator; no real account is accessed.
 assert.equal(email,readFileSync('firestore.rules','utf8').match(/request\.auth\.token\.email == '([^']+)'/)![1]);
 const live=randomUUID();await complete(live);
 const log=openSync('/private/tmp/ch-note-alerts/next.log','w'),next=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','localhost','--port','3000'],{env:{...process.env,NODE_ENV:'development',NEXT_PUBLIC_FIREBASE_API_KEY:'demo-key',NEXT_PUBLIC_FIREBASE_APP_ID:'demo-app',NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:'demo-cuenta-hogar.firebaseapp.com',NEXT_PUBLIC_E2E_TEST_MODE:'1',NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'},stdio:['ignore',log,log]});
 let browser:CatalogBrowser|undefined,bridge:Awaited<ReturnType<typeof redirectFirestoreForBrowser>>|undefined;
 try{
  let ready=false;for(let n=0;n<100;n++){try{if((await fetch('http://localhost:3000/login',{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert(ready);
  browser=await CatalogBrowser.open({debugPort:19230});bridge=await redirectFirestoreForBrowser(19230);await browser.command('Network.setBlockedURLs',{urls:['https://*.googleapis.com/*','https://api.openai.com/*']});
  await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'login');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(email)},${JSON.stringify(password)}).then(()=>true)`);await browser.navigate('/admin/documentacion');await browser.until("document.querySelector('[data-testid=admin-alerts-link]')?.getAttribute('aria-label')==='Alertas: 0 sin leer'",'empty badge');
  await submitNoteIntake(db,live,secret,intakeFixture);await browser.until("document.querySelector('[data-testid=admin-alerts-link]')?.getAttribute('aria-label')==='Alertas: 1 sin leer'",'realtime notification');await browser.click('[data-testid=admin-alerts-link]');await browser.until("document.querySelector('[data-testid=admin-alert]')?.textContent.includes('DNI frente y dorso')",'notification message');
  const liveHref=resolveAlertAction((await ar(live).get()).data()!)!.href;assert.equal(await browser.evaluate("document.querySelector('[data-testid=admin-alert] a').getAttribute('href')"),liveHref);
  for(const width of [1280,390]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.overflow('intake alert '+width);await browser.screenshot('note-intake-alert-'+width+'.png');}
  await browser.click('[data-testid=admin-alert] a');await browser.until("document.querySelector('[data-testid=note-intake-detail]')?.textContent.includes('Persona Sintética Intake')",'direct request detail');assert.equal(await browser.evaluate("document.querySelector('[data-testid=note-intakes-admin] article').dataset.intakeId"),live);assert.equal(await browser.evaluate("document.querySelectorAll('[data-testid=note-intake-detail] button').length"),4);
  await browser.click('[data-testid=admin-alerts-link]');await browser.until("!!document.querySelector('[data-testid=admin-alert] button')",'mark read');await browser.click('[data-testid=admin-alert] button');for(let n=0;n<100&&!(await ar(live).get()).get('leida');n++)await new Promise(r=>setTimeout(r,100));assert.equal((await ar(live).get()).get('leida'),true);await submitNoteIntake(db,live,secret,intakeFixture);await browser.until("document.querySelector('[data-testid=admin-alerts-link]')?.getAttribute('aria-label')==='Alertas: 0 sin leer'",'read state survives retry');
  bridge.verify();assert.deepEqual(browser.externalFirebase,[]);for(const col of ['independent_promissory_notes','solicitudes','solicitudes_cuenta','presupuestos_v2','contractNumbersV2','ledger_movimientos'])assert.equal((await db.collection(col).get()).size,0);
  console.log('NOTE_INTAKE_ALERT_BROWSER_REALTIME_BADGE_LINK_DETAIL_MARK_READ_MOBILE_DESKTOP_ISOLATION=PASS');
 }finally{await browser?.close();bridge?.close();next.kill('SIGTERM');if(next.exitCode===null&&next.signalCode===null)await new Promise(r=>next.once('close',r));closeSync(log);await admin.app().delete();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
