import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parsePublicCatalogReference, isPublicReferenceId, publicCatalogSelection, selectPublishedPlan } from "../src/lib/publicCatalogContract";
import {preparePublicEightInstallmentDisclosure,preparePublicOfferRenewal} from "../src/lib/catalogPublicInstallmentDisclosure";
import {catalogOfferSchedule} from "../src/lib/catalogOfferSchedulingServer";
import {todayArgentina} from "../src/lib/catalogOfferProjection";
import {KANJI_TARIFF} from "../src/lib/productTariff";
import { publicFixture, publicSensitivePaths, forbiddenPublicKeys } from "./helpers/catalogC4Fixtures";
import { fetchPublicCatalog, fetchPublicCatalogReference } from "../src/lib/publicCatalogClient";
import { catalogPreview, publicSiteOrigin } from "../src/lib/publicSiteMetadata";

function testCatalogPreview() {
  const product = publicFixture("heladera 2", "Heladera");
  const photo = "https://images.example.com/catalogo%2Ffrente.jpg?alt=media&v=2";
  const preview = catalogPreview({ ...product, imagenUrls: [photo, "/lateral.jpg"] });
  assert.equal(preview.openGraph?.url, `${publicSiteOrigin}/servicio-de-compra/heladera%202`);
  assert.deepEqual(preview.openGraph?.images, [{ url: photo, alt: product.nombre }]);
  assert.deepEqual(preview.twitter?.images, preview.openGraph?.images);

  const local = catalogPreview({ ...product, imagenUrls: ["https://", "/fotos/frente 2.jpg"] });
  assert.deepEqual(local.openGraph?.images, [
    { url: `${publicSiteOrigin}/fotos/frente%202.jpg`, alt: product.nombre },
  ]);
  const catalog = catalogPreview();
  assert.equal(catalog.openGraph?.url, `${publicSiteOrigin}/servicio-de-compra`);
  for (const imagenUrls of [[], ["data:image/jpeg;base64,AA", "javascript:void(0)", "//example.com"]]) {
    assert.deepEqual(catalogPreview({ ...product, imagenUrls }).openGraph?.images, catalog.openGraph?.images);
  }
}

