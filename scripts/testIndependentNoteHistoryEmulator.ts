import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {admin} from '../src/lib/firebaseAdmin';
import {POST} from '../src/app/api/admin/documentacion/pagares-independientes/route';
import {GET as pdfGET} from '../src/app/api/admin/documentacion/pagares-independientes/[id]/pdf/route';
import {independentNoteCollection,listIndependentNotes,saveIndependentNote,readIndependentNotePdf} from '../src/lib/independentNoteHistoryServer';
import {noteFixture} from './testIndependentPromissoryNote';
import {p1Token} from './testPortalP1Emulator';
async function main(){
 const db=admin.firestore(),owner=await admin.auth().createUser({email:process.env.NEXT_PUBLIC_ADMIN_EMAIL!,emailVerified:true}),other=await admin.auth().createUser({email:'note-history-outsider@example.test',emailVerified:true});
 const token=await p1Token(owner),outsider=await p1Token(other),id=randomUUID(),input={...noteFixture,name:'María Sintética Pérez'},body={action:'SAVE',commandId:id,input,confirmed:true};
 const call=(payload:unknown,t:string|undefined=token)=>POST(new Request('http://localhost/api/admin/documentacion/pagares-independientes',{method:'POST',headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},body:JSON.stringify(payload)}));
 const pdf=(key:string,t:string|undefined=token)=>pdfGET(new Request('http://localhost/api/admin/documentacion/pagares-independientes/'+key+'/pdf',{headers:t?{Authorization:'Bearer '+t}:{}}),{params:Promise.resolve({id:key})});
 for(const t of ['', 'invalid',outsider]){assert([401,403].includes((await call(body,t)).status));assert([401,403].includes((await call({action:'LIST'},t)).status));assert([401,403].includes((await pdf(id,t)).status));}
 for(const patch of [{confirmed:false},{contractId:'forbidden'},{input:{...input,amount:'0'}},{input:{...input,contractId:'forbidden'}},{commandId:'12345678'}])assert.equal((await call({...body,...patch})).status,400);
 const replies=await Promise.all([call(body),call(body)]);assert(replies.every(r=>r.status===200));for(const r of replies)assert.equal((await r.json()).item.id,id);
 assert.equal((await db.collection(independentNoteCollection).get()).size,1);
 const original=Buffer.from(await (await pdf(id)).arrayBuffer());assert.equal(original.subarray(0,5).toString(),'%PDF-');
 const savedAt=(await db.collection(independentNoteCollection).doc(id).get()).get('savedAt');
 // Lost response: same command returns the existing record and original bytes.
 assert.equal((await call(body)).status,200);assert.equal((await db.collection(independentNoteCollection).doc(id).get()).get('savedAt'),savedAt);
 assert.deepEqual(await readIndependentNotePdf(db,id),original);
 assert.equal((await call({...body,input:{...input,amount:'2'}})).status,409);
 for(const search of ['maria','PÉR','María Sint','00000000']){const response=await call({action:'LIST',search});assert.equal(response.status,200);const data=await response.json();assert.equal(data.items.length,1);assert.equal(data.items[0].id,id);for(const key of ['pdfBytes','pdfSha256','savedBy','address','fingerprint'])assert(!JSON.stringify(data).includes(key));}
 assert.equal((await listIndependentNotes(db,'Nadie')).items.length,0);assert.equal((await call({action:'LIST',search:'123'})).status,400);
 const ids=await Promise.all(Array.from({length:24},(_,n)=>saveIndependentNote(db,owner.uid,randomUUID(),{...noteFixture,name:'Paginación Sintética '+String(n),dni:'11111111'})));
 for(const search of ['', 'paginacion','11111111']){let cursor:string|null=null;const found=new Set<string>();do{const page=await listIndependentNotes(db,search,cursor);assert(page.items.length<=20);for(const item of page.items){assert(!found.has(item.id));found.add(item.id);}cursor=page.nextCursor;}while(cursor);assert.equal(found.size,search?24:25);}
 assert.equal((await call({action:'LIST',search:'paginacion',cursor:id})).status,400);
 assert.equal((await pdf(randomUUID())).status,404);assert.equal((await pdf('../bad')).status,400);
 const corrupt=ids[0].item.id;await db.collection(independentNoteCollection).doc(corrupt).update({pdfBytes:Buffer.from('CORRUPT')});assert.equal((await pdf(corrupt)).status,500);await db.collection(independentNoteCollection).doc(corrupt).update({pdfBytes:Buffer.from('CORRUPT')});
 // Match the existing admin Rules identity using an account that exists only in Auth Emulator.
 const rulesEmail=readFileSync('firestore.rules','utf8').match(/request\.auth\.token\.email == '([^']+)'/)![1];
 const rulesOwner=await admin.auth().createUser({email:rulesEmail,emailVerified:true});const rulesToken=await p1Token(rulesOwner);
 const rest=`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-cuenta-hogar/databases/(default)/documents/`;
 for(const t of ['',outsider,rulesToken])for(const path of [independentNoteCollection+'/'+id,independentNoteCollection+'/'+id+'/private/child']){
  const headers={...(t?{Authorization:'Bearer '+t}:{}),'Content-Type':'application/json'};
  assert.equal((await fetch(rest+path,{headers})).status,403);
  assert.equal((await fetch(rest+path,{method:'PATCH',headers,body:JSON.stringify({fields:{tampered:{booleanValue:true}}})})).status,403);
  assert.equal((await fetch(rest+path,{method:'DELETE',headers})).status,403);
 }
 // Existing admin permissions outside the new collection remain intact.
 const marker=db.collection('vendedores').doc('synthetic-rule-regression');await marker.set({test:true});assert.equal((await fetch(rest+marker.path,{headers:{Authorization:'Bearer '+rulesToken}})).status,200);await marker.delete();
 assert.deepEqual(await readIndependentNotePdf(db,id),original);
 await admin.auth().updateUser(owner.uid,{disabled:true});assert.equal((await call({action:'LIST'})).status,401);
 for(const collection of ['solicitudes','solicitudes_cuenta','presupuestos_v2','contractNumbersV2','ledger_movimientos'])assert.equal((await db.collection(collection).get()).size,0);
 console.log('NOTE_HISTORY_SAVE_CONCURRENCY_RETRY_SEARCH_PAGINATION_EXACT_PDF_AUTH_RULES_NO_CONTRACTS=PASS');await admin.app().delete();
}
main().catch(error=>{console.error(error);process.exitCode=1;});
