import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {openSync,closeSync} from 'node:fs';
import {admin} from '../src/lib/firebaseAdmin';
import {p1Token} from './testPortalP1Emulator';
import {noteFixture} from './testIndependentPromissoryNote';
import {saveIndependentNote,readIndependentNotePdf,independentNoteCollection} from '../src/lib/independentNoteHistoryServer';
import {POST} from '../src/app/api/admin/documentacion/pagares-independientes/route';
import {GET} from '../src/app/api/admin/documentacion/pagares-independientes/[id]/pdf/route';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {redirectFirestoreForBrowser} from './helpers/redirectFirestoreForBrowser';
async function main(){
 const db=admin.firestore(),email=process.env.NEXT_PUBLIC_ADMIN_EMAIL!,password='Synthetic-delete-123';
 const staff=await admin.auth().createUser({email,password,emailVerified:true}),other=await admin.auth().createUser({email:'delete-outsider@example.test',emailVerified:true}),token=await p1Token(staff),outsider=await p1Token(other);
 const call=(body:unknown,t=token)=>POST(new Request('http://localhost/api/admin/documentacion/pagares-independientes',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 const create=async()=>{const id=randomUUID();return (await saveIndependentNote(db,staff.uid,id,noteFixture)).item;};
 const item=await create(),keep=await create(),before=(await db.doc(independentNoteCollection+'/'+keep.id).get()).data();
 const body={action:'DELETE',id:item.id,expectedSavedAt:item.savedAt,confirmed:true};
 for(const t of ['', 'invalid',outsider])assert([401,403].includes((await call(body,t)).status));
 for(const patch of [{confirmed:false},{confirmed:undefined},{expectedSavedAt:null},{id:'../bad'},{unexpected:1}])assert.equal((await call({...body,...patch})).status,400);
 assert.equal((await call({...body,expectedSavedAt:'2000-01-01T00:00:00Z'})).status,409);
 assert((await db.doc(independentNoteCollection+'/'+item.id).get()).exists);
 assert((await Promise.all([call(body),call(body)])).every(r=>r.status===200));
 assert.equal((await db.doc(independentNoteCollection+'/'+item.id).get()).exists,false);
 const marker=db.doc(`${independentNoteCollection}/${item.id}/lifecycle/deleted`),data=(await marker.get()).data()!;assert.deepEqual(Object.keys(data).sort(),['deletedAt','deletedBy','schemaVersion']);
 assert.equal((await call(body)).status,200);assert.deepEqual((await marker.get()).data(),data);
 assert.equal((await call({action:'SAVE',commandId:item.id,input:noteFixture,confirmed:true})).status,409);
 const response=await GET(new Request('http://localhost/pdf',{headers:{Authorization:'Bearer '+token}}),{params:Promise.resolve({id:item.id})});assert.equal(response.status,404);
 assert.deepEqual((await db.doc(independentNoteCollection+'/'+keep.id).get()).data(),before);assert.deepEqual(await readIndependentNotePdf(db,keep.id),before!.pdfBytes);
 const race=await create();await Promise.all([call({action:'DELETE',id:race.id,expectedSavedAt:race.savedAt,confirmed:true}),call({action:'SAVE',commandId:race.id,input:noteFixture,confirmed:true})]);assert.equal((await db.doc(independentNoteCollection+'/'+race.id).get()).exists,false);
 for(const t of ['',outsider,token]){const headers:Record<string,string>=t?{Authorization:'Bearer '+t}:{};const url=`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-cuenta-hogar/databases/(default)/documents/${marker.path}`;assert.equal((await fetch(url,{headers})).status,403);assert.equal((await fetch(url,{method:'DELETE',headers})).status,403);}
 console.log('NOTE_DELETE_CONFIRMED_AUTH_ATOMIC_PDF_RETRY_NO_RESURRECTION_OTHER_RECORD_UNCHANGED_RULES=PASS');
 const log=openSync('/private/tmp/ch-note-delete-next.log','w'),next=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','localhost','--port','3000'],{env:{...process.env,NODE_ENV:'development',NEXT_PUBLIC_FIREBASE_API_KEY:'demo-key',NEXT_PUBLIC_FIREBASE_APP_ID:'demo-app',NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:'demo-cuenta-hogar.firebaseapp.com',NEXT_PUBLIC_E2E_TEST_MODE:'1',NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'},stdio:['ignore',log,log]});
 let b:CatalogBrowser|undefined,bridge:Awaited<ReturnType<typeof redirectFirestoreForBrowser>>|undefined;
 try{
  let ready=false;for(let n=0;n<100;n++){try{if((await fetch('http://localhost:3000/login',{signal:AbortSignal.timeout(2000)})).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert(ready);
  b=await CatalogBrowser.open({debugPort:19232});bridge=await redirectFirestoreForBrowser(19232);await b.command('Network.setBlockedURLs',{urls:['https://*.googleapis.com/*','https://api.openai.com/*']});
  await b.navigate('/login');await b.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'login');await b.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(email)},${JSON.stringify(password)}).then(()=>true)`);await b.navigate('/admin/documentacion');await b.until("!!document.querySelector('[data-testid=independent-note-history] button:not(:disabled)')",'history');await b.clickText('Ver historial de pagarés');await b.until("!!document.querySelector('[data-note-id]')",'record');
  await b.evaluate('window.confirm=()=>false');await b.clickText('Eliminar definitivamente');assert((await db.doc(independentNoteCollection+'/'+keep.id).get()).exists,'Cancel preserves note');
  await b.clickText('Recuperar PDF para imprimir');await b.until("!!document.querySelector('[data-testid=independent-note-history] a[download]')",'original download');
  await b.evaluate("window.confirm=(message)=>{window.__deletePrompt=message;return true;}");
  await b.evaluate("(()=>{const original=window.fetch;let lost=true;window.fetch=async(...args)=>{if(lost&&String(args[0]).includes('/api/admin/documentacion/pagares-independientes')&&JSON.parse(args[1]?.body||'{}').action==='DELETE'){lost=false;await original(...args);return new Response(JSON.stringify({error:'Respuesta perdida simulada'}),{status:503,headers:{'Content-Type':'application/json'}});}return original(...args);};})()");
  await b.clickText('Eliminar definitivamente');await b.until("document.querySelector('[data-testid=independent-note-history] [role=alert]')?.textContent.includes('Respuesta perdida')",'lost delete response');assert.equal((await db.doc(independentNoteCollection+'/'+keep.id).get()).exists,false);assert.equal(await b.evaluate("!!document.querySelector('[data-testid=independent-note-history] a[download]')"),false);
  const prompt=await b.evaluate<string>('window.__deletePrompt');for(const value of [noteFixture.name,noteFixture.dni,'448.199,50','24/01/2027'])assert(prompt.includes(value));
  await b.clickText('Eliminar definitivamente');await b.until("document.querySelector('[data-testid=independent-note-history]').textContent.includes('No hay pagarés guardados')",'deleted empty');
  for(const width of [1280,390]){await b.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});await b.overflow('delete history '+width);await b.screenshot('note-delete-'+width+'.png');}
  bridge.verify();assert.deepEqual(b.externalFirebase,[]);for(const col of ['solicitudes','solicitudes_cuenta','presupuestos_v2','ledger_movimientos'])assert.equal((await db.collection(col).get()).size,0);
  console.log('NOTE_DELETE_BROWSER_CANCEL_CONFIRM_LOST_RESPONSE_RETRY_LINK_REMOVAL_MOBILE_DESKTOP=PASS');
 }finally{await b?.close();bridge?.close();next.kill('SIGTERM');if(next.exitCode===null&&next.signalCode===null)await new Promise(r=>next.once('close',r));closeSync(log);await admin.app().delete();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
