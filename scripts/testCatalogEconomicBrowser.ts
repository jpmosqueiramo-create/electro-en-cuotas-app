import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {admin} from '../src/lib/firebaseAdmin';
import {adminEmail,adminPassword} from './helpers/adminSolicitudesFixtures';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {loopReferenceTariffs} from '../src/lib/loopServiceTariffs';
import {loopTariffsPath} from '../src/lib/loopServiceTariffsServer';
import {createCatalogReferenceDraft,buildCatalogReferencePrivatePatch} from '../src/lib/catalogReferenceEditor';

export async function testCatalogEconomicBrowser(){
 const db=admin.firestore(),modalities=process.argv.includes('--modalities');
 await admin.auth().createUser({email:adminEmail,password:adminPassword,emailVerified:true});
 await db.doc(loopTariffsPath).set({schemaVersion:'LOOP_SERVICE_TARIFFS_V1',revision:1,tariffs:loopReferenceTariffs});
 const draft={...createCatalogReferenceDraft(),categoriaLogistica:'C' as const,imagenUrls:['/entrega1.jpg'],nombre:'Referencia sintética',descripcion:'Prueba económica',proveedor:'Proveedor sintético',costoProveedor:modalities?'580000':'399979'};
 draft.planesActivos[8]=draft.planesActivos[12]=true;
 if(!modalities)draft.factoresPlanes[12]=3;
 else draft.planesActivos[8]=false;
 if(process.argv.includes('--eligibility')){
  draft.costoProveedor='30000';draft.factoresPlanes[8]=2;draft.factoresPlanes[12]=8;
 }
 await db.doc('productos/ejemplo-economico').set({...buildCatalogReferencePrivatePatch(draft),activo:false,publicado:false,stock:[]});
 const browser=await CatalogBrowser.open();
 try{
  await browser.navigate('/login');
  await browser.until("typeof window.__FIREBASE_SIGN_IN__==='function'",'auth hook');
  await browser.evaluate(`window.__FIREBASE_SIGN_IN__(${JSON.stringify(adminEmail)},${JSON.stringify(adminPassword)}).then(()=>true)`);
  const api='http://localhost:3000/api/admin/catalogo/tarifas-producto';
  assert.equal((await fetch(api,{method:'POST'})).status,401);
  const account=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'cliente-p31@example.test',password:'synthetic-p31-only',returnSecureToken:true})});
  assert(account.ok);
  const member=(await account.json()).idToken;
  assert.equal((await fetch(api,{method:'POST',headers:{Authorization:'Bearer '+member}})).status,403);
  const adminToken=await browser.evaluate("window.__FIREBASE_AUTH__.currentUser.getIdToken()");
  const base='http://127.0.0.1:8080/v1/projects/demo-cuenta-hogar/databases/(default)/documents/catalogo_tarifas_particulares/ejemplo-economico';
  for(const token of [adminToken,member])for(const suffix of ['', '/revisions/1','/commands/prueba']){
   const response=await fetch(base+suffix,{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({fields:{revision:{integerValue:'42'}}})});
   assert.equal(response.status,403);
  }
  for(const width of [1280,390]){
   await browser.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width===390});
   await browser.navigate('/admin/productos');
   const scope="document.querySelector('[data-reference-row=\"ejemplo-economico\"]')";
   await browser.until(`!!${scope}`,'catálogo administrativo');
   const editorial=await browser.evaluate(`(async()=>{
    const headers={Authorization:'Bearer '+await window.__FIREBASE_AUTH__.currentUser.getIdToken()};
    const url='/api/admin/catalogo/referencias/ejemplo-economico';
    const response=await fetch(url+'/preview',{headers});const data=await response.json();
    const publication=await fetch(url+'/publicar',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({expectedFingerprint:data.fingerprint})});
    return [response.status,data.validation.valid,publication.status,(await publication.json()).error];
   })()`);
   assert.deepEqual(editorial,[200,true,409,'FINANCED_PUBLICATION_DISCLOSURES_INCOMPLETE']);
   await browser.clickText('Editar',scope);
   await browser.click('[data-economic-panel] > summary');
   const panel="document.querySelector('[data-economic-panel]')";
   if(process.argv.includes('--eligibility')){
    const section='[aria-label="Elegibilidad económica"]';
    for(const [value,status,file] of [['30000','Ofrecer este producto en 12','mixto'],['10000','Evaluar ofrecer de contado','negativos'],['500000','8 cuotas · POSITIVA','positivos']]){
     const selector='label:has(input[type=number][step="0.01"][min="0.01"]) input';
     await browser.change(selector,value);
     await browser.until(`document.querySelector('${section}').innerText.includes('${status}')`,file);
     await browser.evaluate(`document.querySelector('${section}').scrollIntoView({block:'center'})`);
     await browser.screenshot('p53-'+file+'-'+width+'.png');
    }
    await browser.change('label:has(input[type=number][step="0.01"][min="0.01"]) input','50000');
    await browser.change('[aria-label="Factor 8 cuotas"]','4.8');
    await browser.until(`document.querySelector('${section}').innerText.includes('Sin intereses compensatorios')`,'financiación cero');
    await browser.evaluate(`document.querySelector('${section}').scrollIntoView({block:'center'})`);
    await browser.screenshot('p53-cero-'+width+'.png');
    continue;
   }
   if(modalities){
    await browser.clickText('Personalizar tarifas de este producto',panel);
    await browser.change('[aria-label="Gestión"]','45000');
    await browser.evaluate(`(()=>{const select=${panel}.querySelector('select');select.value='INSTALLMENTS';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await browser.change('[data-economic-panel] label:has(select) + label input','Traslado adicional');
    await browser.change('[data-economic-panel] label:has(select) + label + label input','500');
    await browser.change('[data-economic-panel] input[type=date]','2026-12-05');
    await browser.until(`${panel}.innerText.includes('725.000') && ${panel}.innerText.includes('775.500') && ${panel}.innerText.includes('50.500')`,'modalidades del plan');
    await browser.evaluate(`${panel}.querySelector('section h4').scrollIntoView({block:'start'})`);
    await browser.screenshot('modalidades-'+width+'.png');
    continue;
   }
   await browser.until(`${panel}.innerText.includes('539.979') && ${panel}.innerText.includes('12 cuotas') && ${panel}.innerText.includes('8 cuotas')`,'comparación de planes');
   await browser.clickText('Personalizar tarifas de este producto',panel);
   await browser.change('[aria-label="Gestión"]','50000');
   await browser.until(`${panel}.innerText.includes('549.979')`,'personalización');
   const reasonSelector='[data-economic-panel] input[form="private-economic-simulation"]:not([type]):not([aria-label])';
   await browser.change(reasonSelector,'Verificación de guardado');
   await browser.clickText('Guardar tarifas particulares',panel);
   await browser.until(`${panel}.innerText.includes('Configuración particular guardada')`,'guardado persistente');
   await browser.evaluate(`${panel}.scrollIntoView({block:'start'})`);
   await browser.screenshot('p31-guardado-'+width+'.png');
   await browser.change(reasonSelector,'Restauración verificada');
   await browser.clickText('Restablecer tarifas generales',panel);
   await browser.until(`${panel}.innerText.includes('Tarifa general vigente')`,'restauración persistente');
   await browser.screenshot('p31-restaurado-'+width+'.png');
   await browser.until(`${panel}.innerText.includes('539.979')`,'restauración');
   await browser.evaluate(`${panel}.scrollIntoView({block:'start'})`);
   await browser.screenshot('economia-'+width+'.png');
   await browser.evaluate(`[...${panel}.querySelectorAll('summary')].filter(el=>el.textContent.includes('Vista previa')).at(-1).click()`);
   await browser.evaluate(`[...${panel}.querySelectorAll('details[open]')].at(-1).scrollIntoView({block:'center'})`);
   await browser.screenshot('oferta-privada-'+width+'.png');
  }
  assert.equal(browser.externalFirebase.length,0);
  assert.deepEqual((await db.doc(loopTariffsPath).get()).data()?.tariffs,loopReferenceTariffs);
 }finally{await browser.close();}
}