async function run() {
  testCatalogPreview();
  const dto = publicFixture();
  assert.deepEqual(parsePublicCatalogReference(dto.referenciaId,dto),dto);
  const contaminated = { ...dto, ...Object.fromEntries([...forbiddenPublicKeys].map(key => [key,"SECRET"])), planesPublicados: dto.planesPublicados.map(plan => ({...plan, factor: 3, stock: []})) };
  assert.deepEqual(parsePublicCatalogReference(dto.referenciaId,contaminated),dto);
  assert.deepEqual(publicSensitivePaths(parsePublicCatalogReference(dto.referenciaId,contaminated)),[]);
  for (const patch of [{referenciaId:"other"},{publicado:false},{schemaVersion:2},{nombre:" "},{descripcion:1},{imagenUrls:[]},{imagenUrls:Array(5).fill("/logo.png")},{imagenUrls:[null]},{planesPublicados:[]}, {planesPublicados:[{cuotas:3,cuotaEstimada:1},{cuotas:3,cuotaEstimada:2}]}]) assert.equal(parsePublicCatalogReference(dto.referenciaId,{...dto,...patch}),null);
  for (const cuotas of [0,19,24,1.5,NaN]) assert.equal(parsePublicCatalogReference(dto.referenciaId,{...dto,planesPublicados:[{cuotas,cuotaEstimada:1}]}),null);
  for (const cuotaEstimada of [0,-1,NaN,Infinity,"42"]) assert.equal(parsePublicCatalogReference(dto.referenciaId,{...dto,planesPublicados:[{cuotas:3,cuotaEstimada}]}),null);
  for (const id of ["", " ","a/b","a\\b","..","__reserved__","x".repeat(1501)]) assert.equal(isPublicReferenceId(id),false);
  assert.equal(selectPublishedPlan(dto,"3"),"3");assert.equal(selectPublishedPlan(dto,"24"),"12");
  const no12={...dto,planesPublicados:[dto.planesPublicados[0]]};assert.equal(selectPublishedPlan(no12,"12"),"");
  assert.equal(publicCatalogSelection(dto,"3").montoCuota,42190);
  assert.deepEqual(Object.keys(publicCatalogSelection(dto,"12")).sort(),["montoCuota","planElegido","productoId","productoNombre"]);
  assert.throws(()=>publicCatalogSelection(no12,"12"));
  const consumers=["src/components/HomeTechCatalog.tsx","src/components/PublicCatalog.tsx","src/app/solicitar/page.tsx","src/app/cliente/page.tsx","src/app/afiliado/page.tsx"];
  for(const file of consumers){const source=readFileSync(file,"utf8");assert.ok(!/(?:collection|doc)\(db, ["']productos["']/.test(source),file);assert.ok(!/from ["'][^"']*(?:catalogManager|financialEngine|catalogPublicationService|firebase-admin)/.test(source),file);}
  assert.ok(!readFileSync("src/lib/publicCatalogReader.ts","utf8").includes('"productos"'));
  const published = [{cuotas: 12, cuotaEstimada: 3690}];
  const today = todayArgentina();
  const patch = preparePublicEightInstallmentDisclosure({
    cost: 14509, factor: 2.12, tariff: KANJI_TARIFF, payment: 3890, publishedPlans: published,
    terms: {from: today, until: today, territory: "Cobertura de prueba", availability: "Sujeto a disponibilidad"},
  });
  const mixed = {...dto,...patch};
  const parsed = parsePublicCatalogReference(dto.referenciaId,mixed,true);
  assert.deepEqual(parsed?.planesPublicados,[{cuotas:8,cuotaEstimada:3890},...published]);
  assert.equal(parsed?.offer?.cash,2_750_900);
  assert.equal(parsed?.offer?.plans[0]?.cftea.toFixed(2),"55.38");
  assert.deepEqual(parsePublicCatalogReference(dto.referenciaId,parsed,true),parsed);
  assert.deepEqual(parsePublicCatalogReference(dto.referenciaId,{...mixed,estimatedPlanCounts:undefined},true)?.planesPublicados,[{cuotas:8,cuotaEstimada:3890}]);
  assert.deepEqual(parsePublicCatalogReference(dto.referenciaId,{...mixed,offer:{...patch.offer,from:"2000-01-01",until:"2000-01-01"}},true)?.planesPublicados,published);
  const offer = patch.offer;
  const current = {...offer,from:"2026-12-06",until:"2026-12-07"};
  const successor = {...offer,from:"2026-12-08",until:"2026-12-31",cash:2_800_000,
    plans:offer.plans.map(plan => ({...plan,payment:399_000,total:3_192_000}))};
  const scheduled = {...mixed,offer:current,...preparePublicOfferRenewal(current,successor)};
  for (const day of ["2026-12-07","2026-12-08"]) {
    for (const enabled of [[],[8],[12],[8,12]]) {
      const visible = parsePublicCatalogReference(dto.referenciaId,{...scheduled,enabledPlanCounts:enabled,
        planesPublicados:scheduled.planesPublicados.filter(p=>enabled.includes(p.cuotas))},true,day);
      assert.deepEqual(visible?.planesPublicados.map(p=>p.cuotas),enabled);
    }
  }
  const editorialBefore = catalogOfferSchedule(scheduled,"2026-12-07");
  const editorialAfter = catalogOfferSchedule(scheduled,"2026-12-08");
  assert.equal(editorialBefore?.start,"2026-12-08");
  assert.equal(editorialBefore?.next?.until,"2026-12-31");
  assert.equal(editorialAfter?.start,"2027-01-01");
  assert.notEqual(editorialBefore?.source,editorialAfter?.source);
  assert.equal(catalogOfferSchedule({...scheduled,publicado:false},"2026-12-07"),undefined);
  const before = parsePublicCatalogReference(dto.referenciaId,scheduled,true,"2026-12-07");
  const after = parsePublicCatalogReference(dto.referenciaId,scheduled,true,"2026-12-08");
  assert.equal(before?.offer?.plans[0]?.cftea.toFixed(2),"55.38");
  assert.equal(after?.offer?.cash,2_800_000);
  assert.equal(after?.offer?.plans[0]?.payment,399_000);
  assert.notEqual(after?.offer?.plans[0]?.cftea,before?.offer?.plans[0]?.cftea);
  assert.equal(Object.hasOwn(after!,"nextOffer"),false);
  assert.deepEqual(parsePublicCatalogReference(dto.referenciaId,scheduled,false,"2026-12-08")?.planesPublicados,
    [{cuotas:8,cuotaEstimada:3990},...published]);
  assert.deepEqual(parsePublicCatalogReference(dto.referenciaId,scheduled,true,"2027-01-01")?.planesPublicados,published);
  assert.throws(() => preparePublicOfferRenewal(current,{...successor,from:"2026-12-07"}),/día siguiente/);
  const consultation={...dto,planesPublicados:[]};
  const original=globalThis.fetch;
  try {
    globalThis.fetch=async (_input,init)=>{ assert.equal(init?.cache,"no-store");return Response.json({items:[contaminated]});};
    assert.deepEqual(await fetchPublicCatalog(),[consultation]);
    globalThis.fetch=async()=>Response.json({}, {status:404});assert.equal(await fetchPublicCatalogReference(dto.referenciaId),null);
    globalThis.fetch=async()=>Response.json({}, {status:500});await assert.rejects(()=>fetchPublicCatalog());
    globalThis.fetch=async()=>Response.json(contaminated);assert.deepEqual(await fetchPublicCatalogReference(dto.referenciaId),consultation);
    globalThis.fetch=async()=>{throw new TypeError("Failed to fetch");};await assert.rejects(()=>fetchPublicCatalog(),/No pudimos cargar/);
    const controller=new AbortController();controller.abort();
    globalThis.fetch=async(_input,init)=>{init?.signal?.throwIfAborted();return Response.json({items:[]});};
    await assert.rejects(()=>fetchPublicCatalog(controller.signal));
  } finally {globalThis.fetch=original;}
  console.log("C4_PURE_TESTS = PASS; PUBLIC_API_SENSITIVE_FIELD_LEAKS = 0; NON_ADMIN_CATALOG_MANAGER_IMPORTS = 0");
}
run().catch(error=>{console.error(error);process.exitCode=1;});
