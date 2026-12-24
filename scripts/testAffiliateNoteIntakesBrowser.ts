import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {openSync,closeSync} from 'node:fs';
import {admin} from '../src/lib/firebaseAdmin';
import {runAffiliateNoteIntakeTests} from './testAffiliateNoteIntakesEmulator';
import {sellerPassword} from './testAffiliateDirectRequestsEmulator';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {redirectFirestoreForBrowser} from './helpers/redirectFirestoreForBrowser';
async function main(){
 const {seller,staff,staffPassword,id}=await runAffiliateNoteIntakeTests();
 const log=openSync('/private/tmp/ch-note-alerts/affiliate-next.log','w'),next=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','localhost','--port','3000'],{env:{...process.env,NODE_ENV:'development',NEXT_PUBLIC_FIREBASE_API_KEY:'demo-key',NEXT_PUBLIC_FIREBASE_APP_ID:'demo-app',NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:'demo-cuenta-hogar.firebaseapp.com',NEXT_PUBLIC_E2E_TEST_MODE:'1',NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'},stdio:['ignore',log,log]});
 let b:CatalogBrowser|undefined,bridge:Awaited<ReturnType<typeof redirectFirestoreForBrowser>>|undefined;
 try{
  let ready=false;for(let n=0;n<100;n++){try{if((await fetch('http://localhost:3000/login',{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert(ready);
  b=await CatalogBrowser.open({debugPort:19231});bridge=await redirectFirestoreForBrowser(19231);await b.command('Network.setBlockedURLs',{urls:['https://*.googleapis.com/*','https://api.openai.com/*']});
  await b.navigate('/login');await b.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'login');await b.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(seller.email)},${JSON.stringify(sellerPassword)}).then(()=>true)`);
  await b.navigate('/afiliado/solicitudes-datos');await b.until("document.querySelector('[data-testid=affiliate-note-intake]')?.textContent.includes('Persona Sintética Intake')",'own history');assert.equal(await b.evaluate("document.querySelectorAll('[data-testid=affiliate-note-intake]').length"),1);assert.equal(await b.evaluate("document.querySelector('[data-testid=affiliate-note-intakes]').innerText.includes('00000000')"),false);
  // The first response is lost after persistence. The retry reuses the same id/token.
  await b.evaluate("(()=>{const original=window.fetch;let lost=true;window.fetch=async(...args)=>{if(lost&&String(args[0]).includes('/api/afiliado/solicitudes-datos')&&JSON.parse(args[1]?.body||'{}').action==='CREATE'){lost=false;await original(...args);return new Response(JSON.stringify({error:'Respuesta perdida simulada'}),{status:503,headers:{'Content-Type':'application/json'}});}return original(...args);};})()");
  await b.clickText('Crear enlace para el cliente');await b.until("document.querySelector('[role=alert]')?.textContent.includes('Respuesta perdida')",'lost response');await b.clickText('Crear enlace para el cliente');await b.until("!!document.querySelector('[data-testid=affiliate-note-intakes] input[readonly]')",'link');const link=new URL(await b.evaluate<string>("document.querySelector('[data-testid=affiliate-note-intakes] input').value"));assert.equal(link.origin,'http://localhost:3000');assert.equal(link.hash.length,44);assert.equal((await admin.firestore().collection('independent_note_intakes').where('affiliateUid','==',seller.uid).get()).size,2);
  for(const width of [1280,390]){await b.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await b.overflow('seller intakes '+width);await b.screenshot('affiliate-note-intakes-'+width+'.png');}
  await b.navigate(link.pathname+link.hash);await b.until("!!document.querySelector('[data-testid=note-intake-public] [name=name]')",'client link opens');assert.equal(await b.evaluate("document.querySelector('h1').textContent"),'Completar solicitud para mandato de compra');
  await b.navigate('/login');await b.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'staff login');await b.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(staff.email)},${JSON.stringify(staffPassword)}).then(()=>true)`);await b.navigate('/admin/documentacion?noteIntake='+id+'#solicitudes-datos');await b.until("!!document.querySelector('[data-testid=note-intake-detail]')",'admin detail');await b.evaluate('window.confirm=()=>true');await b.clickText('Marcar documentación revisada');await b.until("document.querySelector('[data-testid=note-intake-detail]').textContent.includes('Revisión registrada')",'reviewed');assert((await admin.firestore().doc('independent_note_intakes/'+id).get()).get('reviewedAt'));
  await b.clickText('Recuperar avisos pendientes anteriores');await b.until("document.querySelector('[data-testid=note-intakes-admin]').textContent.includes('se recuperaron 0 avisos')",'recovery skips existing');
  for(const width of [1280,390]){await b.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await b.overflow('admin recovery '+width);}
  bridge.verify();assert.deepEqual(b.externalFirebase,[]);
  console.log('AFFILIATE_NOTE_INTAKE_BROWSER_TAB_PRIVATE_LINK_LOST_RESPONSE_PUBLIC_FORM_ADMIN_REVIEW_RECOVERY_MOBILE_DESKTOP=PASS');
 }finally{await b?.close();bridge?.close();next.kill('SIGTERM');if(next.exitCode===null&&next.signalCode===null)await new Promise(r=>next.once('close',r));closeSync(log);await admin.app().delete();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
