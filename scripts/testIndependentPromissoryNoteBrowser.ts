import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdirSync,existsSync,readFileSync,rmSync,openSync,closeSync} from 'node:fs';
import {admin} from '../src/lib/firebaseAdmin';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {noteFixture} from './testIndependentPromissoryNote';
async function main(){
 const email=process.env.NEXT_PUBLIC_ADMIN_EMAIL!,password='Synthetic-note-browser-123';
 await admin.auth().createUser({email,password,emailVerified:true});
 const log=openSync('/private/tmp/ch-note-filled/next-browser.log','w');
 const next=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','localhost','--port','3077'],{env:{...process.env,NODE_ENV:'development',NEXT_PUBLIC_FIREBASE_API_KEY:'demo-key',NEXT_PUBLIC_FIREBASE_APP_ID:'demo-app',NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:'demo-cuenta-hogar.firebaseapp.com',NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:'demo-cuenta-hogar.appspot.com',NEXT_PUBLIC_E2E_TEST_MODE:'1',NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'},stdio:['ignore',log,log]});
 let browser:CatalogBrowser|undefined;
 try{
  let ready=false;for(let i=0;i<90;i++){try{if((await fetch('http://localhost:3077/login',{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert(ready,'Next ready');
  browser=await CatalogBrowser.open({origin:'http://localhost:3077',debugPort:19227});
  // Existing client configuration fixes Firestore at 8080. Block it: only this module's server API uses isolated 38080.
  await browser.command('Network.setBlockedURLs',{urls:['http://127.0.0.1:8080/*','http://localhost:8080/*','https://*.googleapis.com/*','https://api.openai.com/*']});
  await browser.navigate('/login');await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'auth');await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(email)},${JSON.stringify(password)}).then(()=>true)`);
  await browser.navigate('/admin/documentacion');await browser.until("!!document.querySelector('[data-testid=independent-note-form] button:not(:disabled)')",'note form');
  await browser.clickText('Completar pagaré independiente');
  const scope='[data-testid=independent-note-form]';
  for(const [key,value] of Object.entries(noteFixture))await browser.change(`${scope} [name=${key}]`,value);
  await browser.evaluate("(()=>{const original=window.fetch;let fail=true;window.fetch=async(...args)=>{if(fail&&String(args[0]).endsWith('/pagare-independiente')){fail=false;return new Response(JSON.stringify({error:'Error simulado de preparación'}),{status:503,headers:{'Content-Type':'application/json'}});}return original(...args);};})()");
  await browser.clickText('Preparar PDF para imprimir');await browser.until("document.querySelector('[data-testid=independent-note-form] [role=alert]')?.textContent.includes('Error simulado')",'error shown');
  assert.equal(await browser.evaluate("document.querySelector('[data-testid=independent-note-form] [name=name]').value"),noteFixture.name);
  await browser.clickText('Preparar PDF para imprimir');await browser.until("!!document.querySelector('[data-testid=independent-note-form] a[download]')",'PDF ready');
  for(const width of [1280,390]){await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await browser.overflow('note '+width);await browser.evaluate("document.querySelector('[data-testid=independent-note-form]').scrollIntoView({block:'start'})");await browser.screenshot('independent-note-form-'+width+'.png');}
  const output='/private/tmp/ch-note-filled/browser';mkdirSync(output,{recursive:true});const file=output+'/Pagare-independiente-ARS.pdf';rmSync(file,{force:true});
  await browser.command('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:output});await browser.click(`${scope} a[download]`);
  for(let i=0;i<100&&!existsSync(file);i++)await new Promise(r=>setTimeout(r,100));assert(existsSync(file));assert.equal(readFileSync(file).subarray(0,5).toString(),'%PDF-');
  await browser.change(`${scope} [name=amount]`,'500000,25');assert.equal(await browser.evaluate("!!document.querySelector('[data-testid=independent-note-form] a[download]')"),false,'changed data invalidates PDF');
  await browser.clickText('Preparar PDF para imprimir');await browser.until("!!document.querySelector('[data-testid=independent-note-form] a[download]')",'new PDF');
  await browser.navigate('/admin/documentacion');await browser.clickText('Completar pagaré independiente');assert.equal(await browser.evaluate("document.querySelector('[data-testid=independent-note-form] [name=name]').value"),'','no personal persistence');
  assert.equal((await admin.firestore().listCollections()).length,0);assert.deepEqual(browser.externalFirebase,[]);
  console.log('INDEPENDENT_NOTE_BROWSER_FORM_FAILURE_RETRY_PDF_DOWNLOAD_INVALIDATION_DESKTOP_MOBILE_NO_PERSISTENCE=PASS');
 }finally{await browser?.close();next.kill('SIGTERM');if(next.exitCode===null&&next.signalCode===null)await new Promise(r=>next.once('close',r));closeSync(log);await admin.app().delete();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
