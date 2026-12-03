import assert from 'node:assert/strict';
import type {Firestore,Transaction} from 'firebase-admin/firestore';
import {previewCatalogReferencePublication,publishCatalogReference} from '../src/lib/catalogPublicationService';
import {todayArgentina,readOffer} from '../src/lib/catalogOfferProjection';
import {advertisingCalendar} from '../src/lib/catalogEconomicSimulation';
import {loopReferenceTariffs} from '../src/lib/loopServiceTariffs';
import {loopTariffsPath} from '../src/lib/loopServiceTariffsServer';
import {parsePublicCatalogReference} from '../src/lib/publicCatalogContract';

// A local transaction fixture exercises the production guard with no SDK or network.
async function main(){
 const id='producto-sintetico', productPath='productos/'+id,publicPath='catalogo_publico/'+id;
 const batchPath='catalogo_tarifas_particulares/_publicacion/publicationReview/lote';
 const batchItemPath='catalogo_tarifas_particulares/'+id+'/publicationReview/current';
 type Data=Record<string,unknown>;
 const docs=new Map<string,Data>();
 const writes:string[]=[];
 const tx={
  get:async(path:string)=>({exists:docs.has(path),data:()=>docs.get(path),get:(k:string)=>docs.get(path)?.[k]}),
  set:(path:string,data:Data)=>{writes.push(path);docs.set(path,data);}
 };
 const db={projectId:'negocio-facil-page',doc:(path:string)=>path,runTransaction:(fn:(tx:Transaction)=>unknown)=>fn(tx as unknown as Transaction)} as unknown as Firestore;
 const review=()=>previewCatalogReferencePublication(db,id);
 const raw={nombre:'Producto',descripcion:'Compra',skuInterno:'PRUEBA',proveedor:'Proveedor',imagenUrl:'/ejemplo.jpg',
   categoriaLogistica:'A',costoProveedor:59299,planesActivos:{8:true,12:true},factoresPlanes:{8:2.12,12:3}};
 docs.set(productPath,raw);
 docs.set(loopTariffsPath,{schemaVersion:'LOOP_SERVICE_TARIFFS_V1',revision:2,tariffs:{...loopReferenceTariffs,A:{managementCents:4800000,deliveryCents:3000000,assistanceCents:1800000}}});
 const prev=await review();
 assert.equal(prev.review,undefined);
 process.env.CATALOG_OFFER_PUBLICATION='APPROVED_V1';
 const candidate=await review();assert(candidate.review&&!candidate.review.offer);
 const source=candidate.review.source,today=todayArgentina(),until=new Date(Date.parse(today)+7*86400000).toISOString().slice(0,10);
 const conditions={from:today,until,territory:'Cobertura de prueba',availability:'Una unidad',legalReference:'Dictamen de prueba',cashAvailable:true,cashReference:'Modalidad de prueba',
   cashEnabled:true,financialPolicy:'ACT365_ENTREGA_30D_V1',financialReference:'Método de prueba',financedTaxException:true,financedTaxReference:'Criterio de prueba'};
 const batch={scope:'APPROVED_CATALOG_OFFER',approvedBy:'Sintético',conditions,items:{[id]:{source,approvedPlans:[8,12]}}};
 docs.set(batchPath,{...batch,scope:'CANDIDATE_CATALOG_OFFER'});
 assert.equal((await review()).review?.offer,undefined);
 docs.set(batchPath,batch);
 const approved=await review(),offer=approved.review?.offer;
 assert(offer&&approved.fingerprint);
 assert.equal(offer.cash,13729900);assert.equal(offer.cashEnabled,false);assert.equal(offer.net,undefined);
 assert.deepEqual(offer.plans.map(p=>p.count),[12]);assert.equal(offer.plans[0].payment,1489000);
 assert.equal(offer.plans[0].total,17868000);assert.equal(offer.plans[0].calendar,'ENTREGA_30D');
 const annualRate=offer.plans[0].cftea/100;
 const pv=offer.plans[0].days.reduce((sum,_,i)=>sum+1489000/((1+annualRate)**(i*30/365)),0);
 assert(Math.abs(pv-offer.cash)<0.01);
 assert.deepEqual(advertisingCalendar(offer.cash,Array<number>(12).fill(1489000)).annualRate,annualRate);
 const invalidDays=[...offer.plans[0].days];invalidDays[1]=0;
 assert.equal(readOffer({...offer,plans:[{...offer.plans[0],days:invalidDays}]}),undefined);
 docs.set(batchPath,{...batch,conditions:{...conditions,financialPolicy:'PRIMER_PAGO_DIA_30'}});
 assert.equal((await review()).review?.offer,undefined);
 docs.set(batchPath,{...batch,conditions:{...conditions,financedTaxReference:''}});
 assert.equal((await review()).review?.offer,undefined);
 docs.set(batchPath,batch);
 docs.set(batchItemPath,{...conditions,scope:'EMULATOR_OFFER_REVIEW',source});
 assert.equal((await review()).review?.offer,undefined);
 docs.delete(batchItemPath);
 assert.equal((await publishCatalogReference(db,id,approved.fingerprint)).status,'PUBLISHED');
 assert.equal((await publishCatalogReference(db,id,approved.fingerprint)).status,'ALREADY_CURRENT');
 docs.set(productPath,{...raw,planesActivos:{8:false,12:false}});
 assert.equal((await review()).review?.offer,undefined);
 await assert.rejects(publishCatalogReference(db,id,approved.fingerprint));
 const obsolete=await review();assert(obsolete.review);
 docs.set(batchPath,{...batch,items:{[id]:{source:obsolete.review.source,approvedPlans:[],consultationOnly:true}}});
 const consultation=await review();assert(consultation.review?.consultation&&consultation.fingerprint);
 await publishCatalogReference(db,id,consultation.fingerprint);
 assert.deepEqual(parsePublicCatalogReference(id,docs.get(publicPath),true)?.planesPublicados,[]);
 assert.deepEqual(writes,[publicPath,publicPath]);
 console.log('PASS: release apagado, lote y revisión individual, fiscalidad separada, CFTEA y calendario, plan incompatible, publicación idempotente y transición editorial a consulta.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
