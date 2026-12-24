import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {admin} from '../src/lib/firebaseAdmin';
import {POST} from '../src/app/api/admin/documentacion/pagare-independiente/route';
import {noteFixture} from './testIndependentPromissoryNote';
import {p1Token} from './testPortalP1Emulator';
async function main(){
 const db=admin.firestore(),owner=await admin.auth().createUser({email:process.env.NEXT_PUBLIC_ADMIN_EMAIL!,emailVerified:true}),other=await admin.auth().createUser({email:'independent-note-other@example.test',emailVerified:true});
 const token=await p1Token(owner),otherToken=await p1Token(other);
 const request=(body:unknown,nToken?:string)=>POST(new Request('http://localhost/api/admin/documentacion/pagare-independiente',{method:'POST',headers:{'Content-Type':'application/json',...(nToken?{Authorization:'Bearer '+nToken}:{})},body:JSON.stringify(body)}));
 assert.equal((await request(noteFixture)).status,401);assert.equal((await request(noteFixture,'invalid')).status,401);assert.equal((await request(noteFixture,otherToken)).status,403);
 for(const patch of [{amount:'0'},{amount:'448199.999'},{dueDate:'2026-12-23'},{dni:''},{address:''},{contractId:'blocked'}])assert.equal((await request({...noteFixture,...patch},token)).status,400);
 assert.equal((await request({...noteFixture,name:'x'.repeat(9000)},token)).status,413);
 for(let i=0;i<2;i++){const response=await request(noteFixture,token);assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(response.headers.get('Content-Type'),'application/pdf');assert.equal(response.headers.get('Content-Disposition'),'attachment; filename="Pagare-independiente-ARS.pdf"');assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0,5).toString(),'%PDF-');}
 await admin.auth().updateUser(owner.uid,{disabled:true});assert.equal((await request(noteFixture,token)).status,401);
 assert.equal((await db.listCollections()).length,0,'No business records or number allocation');
 console.log('INDEPENDENT_NOTE_AUTH_VALIDATION_PRIVATE_PDF_RETRY_NO_FIRESTORE_WRITES=PASS');await admin.app().delete();
}
main().catch(error=>{console.error(error);process.exitCode=1;});
