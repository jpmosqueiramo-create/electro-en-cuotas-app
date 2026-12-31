import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {GET,POST} from '../src/app/api/afiliado/solicitudes/directa/route';
import {POST as adminPOST} from '../src/app/api/admin/solicitudes/directa/route';
import {seedDirectProduct} from './testDirectRequestsEmulator';
import {previewDirectRequest,directRequestStatus} from '../src/lib/directRequestsServer';
import {contractRefs,publicContractData} from '../src/lib/contractV2Server';
import {catalogVisibilityPath} from '../src/lib/catalogVisibility';
export const sellerPassword='Synthetic-Affiliate-Direct-1234';
export async function sellerFixture(verified=true){
 const email='affiliate-direct-'+randomUUID()+'@example.invalid';
 const u=await admin.auth().createUser({email,password:sellerPassword,emailVerified:verified});
 const login=await fetch('http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:sellerPassword,returnSecureToken:true})});assert.equal(login.status,200);
 const vendor=admin.firestore().collection('vendedores').doc('synthetic-'+u.uid);await vendor.set({activo:true,authUid:u.uid,nombre:'Vendedor afiliado sintético',email});
 return {...u,token:(await login.json()).idToken as string,vendor};
}
export async function publishedFixture(){
 const db=admin.firestore(),input=await seedDirectProduct(),preview=await previewDirectRequest(db,input);
 const publication={schemaVersion:1,referenciaId:input.productId,publicado:true,nombre:preview.view.nombre,descripcion:'Descripción pública sintética',imagenUrls:['/logo-cuenta-hogar-oficial.png'],planesPublicados:preview.view.planesOfrecidos,estimatedPlanCounts:[8]};
 await db.collection('catalogo_publico').doc(input.productId).set(publication);await db.doc(catalogVisibilityPath).set({schemaVersion:1,homeVisible:false,revision:1});
 await db.collection('productos').doc(input.productId).update({descripcion:'PRIVATE-DESCRIPTION'});
 return {input,publication};
}
export async function runAffiliateDirectTests(){
 const db=admin.firestore(),seller=await sellerFixture(),other=await sellerFixture(),unverified=await sellerFixture(false),{input,publication}=await publishedFixture();
 const request=(body?:unknown,token=seller.token)=>new Request('http://localhost:3000/api/afiliado/solicitudes/directa',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const call=(body:unknown,token=seller.token)=>POST(request(body,token));
 const previewBody={action:'PREVIEW',input};
 for(const token of ['', 'invalid',unverified.token])assert.equal((await call(previewBody,token)).status,403);
 assert.equal((await adminPOST(request(previewBody))).status,403,'No administrative authority');
 const duplicate=db.collection('vendedores').doc('duplicate-'+seller.uid);await duplicate.set({activo:true,authUid:seller.uid});assert.equal((await call(previewBody)).status,403);await duplicate.delete();
 await seller.vendor.update({activo:false});assert.equal((await call(previewBody)).status,403);await seller.vendor.update({activo:true});
 const priv=await seedDirectProduct();assert.equal((await call({action:'PREVIEW',input:priv})).status,409,'Private-only reference unavailable');
 const pub=db.collection('catalogo_publico').doc(input.productId);
 await pub.update({publicado:false});assert.equal((await call(previewBody)).status,409);await pub.set(publication);
 await pub.update({planesPublicados:[{cuotas:8,cuotaEstimada:1}]});assert.equal((await call(previewBody)).status,409,'No alternative price engine');await pub.set(publication);
 await pub.update({estimatedPlanCounts:[]});assert.equal((await call(previewBody)).status,409,'No unpublished plans');await pub.set(publication);
 const preview=await (await call(previewBody)).json();assert.ok(preview.fingerprint);
 const noPrivate=(data:unknown)=>{const json=JSON.stringify(data);for(const secret of ['580000','PROVEEDOR-SINTETICO-PRIVADO','PRIVATE-DESCRIPTION','costoProveedor','factores','referenceSnapshot'])assert(!json.includes(secret),secret);};noPrivate(preview);
 const body={action:'CREATE',input,id:randomUUID(),fingerprint:preview.fingerprint,confirmed:true,requestId:randomUUID(),secret:randomBytes(32).toString('base64url')};
 assert.equal((await call({...body,afiliadoAuthUid:other.uid})).status,409);
 assert.equal((await call({...body,confirmed:false})).status,409);
 await pub.update({descripcion:'Cambió la descripción pública'});assert.equal((await call(body)).status,409);assert.equal((await contractRefs(db,body.id,1).family.get()).exists,false);await pub.set(publication);
 const responses=await Promise.all([call(body),call(body)]),values=await Promise.all(responses.map(r=>r.json()));for(let n=0;n<2;n++)assert.equal(responses[n].status,200,JSON.stringify(values[n]));assert.deepEqual(values[0],values[1]);const result=values[0];
 assert.deepEqual(await (await call(body)).json(),result,'Lost response replay');noPrivate(result);
 const refs=contractRefs(db,result.id,1),source=db.collection('solicitudes_cuenta').doc('budget_manual_'+result.id);
 assert.equal((await source.get()).get('afiliadoAuthUid'),seller.uid);assert.equal((await source.get()).get('afiliadoId'),seller.vendor.id);
 assert.equal((await db.collection('solicitudes_cuenta').where('originBudgetId','==',result.id).get()).size,1);assert.equal((await refs.family.collection('versions').get()).size,1);
 assert.equal((await seller.vendor.collection('directRequests').get()).size,1);assert.equal((await refs.acceptance.get()).exists,false);assert.equal((await refs.draft.get()).exists,false);
 noPrivate(await publicContractData(db,result.requestId,result.secret));
 for(const path of ['presupuestos_v2/'+result.id,'vendedores/'+seller.vendor.id+'/directRequests/'+result.id]){
  const r=await fetch('http://'+process.env.FIRESTORE_EMULATOR_HOST+'/v1/projects/demo-cuenta-hogar/databases/(default)/documents/'+path,{headers:{Authorization:'Bearer '+seller.token}});assert.equal(r.status,403,'No direct private Firestore access');
 }
 for(const b of [{action:'STATUS',id:result.id},{action:'RENEW',id:result.id,requestId:randomUUID(),secret:randomBytes(32).toString('base64url')},{action:'REVOKE',id:result.id,requestId:result.requestId},body])assert.equal((await call(b,other.token)).status,409,'Cross-seller denied');
 const history=await (await GET(request())).json();assert.equal(history.items.length,1);noPrivate(history);assert(!JSON.stringify(history).includes(body.secret));assert.equal((await (await GET(request(undefined,other.token))).json()).items.length,0);
 const adminStatus=await directRequestStatus(db,result.id);assert.ok('affiliateEmail' in adminStatus);assert.equal(adminStatus.affiliateEmail,seller.email);
 await seller.vendor.update({activo:false});assert.equal((await call(body)).status,403);assert.equal((await GET(request())).status,403);await seller.vendor.update({activo:true});
 const renewal={action:'RENEW',id:result.id,requestId:randomUUID(),secret:randomBytes(32).toString('base64url')};
 await pub.update({publicado:false});assert.equal((await call(renewal)).status,409);assert.equal((await call({action:'REVOKE',id:result.id,requestId:result.requestId})).status,200);await assert.rejects(publicContractData(db,result.requestId,result.secret));await pub.set(publication);
 const renewed=await call(renewal);assert.equal(renewed.status,200,JSON.stringify(await renewed.clone().json()));assert.deepEqual(await (await call(renewal)).json(),await renewed.json());
 await refs.draft.collection('requests').doc(renewal.requestId).update({expiresAt:'2000-01-01T00:00:00.000Z'});assert.equal((await call(renewal)).status,409,'Expired replay is not success');
 await admin.auth().updateUser(seller.uid,{disabled:true});assert.equal((await GET(request())).status,403);
 await admin.auth().revokeRefreshTokens(other.uid);
 // An old authentication time deterministically exercises revocation in Auth Emulator.
 const parts=other.token.split('.'),payload=JSON.parse(Buffer.from(parts[1],'base64url').toString());payload.auth_time=1;parts[1]=Buffer.from(JSON.stringify(payload)).toString('base64url');assert.equal((await GET(request(undefined,parts.join('.')))).status,403);
 console.log('AFFILIATE_DIRECT_EMULATOR=PASS: verified active account, private/public plan boundary, price parity, independent confirmation, transactional rechecks, own-only access, concurrency, replay, attribution, private fields, revocation, expiration, no automatic acceptance/contract');
}
if(process.argv[1]?.endsWith('testAffiliateDirectRequestsEmulator.ts'))runAffiliateDirectTests().then(()=>admin.app().delete()).catch(e=>{console.error(e);process.exitCode=1;});
