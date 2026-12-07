import "./helpers/requireSafeEmulatorEnvironment";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {spawn} from "node:child_process";
import {admin} from "../src/lib/firebaseAdmin";
import {CatalogBrowser} from "./helpers/catalogBrowser";
import {saveLoopTariffs} from "../src/lib/loopServiceTariffsServer";
import {loopReferenceTariffs} from "../src/lib/loopServiceTariffs";
import {buildCatalogReferencePrivatePatch,createCatalogReferenceDraft} from "../src/lib/catalogReferenceEditor";
import {previewCatalogReferencePublication} from "../src/lib/catalogPublicationService";

async function main() {
  const db=admin.firestore(), id="futura-hueso-demo";
  const email=process.env.NEXT_PUBLIC_ADMIN_EMAIL!, password=randomUUID();
  await admin.auth().createUser({email,password,emailVerified:true});
  await saveLoopTariffs(db,{...loopReferenceTariffs,C:{managementCents:4800000,deliveryCents:12000000,assistanceCents:6000000}},0,"admin-demo");
  const draft=createCatalogReferenceDraft();
  Object.assign(draft,{nombre:"Futura R29 Hueso",descripcion:"Bicicleta de prueba",proveedor:"Demo",costoProveedor:"244379",categoriaLogistica:"C",imagenUrls:["/entrega1.jpg"]});
  draft.planesActivos={8:true,12:true};
  draft.factoresPlanes={...draft.factoresPlanes,8:2.12,12:3};
  const patch=buildCatalogReferencePrivatePatch(draft);
  await db.doc("productos/"+id).set(patch);
  const terms={until:"2099-12-31",territory:"Zona demo",availability:"Stock de prueba"};
  await db.doc("productos/bmx-demo").set({...patch,costoProveedor:174719});
  await assert.rejects(previewCatalogReferencePublication(db,"bmx-demo",terms),/50.390/);
  const app=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port","3000"],{stdio:"inherit"});
  let browser: CatalogBrowser | undefined;
  try {
    for(let i=0;;i++) {
      try {if((await fetch("http://127.0.0.1:3000/login")).ok) break;} catch {}
      if(i>120 || app.exitCode!==null) throw Error("No inició Next");
      await new Promise(resolve=>setTimeout(resolve,400));
    }
    browser=await CatalogBrowser.open({origin:"http://127.0.0.1:3000",debugPort:9237});
    await browser.navigate("/login");
    await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'","Auth local");
    await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(email)},${JSON.stringify(password)}).then(()=>true)`);
    await browser.navigate("/admin/productos");
    const row=`document.querySelector('[data-reference-row="${id}"]')`;
    await browser.until(`!!${row}`,"bicicleta en el panel");
    await browser.clickText("Previsualizar publicación",row);
    await browser.until("!!document.querySelector('dialog input[name=until]')","oferta inicial");
    for(const [key,value] of Object.entries(terms)) await browser.evaluate(`document.querySelector('dialog [name=${key}]').value=${JSON.stringify(value)}`);
    await browser.clickText("Calcular cuotas y CFTEA");
    await browser.until("document.querySelector('dialog')?.innerText.includes('CFTEA') && !![...document.querySelectorAll('dialog button')].find(b=>b.innerText==='Publicar'&&!b.disabled)","oferta lista");
    assert.equal((await db.doc("catalogo_publico/"+id).get()).exists,false);
    await browser.clickText("Publicar");
    await browser.until("document.body.innerText.includes('Referencia publicada.')","confirmación");
    const offer=(await db.doc("catalogo_publico/"+id).get()).get("offer");
    assert.deepEqual(offer.plans.map((p:{count:number;payment:number})=>[p.count,p.payment]),[[8,6479000],[12,6119000]]);
    assert(offer.plans.every((p:{cftea:number})=>p.cftea>0));
    await browser.navigate("/servicio-de-compra");
    await browser.until(`document.querySelector('[data-public-reference="${id}"]')?.innerText.includes('CFTEA')`,"CFTEA en catálogo");
    console.log("PASS Futura publicada desde Chrome en emuladores",offer.plans);
  } finally {await browser?.close();app.kill();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
