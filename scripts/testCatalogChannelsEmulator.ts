import "./helpers/requireSafeEmulatorEnvironment";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { admin } from "../src/lib/firebaseAdmin";
import { POST as save } from "../src/app/api/admin/catalogo/referencias/[id]/guardar/route";
import { POST as direct } from "../src/app/api/afiliado/solicitudes/directa/route";
import { GET as affiliate } from "../src/app/api/afiliado/catalogo/route";
import { GET as detail } from "../src/app/api/catalogo/[id]/route";
import { GET as catalog } from "../src/app/api/catalogo/route";
import { handleCatalogPublication } from "../src/lib/catalogPublicationHttp";
import { createCatalogReferenceDraft } from "../src/lib/catalogReferenceEditor";
import { p1Token, p1User } from "./testPortalP1Emulator";

async function main() {
  assert.equal(process.env.GCLOUD_PROJECT,"demo-cuenta-hogar");
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,"127.0.0.1:8080");
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,"127.0.0.1:9099");
  const email=process.env.NEXT_PUBLIC_ADMIN_EMAIL!;
  assert.match(email,/@example\.test$/);
  const id="store-"+randomUUID(), context={params:Promise.resolve({id})};
  const db=admin.firestore();
  const product=db.doc("productos/"+id), publication=db.doc("catalogo_publico/"+id), vendor=db.doc("vendedores/"+id);
  const users:string[]=[];
  function request(token?:string,data?:unknown) {
    return new NextRequest("http://localhost/api/test",{
      method:data===undefined?"GET":"POST",
      headers:token?{"Content-Type":"application/json",Authorization:"Bearer "+token}:{},body:data===undefined?undefined:JSON.stringify(data)
    });
  }
  try {
    const owner=await admin.auth().createUser({email,emailVerified:true});
    users.push(owner.uid);
    const seller=await p1User("store");
    users.push(seller.uid);
    const [adminToken,token]=await Promise.all([p1Token(owner),p1Token(seller)]);
    const raw={nombre:"Referencia sintética",descripcion:"Modelo A",imagenUrls:["/logo-cuenta-hogar-oficial.png"],
      proveedor:"INTERNO",costoProveedor:400000,factoresPlanes:{1:1.1,8:2.4,12:4},planesActivos:{1:true,8:true,12:true}};
    const legacy={nombre:raw.nombre,descripcion:raw.descripcion,imagenUrls:raw.imagenUrls,publicado:true,schemaVersion:1,
      referenciaId:id,planesPublicados:[{cuotas:1,cuotaEstimada:888888}],offer:{private:"INTERNO"},oldDate:new Date()};
    await product.create(raw);
    await publication.create(legacy);
    const read=async()=>{const response=await detail(request(),context);assert.equal(response.status,200);return response.json();};
    const before=await read();
    assert.deepEqual(before.planesPublicados,[]);
    assert.doesNotMatch(JSON.stringify(before),/888888|INTERNO|storePrices|offer/);
    assert.equal((await affiliate(request())).status,403);
    assert.equal((await affiliate(request(token))).status,403);
    await vendor.create({authUid:seller.uid,activo:true});
    const draft=createCatalogReferenceDraft(raw);
    const prices={single:60000000,transfer:60000000,net:49586777,transferNet:49586777,visaPayment:21000033,visaCfteaBps:2830};
    const body={draft,storePrices:prices,previousPrices:null};
    assert.equal((await save(request(token,body),context)).status,403);
    assert.equal((await save(request(adminToken,body),context)).status,400);
    draft.factoresPlanes[12]=3;
    const write=async(payload:unknown)=>save(request(adminToken,payload),context);
    assert.equal((await write(body)).status,200);
    assert.deepEqual(await read(),before);
    const preview=async()=>{const r=await handleCatalogPublication(request(adminToken),context,"preview");assert.equal(r.status,200);return r.json();};
    const publish=(expectedFingerprint:string)=>handleCatalogPublication(request(adminToken,{expectedFingerprint}),context,"publish");
    const old=await preview();
    const updated={...prices,visaPayment:21100033};
    assert.equal((await write({...body,previousPrices:prices,storePrices:updated})).status,200);
    assert.equal((await write(body)).status,400);
    assert.equal((await publish(old.fingerprint)).status,409);
    const ready=await preview();
    assert.equal((await (await publish(ready.fingerprint)).json()).status,"PUBLISHED");
    assert.equal((await (await publish(ready.fingerprint)).json()).status,"ALREADY_CURRENT");
    const published=await read();
    assert.deepEqual(published.storePrices,updated);
    assert.deepEqual(published.planesPublicados,[]);
    assert.doesNotMatch(JSON.stringify(published),/INTERNO|costo|factor|offer|888888/i);
    const find=(list:{items:{referenciaId:string;planesPublicados:unknown[]}[]})=>list.items.find(item=>item.referenciaId===id);
    assert.deepEqual(find(await (await catalog()).json()),published);
    const privateRead=async()=>find(await (await affiliate(request(token))).json());
    const dto=await privateRead();
    assert.deepEqual(dto?.planesPublicados,[{cuotas:8,cuotaEstimada:120000},{cuotas:12,cuotaEstimada:100000}]);
    assert.doesNotMatch(JSON.stringify(dto),/INTERNO|costo|factor|storePrices|visa|transfer|offer/i);
    const directPreview=(plan:number)=>direct(request(token,{action:"PREVIEW",input:{
      productId:id,plan,name:"Prueba local",whatsapp:"1100000000",locality:"Local"
    }}));
    await product.update({"factoresPlanes.12":4});
    const quotation=await directPreview(12);
    assert.equal(quotation.status,200);
    const {view}=await quotation.json();
    assert.deepEqual(view.planesOfrecidos,[{cuotas:12,cuotaEstimada:100000}]);
    assert.doesNotMatch(JSON.stringify(view),/INTERNO|costo|factor|storePrices|visa|transfer|offer/i);
    assert.equal((await directPreview(1)).status,409);
    await product.update({"planesActivos.12":false});
    assert.equal((await directPreview(12)).status,409);
    assert.deepEqual((await privateRead())?.planesPublicados,[{cuotas:8,cuotaEstimada:120000}]);
    assert.deepEqual(await read(),published);
    await vendor.update({activo:false});
    assert.equal((await affiliate(request(token))).status,403);
    console.log("PASS permisos, guardado privado, publicación idempotente, conflictos y separación de importes");
  } finally {
    await Promise.all([vendor.delete(),product.delete(),publication.delete(),...users.map(uid=>admin.auth().deleteUser(uid))]);
  }
}
main().catch(e=>{console.error(e instanceof Error?e.message:"Falló el simulacro");process.exitCode=1;}).finally(()=>admin.app().delete());
