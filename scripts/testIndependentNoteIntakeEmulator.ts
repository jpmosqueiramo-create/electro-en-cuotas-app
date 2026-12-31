import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import type {Bucket} from '@google-cloud/storage';
import {admin} from '../src/lib/firebaseAdmin';
import {p1Token} from './testPortalP1Emulator';
import {getBudgetDocumentationBucket} from '../src/lib/budgetDocumentationStorage';
import {POST as adminPOST} from '../src/app/api/admin/documentacion/solicitudes-pagare/route';
import {POST as publicPOST} from '../src/app/api/public/solicitudes-pagare/[id]/route';
import {intakeCollection,intakeStoragePrefix,createNoteIntake,publicIntakeStatus,uploadNoteIntake,readNoteIntake,revokeNoteIntake,downloadNoteIntake,listNoteIntakes} from '../src/lib/independentNoteIntakeServer';
import {intakeDocumentTypes,parseIntakePersonal} from '../src/lib/independentNoteIntake';
export const intakeFixture={name:'Persona Sintética Intake',dni:'00000000',address:'Calle Ficticia 123',city:'Lincoln',province:'Buenos Aires',phone:'1112345678',email:'ficticia@example.test'};
export const intakePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3ioAAAAASUVORK5CYII=','base64');
async function main(){
 assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST,'127.0.0.1:9199');assert.equal(process.env.GCLOUD_PROJECT,'demo-cuenta-hogar');const db=admin.firestore(),bucket=await getBudgetDocumentationBucket();
 const user=await admin.auth().createUser({email:process.env.NEXT_PUBLIC_ADMIN_EMAIL!,emailVerified:true}),other=await admin.auth().createUser({email:'intake-outsider@example.test',emailVerified:true}),auth=await p1Token(user),outsider=await p1Token(other),id=randomUUID(),secret=randomBytes(32).toString('base64url');
 const adm=(body:unknown,t=auth)=>adminPOST(new Request('http://localhost/api/admin/documentacion/solicitudes-pagare',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 const pub=(body:unknown,t=secret,key=id,origin='https://www.cuentahogar.com.ar')=>publicPOST(new Request('http://localhost/api/public/solicitudes-pagare/'+key,{method:'POST',headers:{'x-intake-token':t,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),{params:Promise.resolve({id:key})});
 for(const t of ['',outsider,'invalid'])for(const body of [{action:'CREATE',id,token:secret},{action:'LIST'},{action:'DETAIL',id},{action:'REVOKE',id},{action:'DOWNLOAD',id,type:'DNI_FRONT'}])assert([401,403].includes((await adm(body,t)).status));
 const create={action:'CREATE',id,token:secret};assert((await Promise.all([adm(create),adm(create)])).every(r=>r.status===200));assert.equal((await db.collection(intakeCollection).get()).size,1);assert.equal((await adm({...create,token:randomBytes(32).toString('base64url')})).status,409);
 assert.equal((await pub({action:'STATUS'},randomBytes(32).toString('base64url'))).status,404);assert.equal((await pub({action:'STATUS'},secret,id,'https://foreign.example')).status,403);
 assert.equal((await pub({action:'SUBMIT',confirmed:true,personal:intakeFixture})).status,400);
 for(const extra of [{amount:'100'},{dueDate:'2030-01-01'},{contractId:'x'}]){assert.throws(()=>parseIntakePersonal({...intakeFixture,...extra}));assert.equal((await pub({action:'SUBMIT',confirmed:true,personal:{...intakeFixture,...extra}})).status,400);}
 await assert.rejects(()=>uploadNoteIntake(db,bucket,id,secret,'DNI_FRONT','text/html',Buffer.from('<script>bad</script>')));await assert.rejects(()=>uploadNoteIntake(db,bucket,id,secret,'DNI_FRONT','application/pdf',intakePng));await assert.rejects(()=>uploadNoteIntake(db,bucket,id,secret,'DNI_FRONT','image/png',Buffer.alloc(10485761)));
 // Reserve before storage; a temporary upload failure is retried using the same object and digest.
 const broken={file:()=>({save:async()=>{throw Error('synthetic storage failure');}})} as unknown as Bucket;
 await assert.rejects(()=>uploadNoteIntake(db,broken,id,secret,'DNI_FRONT','image/png',intakePng));assert.equal((await db.doc(`${intakeCollection}/${id}/documents/DNI_FRONT`).get()).get('state'),'RESERVED');
 await Promise.all([uploadNoteIntake(db,bucket,id,secret,'DNI_FRONT','image/png',intakePng),uploadNoteIntake(db,bucket,id,secret,'DNI_FRONT','image/png',intakePng)]);
 for(const type of intakeDocumentTypes.slice(1)){const req=new Request('http://localhost/api/public/solicitudes-pagare/'+id,{method:'POST',headers:{Origin:'https://www.cuentahogar.com.ar','x-intake-token':secret,'x-document-type':type,'Content-Type':'image/png'},body:new Uint8Array(intakePng)});assert.equal((await publicPOST(req,{params:Promise.resolve({id})})).status,200);}
 await assert.rejects(()=>uploadNoteIntake(db,bucket,id,secret,'DNI_FRONT','image/png',Buffer.concat([intakePng,Buffer.from('other')])));
 const receipt=await(await pub({action:'STATUS'})).json();assert.equal(receipt.documents.length,3);assert(!JSON.stringify(receipt).includes('path'));assert(!JSON.stringify(receipt).includes(intakeFixture.dni));
 const submissions=await Promise.all([pub({action:'SUBMIT',personal:intakeFixture,confirmed:true}),pub({action:'SUBMIT',personal:intakeFixture,confirmed:true})]);assert(submissions.every(r=>r.status===200));assert.equal((await pub({action:'SUBMIT',personal:intakeFixture,confirmed:true})).status,200);assert.equal((await pub({action:'SUBMIT',personal:{...intakeFixture,name:'Otro Nombre'},confirmed:true})).status,409);
 const detail=await(await adm({action:'DETAIL',id})).json();assert.deepEqual(detail.personal,intakeFixture);assert.equal(detail.documents.length,3);assert(!JSON.stringify(detail).includes(secret));assert(!JSON.stringify(detail).includes('tokenHash'));
 assert.deepEqual(Buffer.from(await(await adm({action:'DOWNLOAD',id,type:'DNI_FRONT'})).arrayBuffer()),intakePng);assert.deepEqual((await downloadNoteIntake(db,bucket,id,'DNI_FRONT')).bytes,intakePng);
 const [objects]=await bucket.getFiles({prefix:`${intakeStoragePrefix}/${id}/`});assert.equal(objects.length,3);for(const file of objects){const [metadata]=await file.getMetadata();assert(!metadata.metadata?.firebaseStorageDownloadTokens);const publicDownload=await fetch(`http://127.0.0.1:9199/v0/b/${bucket.name}/o/${encodeURIComponent(file.name)}?alt=media`);assert([401,403].includes(publicDownload.status));const directWrite=await fetch(`http://127.0.0.1:9199/v0/b/${bucket.name}/o?uploadType=media&name=${encodeURIComponent(file.name)}`,{method:'POST',headers:{'Content-Type':'image/png'},body:new Uint8Array(intakePng)});assert([401,403].includes(directWrite.status));}
 // Direct Firestore clients, including the existing Rules admin identity, cannot read or mutate the intake.
 const rulesEmail=readFileSync('firestore.rules','utf8').match(/request\.auth\.token\.email == '([^']+)'/)![1];const rulesUser=await admin.auth().createUser({email:rulesEmail,emailVerified:true}),rulesToken=await p1Token(rulesUser);
 const base=`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/demo-cuenta-hogar/databases/(default)/documents/`;
 for(const t of ['',outsider,rulesToken])for(const path of [`${intakeCollection}/${id}`,`${intakeCollection}/${id}/documents/DNI_FRONT`]){const headers={...(t?{Authorization:'Bearer '+t}:{}),'Content-Type':'application/json'};assert.equal((await fetch(base+path,{headers})).status,403);assert.equal((await fetch(base+path,{method:'PATCH',headers,body:JSON.stringify({fields:{status:{stringValue:'ACTIVE'}}})})).status,403);}
 await revokeNoteIntake(db,id,user.uid);assert.equal((await pub({action:'STATUS'})).status,404);await assert.rejects(()=>uploadNoteIntake(db,bucket,id,secret,'DNI_FRONT','image/png',intakePng));assert.deepEqual((await readNoteIntake(db,id)).personal,intakeFixture);
 const expired=randomUUID();await createNoteIntake(db,expired,secret,user.uid);await db.doc(`${intakeCollection}/${expired}`).update({expiresAt:'2000-01-01T00:00:00.000Z'});await assert.rejects(()=>publicIntakeStatus(db,expired,secret));
 const revokedDuring=randomUUID();await createNoteIntake(db,revokedDuring,secret,user.uid);const racing={file:(path:string)=>{const file=bucket.file(path);return {save:async(...args:Parameters<typeof file.save>)=>{await file.save(...args);await revokeNoteIntake(db,revokedDuring,user.uid);},download:()=>file.download()};}} as unknown as Bucket;
 await assert.rejects(()=>uploadNoteIntake(db,racing,revokedDuring,secret,'DNI_FRONT','image/png',intakePng));assert.equal((await db.doc(`${intakeCollection}/${revokedDuring}/documents/DNI_FRONT`).get()).get('state'),'RESERVED');await assert.rejects(()=>downloadNoteIntake(db,bucket,revokedDuring,'DNI_FRONT'));
 const limited=randomUUID();await createNoteIntake(db,limited,secret,user.uid);await db.doc(`${intakeCollection}/${limited}`).update({rateStart:Date.now(),rateCount:40});assert.equal((await pub({action:'STATUS'},secret,limited)).status,429);
 await Promise.all(Array.from({length:22},()=>createNoteIntake(db,randomUUID(),randomBytes(32).toString('base64url'),user.uid)));const first=await listNoteIntakes(db);assert.equal(first.items.length,20);assert(first.nextCursor);const second=await listNoteIntakes(db,first.nextCursor);assert.equal(new Set([...first.items,...second.items].map(v=>v.id)).size,26);
 await admin.auth().updateUser(user.uid,{disabled:true});assert.equal((await adm({action:'LIST'})).status,401);
 for(const col of ['independent_promissory_notes','solicitudes','solicitudes_cuenta','presupuestos_v2','contractNumbersV2','ledger_movimientos'])assert.equal((await db.collection(col).get()).size,0);
 assert.equal((await db.collection(intakeCollection).where('status','==','SUBMITTED').get()).size,0); // submitted fixture was explicitly revoked above
 console.log('NOTE_INTAKE_AUTH_RULES_PRIVATE_STORAGE_EXPIRY_REVOKE_RETRY_CONCURRENCY_NO_FINANCIAL_FIELDS_NO_CONTRACTS=PASS');await admin.app().delete();
}
if(process.argv[1]?.endsWith('testIndependentNoteIntakeEmulator.ts'))main().catch(e=>{console.error(e);process.exitCode=1;});
