import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {createCatalogReferenceDraft,buildCatalogReferencePrivatePatch} from '../src/lib/catalogReferenceEditor';
import {previewCatalogReferencePublication,publishCatalogReference} from '../src/lib/catalogPublicationService';
import {writeProductTariff} from '../src/lib/productTariffServer';
import {loopReferenceTariffs,loopCategories} from '../src/lib/loopServiceTariffs';
import {saveLoopTariffs} from '../src/lib/loopServiceTariffsServer';
import {CatalogBrowser} from './helpers/catalogBrowser';
import {todayArgentina} from '../src/lib/catalogOfferProjection';

export async function testCatalogOffersP4(){
 const db=admin.firestore(),today=todayArgentina(),future=new Date(Date.parse(today)+7*86400000).toISOString().slice(0,10);
 await saveLoopTariffs(db,loopReferenceTariffs,0,'admin-demo');
 for(const category of loopCategories){
  const id='p4-'+category,draft={...createCatalogReferenceDraft(),nombre:'Producto de prueba '+category,costoProveedor:'580000',imagenUrls:['/entrega1.jpg'],descripcion:'Gestión de compra por mandato',categoriaLogistica:category,proveedor:'PROVEEDOR_PRIVADO'};
  draft.planesActivos[12]=category!=='A';draft.planesActivos[8]=category==='C';
  const patch=buildCatalogReferencePrivatePatch({...draft,planesActivos:{...draft.planesActivos,12:true}});
  await db.doc('productos/'+id).set({...patch,planesActivos:draft.planesActivos,...(category==='A'?{cuota12:0}:{})});
  const override={productId:id,category,expectedRevision:0,generalRevision:1,mode:'PARTICULAR',commandId:randomUUID(),reason:'PRIVADO',tariff:{...loopReferenceTariffs.C,managementCents:4500000},extra:{description:'Traslado adicional',cents:50000,appliesTo:'INSTALLMENTS'},validUntil:null};
  if(category==='C')await writeProductTariff(db,'admin-demo',override);
  const preview=()=>previewCatalogReferencePublication(db,id);
  const initial=await preview();assert(initial.review);
  if(category==='D'){
   if(initial.fingerprint)await assert.rejects(publishCatalogReference(db,id,initial.fingerprint));
   await db.doc('catalogo_publico/'+id).set({...initial.dto,secret:'PRIVADO'});continue;
  }
  const evidence=db.doc('catalogo_tarifas_particulares/'+id+'/publicationReview/current');
  const approval={source:initial.review.source,scope:'EMULATOR_OFFER_REVIEW',from:today,until:future,territory:'Cobertura sintética de prueba',legalReference:'SIMULADA',fiscalReference:'SIMULADA',supplierInvoice:'SINTETICA',availability:"Disponibilidad confirmada para el ensayo",otherServiceTaxesCents:0,supplierIndirectTaxCents:1000000,financialReference:'SIMULADA',financialPolicy:'ACT365_ENTREGA_V1',approvedPlans:category==='A'?[]:[8,12],delivery:future,dueDay:9,cashEnabled:category!=='B'};
  await evidence.set({...approval,until:'2000-01-01'});assert.equal((await preview()).review?.cashStatus,'Oferta vencida');
  await evidence.set({...approval,supplierInvoice:''});
  assert.equal((await preview()).review?.cashStatus,category==='B'?'Modalidad no habilitada':'Revisión fiscal pendiente');
  await evidence.set(approval);const complete=await preview();assert(complete.review?.offer);assert(complete.fingerprint);
  if(category==='C'){
   const offer=complete.review.offer;assert.equal(offer.cash,72500000);assert.equal(offer.plans.length,2);
   assert.equal(offer.cashExtra,undefined);assert.equal(offer.plans[0].extra,'Traslado adicional');
   assert.equal(offer.net,offer.cash-1000000-780992-1735537);
   const twelve=offer.plans.find(plan=>plan.count===12)!;
   assert.equal(twelve.payment,14500000);assert.equal(twelve.total,174000000);
   assert.equal(twelve.calendar,undefined);assert.equal(twelve.dates[0],future);assert.equal(twelve.dates.length,12);
  }
  await publishCatalogReference(db,id,complete.fingerprint);
  const item=await(await fetch('http://localhost:3000/api/catalogo/'+id)).json();assert(item.offer);
  assert.equal(item.offer.cashEnabled,category!=='B');assert.equal(item.offer.plans.length,category==='A'?0:category==='B'?1:2);
  assert(!JSON.stringify(item).includes('PRIVADO'));
  if(category==='C'){
   await writeProductTariff(db,'admin-demo',{...override,commandId:randomUUID(),mode:'GENERAL',expectedRevision:1});
   assert(!(await preview()).review?.offer);
  }
 }
 const legacy=await(await fetch('http://localhost:3000/api/catalogo/p4-D')).json();
 assert.deepEqual(legacy.planesPublicados,[]);assert(!('secret' in legacy));assert(!legacy.offer);
 const direct=await fetch('http://127.0.0.1:8080/v1/projects/demo-cuenta-hogar/databases/(default)/documents/catalogo_publico/p4-D');assert.equal(direct.status,403);
 for(const path of ['/terms','/privacy','/arrepentimiento'])assert.equal((await fetch('http://localhost:3000'+path)).status,200);
 const browser=await CatalogBrowser.open();
 try{
  for(const width of [1280,390]){
   await browser.command('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width===390});
   await browser.navigate('/servicio-de-compra');
   for(const code of loopCategories){
    const scope="document.querySelector('[data-public-reference=p4-"+code+"]')";
    await browser.until('!!'+scope,'ficha '+code);await browser.evaluate(scope+".scrollIntoView({block:'start'})");
    await browser.screenshot('p4-'+code+'-'+width+'.png');
    await browser.navigate('/servicio-de-compra/p4-'+code);
    await browser.until("document.querySelector('h1')?.textContent==='Producto de prueba "+code+"'","detalle "+code);
    await browser.evaluate("document.querySelector('main section').scrollIntoView({block:'start'})");
    await browser.screenshot('p4-ficha-'+code+'-'+width+'.png');
    await browser.navigate('/servicio-de-compra');
   }
  }
 }finally{await browser.close();}
 console.log('P4: cuatro categorías, vigencia, fiscalidad simulada, modalidades, revisión, API, reglas, enlaces y navegador PASS');
}
