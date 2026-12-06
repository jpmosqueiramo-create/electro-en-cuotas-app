import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { admin } from '../src/lib/firebaseAdmin';
import { GET, POST } from '../src/app/api/admin/catalogo/proveedores/route';

async function main(){
  const email=process.env.NEXT_PUBLIC_ADMIN_EMAIL!;
  const password=randomUUID();
  await admin.auth().createUser({email,password,emailVerified:true});
  const login=await fetch('http://'+process.env.FIREBASE_AUTH_EMULATOR_HOST+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password,returnSecureToken:true})});
  const {idToken}=await login.json();
  const url='http://localhost/api/admin/catalogo/proveedores';
  const headers={Authorization:'Bearer '+idToken,'Content-Type':'application/json'};
  const save=(data:unknown)=>POST(new Request(url,{method:'POST',headers,body:JSON.stringify(data)}));
  const draft={name:'Proveedor Demo',address:'Calle de prueba 1',taxId:'20-12345678-6',revision:0};
  assert.equal((await GET(new Request(url))).status,401);
  assert.equal((await save({...draft,taxId:'123'})).status,400);
  assert.equal((await save(draft)).status,200);
  assert.equal((await save({...draft,name:'proveedor demo'})).status,409);
  const lookup=await GET(new Request(url+'?name=PROVEEDOR%20%20DEMO',{headers}));
  assert.equal((await lookup.json()).supplier.taxId,'20123456786');
  assert.equal((await save({...draft,address:'Calle de prueba 2',revision:1})).status,200);
  const list=await GET(new Request(url,{headers}));
  assert.equal((await list.json()).suppliers.find((s:{name:string})=>s.name===draft.name).address,'Calle de prueba 2');
  console.log('Proveedores: alta, selección por nombre histórico, edición, CUIT y acceso verificados.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>admin.app().delete());
