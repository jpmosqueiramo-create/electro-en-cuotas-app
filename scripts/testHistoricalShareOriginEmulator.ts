import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {isHistoricalShareOriginAllowed} from '../src/lib/historicalShareOrigin';
import {admin} from '../src/lib/firebaseAdmin';
import {historicalSalesCommand} from '../src/lib/historicalSalesServer';
import {POST as create} from '../src/app/api/admin/ventas-anteriores/seguimiento/route';
import {POST as guest} from '../src/app/api/seguimiento-ventas/[shareId]/route';
import {POST as comment} from '../src/app/api/afiliado/ventas-anteriores/route';
async function main(){
 const origin='https://www.cuentahogar.com.ar',internal='http://127.0.0.1:8080';
 const request=(url:string,o:string|null,extra:Record<string,string>={})=>new Request(url,{headers:{...(o?{Origin:o}:{}),...extra}});
 for(const mode of ['production','test'] as const){
  for(const o of [origin,'https://cuentahogar.com.ar','https://cuenta-hogar--negocio-facil-page.us-central1.hosted.app'])assert(isHistoricalShareOriginAllowed(request(internal,o),mode));
  for(const o of [null,'null','https://evil.invalid','http://www.cuentahogar.com.ar',origin+'.evil.invalid',origin+':444',origin+'/',origin+'/admin','https://www.cuentahogar.com.ar@evil.invalid'])assert.equal(isHistoricalShareOriginAllowed(request(internal,o,{'x-forwarded-host':'www.cuentahogar.com.ar','x-forwarded-proto':'https',Host:'www.cuentahogar.com.ar'}),mode),false);
  assert.equal(isHistoricalShareOriginAllowed(request('https://evil.invalid','https://evil.invalid'),mode),false);
 }
 assert.equal(isHistoricalShareOriginAllowed(request('http://localhost:3300','http://localhost:3300'),'production'),false);
 assert(isHistoricalShareOriginAllowed(request('http://localhost:3300','http://localhost:3300'),'test'));
 assert.equal(isHistoricalShareOriginAllowed(request('http://localhost:3300','http://localhost:3301'),'test'),false);
 const db=admin.firestore(),prefix='origin-'+randomUUID(),password='Synthetic-origin-123';
 async function login(email:string){
  const old=await admin.auth().getUserByEmail(email).catch(()=>null);
  const u=old?await admin.auth().updateUser(old.uid,{password,emailVerified:true,disabled:false}):await admin.auth().createUser({email,password,emailVerified:true});
  const r=await fetch('http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});assert.equal(r.status,200);return {uid:u.uid,token:(await r.json()).idToken as string};
 }
 const owner=await login(process.env.NEXT_PUBLIC_ADMIN_EMAIL!),seller=await login(prefix+'@example.invalid');
 const vendorId=prefix+'-vendor',saleId=prefix+'-sale';await db.collection('vendedores').doc(vendorId).set({activo:true,authUid:seller.uid,nombre:'Vendedora proxy sintética'});
 await historicalSalesCommand(db,{saleId,commandId:'create',expectedRevision:0,action:'CREATE',data:{vendorId,clientName:'Cliente proxy ficticia',product:'Producto sintético',saleDate:'2024-01-01',clientDocument:'',phone:'',notes:'',originalReference:'',installments:[{number:1,dueDate:null,amountCents:10000,paidCents:0,paidOn:null}]}},owner.uid);
 const post=(path:string,body:unknown,token?:string,o:string|null=origin,cookie?:string)=>new Request(internal+path,{method:'POST',headers:{'Content-Type':'application/json',...(o?{Origin:o}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(cookie?{Cookie:cookie}:{}),'x-forwarded-host':'www.cuentahogar.com.ar','x-forwarded-proto':'https'},body:JSON.stringify(body)});
 const adminPath='/api/admin/ventas-anteriores/seguimiento',accountId=randomUUID(),guestId=randomUUID();
 const accountBody={action:'CREATE',id:accountId,vendorId,saleIds:[saleId]},secret=randomBytes(32).toString('hex'),guestBody={...accountBody,action:'CREATE_LINK',id:guestId,accessToken:secret};
 for(const o of [null,'https://evil.invalid'])assert.equal((await create(post(adminPath,guestBody,owner.token,o))).status,403);
 assert.equal((await create(post(adminPath,guestBody))).status,401);
 assert.equal((await create(post(adminPath,guestBody,seller.token))).status,403);
 assert.equal((await create(post(adminPath,accountBody,owner.token))).status,200);
 assert.equal((await create(post(adminPath,guestBody,owner.token))).status,200);
 const ctx={params:Promise.resolve({shareId:guestId})},guestPath='/api/seguimiento-ventas/'+guestId;
 const opened=await guest(post(guestPath,{action:'OPEN',accessToken:secret}),ctx);assert.equal(opened.status,200);const cookie=opened.headers.get('set-cookie')!.split(';')[0];
 const note={saleId,commandId:randomUUID(),text:'Comentario con dominio público y URL interna.'};
 for(const o of [null,'https://evil.invalid'])assert.equal((await guest(post(guestPath,{action:'COMMENT',...note},undefined,o,cookie),ctx)).status,403);
 assert.equal((await guest(post(guestPath,{action:'COMMENT',...note},undefined,origin,cookie),ctx)).status,200);
 const sellerNote={...note,commandId:randomUUID(),shareId:accountId};
 assert.equal((await comment(post('/api/afiliado/ventas-anteriores',sellerNote,seller.token))).status,200);
 assert.equal((await comment(post('/api/afiliado/ventas-anteriores',{...sellerNote,commandId:randomUUID()},seller.token,'https://evil.invalid'))).status,403);
 assert.equal((await create(post(adminPath,{action:'REVOKE',id:guestId},owner.token))).status,200);
 assert.equal((await guest(post(guestPath,{action:'OPEN',accessToken:secret}),ctx)).status,403);
 console.log('PASS proxy origin: exact public allowlist, internal request URL, no trust in forwarded headers, production localhost denied, missing/foreign origins denied, auth preserved, both link creations, guest open/comment, account comment and revocation');
 await admin.app().delete();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
