import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { admin } from '../src/lib/firebaseAdmin';
import { ADMIN_EMAIL } from '../src/lib/adminAuth';
import { POST } from '../src/app/api/admin/catalogo/referencias/[id]/guardar/route';
import { GET } from '../src/app/api/catalogo/cambios/route';
import { catalogC2Fixture } from './helpers/catalogReferenceC2Fixtures';
import { prepareCatalogPublication } from '../src/lib/catalogPublicationContent';
import { createCatalogReferenceDraft } from '../src/lib/catalogReferenceEditor';
import { parsePublicCatalogReference } from '../src/lib/publicCatalogContract';

async function run(){
  const db=admin.firestore(), id='live-test-'+process.pid;
  const ref=db.doc('productos/'+id), pub=db.doc('catalogo_publico/'+id);
  const product={...catalogC2Fixture(),planesActivos:{8:true,12:true}};
  const dto=prepareCatalogPublication(id,product).dto!;
  const payment=dto.planesPublicados[0].cuotaEstimada*100;
  const offer={cash:payment*6,cashEnabled:false,from:'2026-01-01',until:'2099-01-01',
    territory:'Demo',availability:'Disponible',plans:[{count:8,payment,total:payment*8,
      cftea:20,calendar:'ENTREGA_30D',days:Array.from({length:8},(_,i)=>i*30)}]};
  await ref.set(product);
  await pub.set({...dto,offer,estimatedPlanCounts:[12]});
  const signup=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo',
    {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:ADMIN_EMAIL,password:'DemoOnlyPassword123!',returnSecureToken:true})});
  assert.equal(signup.status,200);
  const {idToken}=await signup.json();
  const controller=new AbortController();
  const reader=GET(new Request('http://localhost',{signal:controller.signal})).body!.getReader();
  try{
    await reader.read();
    // A private plan may not be part of the approved public projection.
    const privateDraft = createCatalogReferenceDraft(product);
    privateDraft.planesActivos[6] = true;
    await ref.set({...product,planesActivos:privateDraft.planesActivos});
    const nextOffer = {...offer,from:'2099-01-02',until:'2099-02-01'};
    await pub.update({nextOffer});
    const previous = (await pub.get()).data()!;
    const edit = await POST(new NextRequest('http://localhost',{method:'POST',headers:{Authorization:'Bearer '+idToken},
      body:JSON.stringify({draft:{...privateDraft,descripcion:'Descripción actualizada',imagenUrls:['/nueva.jpg']}})}),{params:Promise.resolve({id})});
    assert.equal(edit.status,200,await edit.text());
    assert.deepEqual((await pub.get()).data(),{...previous,descripcion:'Descripción actualizada',imagenUrls:['/nueva.jpg']});
    const beforeCommercial = (await pub.get()).data();
    const changedCost = {...privateDraft,costoProveedor:"581000"};
    const cost = await POST(new NextRequest('http://localhost',{method:'POST',headers:{Authorization:'Bearer '+idToken},
      body:JSON.stringify({draft:changedCost})}),{params:Promise.resolve({id})});
    assert.equal(cost.status,200);
    assert.equal((await cost.json()).offerPending,true);
    assert.equal((await ref.get()).get('costoProveedor'),581000);
    const factor = await POST(new NextRequest('http://localhost',{method:'POST',headers:{Authorization:'Bearer '+idToken},
      body:JSON.stringify({change:{terms:[8],factor:2.75}})}),{params:Promise.resolve({id})});
    assert.equal(factor.status,200);
    assert.equal((await factor.json()).offerPending,true);
    assert.equal((await ref.get()).get('factoresPlanes.8'),2.75);
    assert.deepEqual((await pub.get()).data(),beforeCommercial);
    await ref.set(product);
    await pub.set({...dto,offer,estimatedPlanCounts:[12]});
    for(const enabled of [[12],[8,12],[8],[],[12]]){
      const draft=createCatalogReferenceDraft(product);
      draft.planesActivos[8]=enabled.includes(8); draft.planesActivos[12]=enabled.includes(12);
      const response=await POST(new NextRequest('http://localhost',{method:'POST',headers:{Authorization:'Bearer '+idToken},body:JSON.stringify({draft})}),{params:Promise.resolve({id})});
      assert.equal(response.status,200,await response.text());
      const event=await reader.read();
      assert.match(new TextDecoder().decode(event.value),/data: cambio/);
      assert.deepEqual(parsePublicCatalogReference(id,(await pub.get()).data(),true)?.planesPublicados.map(p=>p.cuotas),enabled);
    }
  }finally{controller.abort();}
}
run().then(()=>{console.log('PASS edición pública y notificación, planes 8 y 12');process.exit(0);}).catch(e=>{console.error(e);process.exit(1);});
