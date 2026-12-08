import "./helpers/requireSafeEmulatorEnvironment";
import {readFileSync} from "node:fs";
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
    const bmx = "document.querySelector('[data-reference-row=bmx-demo]')";
    await browser.until(`${bmx}?.querySelector('[data-minimum-term="8"]')?.innerText.includes('50.390')`,"mínimo en la BMX");
    assert.equal(await browser.evaluate(`${row}.querySelector('[data-minimum-term]')`),null);
    assert.equal(await browser.evaluate(`${bmx}.querySelector('[data-minimum-term="12"]')`),null);
    await browser.clickText("Editar",bmx);
    await browser.until("document.querySelector('#minimum-factor-8')?.innerText.includes('50.390')","mínimo junto al factor");
    await browser.evaluate(`(()=>{
      const input=document.querySelector('input[aria-label="Factor 8 cuotas"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'2.32');
      input.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await browser.until("!document.querySelector('#minimum-factor-8')","factor suficiente");
    await browser.clickText("Guardar cambios");
    await browser.until(`!${bmx}.querySelector('[data-minimum-term]')`,"aviso retirado al guardar");
    if(await browser.evaluate("!!document.querySelector('dialog[open]')")) await browser.clickText("Cerrar editor");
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
    await browser.clickText("Abrir carga masiva");
    const excel=readFileSync("scripts/fixtures/ofertas-bicicletas.xlsx").toString("base64");
    await browser.evaluate(`(()=>{
      const files=new DataTransfer();
      files.items.add(new File([Uint8Array.from(atob(${JSON.stringify(excel)}),c=>c.charCodeAt(0))],"bicicletas.xlsx"));
      const input=document.querySelector('[data-testid=catalog-bulk] input[type=file]');
      input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await browser.until("document.body.innerText.includes('Listo para revisar')","Excel leído");
    await browser.clickText("Revisar carga");
    await browser.until("document.querySelectorAll('[data-testid=catalog-bulk-row]').length===3","tres filas del Excel");
    await browser.clickText("Confirmar carga de 3 productos");
    await browser.until("document.querySelectorAll('[data-reference-row] input:checked').length===3","selección de la carga");
    await browser.until("document.body.innerText.includes('La carga quedó seleccionada')","carga guardada");
    await browser.clickText("Publicar seleccionados");
    await browser.until("!!document.querySelector('dialog input[name=until]')","condiciones del lote");
    for(const [key,value] of Object.entries(terms)) await browser.evaluate(`document.querySelector('dialog [name=${key}]').value=${JSON.stringify(value)}`);
    await browser.clickText("Calcular ofertas del lote");
    await browser.until("document.querySelector('dialog')?.innerText.includes('50.390')","mínimo del producto afectado");
    await browser.clickText("Confirmar publicación");
    await browser.until("document.body.innerText.includes('2 referencias publicadas. Omitidas: 1')","publicación del lote");
    const published=(await db.collection("catalogo_publico").get()).docs.filter(doc=>doc.id.startsWith("carga_"));
    assert.deepEqual(published.map(doc=>doc.get("nombre")).sort(),["Bicicleta Excel 0","Bicicleta Excel 1"]);
    for(const doc of published) assert.deepEqual(doc.get("offer.plans").map((p:{count:number})=>p.count),[8,12]);
    await browser.navigate("/servicio-de-compra");
    await browser.until(`document.querySelector('[data-public-reference="${id}"]')?.innerText.includes('CFTEA')`,"CFTEA en catálogo");
    // Renew expired commercial terms without using unpublished editor changes.
    const today=new Date().toLocaleDateString("en-CA",{timeZone:"America/Argentina/Buenos_Aires"});
    const offset=(n:number)=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
    const publicRef=db.doc("catalogo_publico/"+id);
    await publicRef.update({"offer.from":offset(-4),"offer.until":offset(-1),enabledPlanCounts:[8]});
    await browser.navigate("/admin/productos");
    await browser.until("!!document.querySelector('[data-reference-row]')","listado cargado");
    await browser.clickText("Renovar todas las publicadas");
    await browser.until("!!document.querySelector('dialog input[type=date]')","fecha de renovación");
    await browser.evaluate(`(()=>{
      const input=document.querySelector('dialog input[type=date]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(offset(4))});
      input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await browser.clickText("Revisar vigencias");
    await browser.until("document.querySelector('dialog')?.innerText.includes('1 para renovar · 2 ya cumplen')","clasificación del lote");
    await browser.clickText("Confirmar renovación de 1");
    await browser.until("document.querySelector('dialog')?.innerText.includes('1 renovadas')","reactivación");
    await browser.clickText("Revisar vigencias");
    await browser.until("document.querySelector('dialog')?.innerText.includes('0 para renovar · 3 ya cumplen')","repetición idempotente");
    await browser.navigate("/servicio-de-compra/"+id);
    await browser.until(`!!document.querySelector('a[href*="cuotas=8"]')`,"solicitud del plan conservado");
    await browser.click('a[href*="cuotas=8"]');
    await browser.until(`location.pathname==='/solicitar' && document.querySelector('[aria-label="Plan publicado"]')?.value==='8' && document.body.innerText.includes('CFTEA')`,"solicitud abierta con la oferta renovada");
    assert.equal((await db.collection("solicitudes_cuenta").get()).size,0);
    console.log("PASS Futura publicada desde Chrome en emuladores",offer.plans);
  } finally {await browser?.close();app.kill();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
