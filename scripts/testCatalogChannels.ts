import { KANJI_TARIFF_PRODUCT_ID } from "../src/lib/productTariff";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StoreOffer } from "../src/components/StoreOffer";
import { affiliateReference, storefront } from "../src/lib/catalogChannels";
import { BULK_TEMPLATE, exportBulk, parseBulk, prepareBulkRow } from "../src/lib/catalogBulk";
import { prepareStorePublication } from "../src/lib/storePublication";
import { ars, getnetRequest, priceForm, parsePriceForm, readStorePrices } from "../src/lib/storePrices";

const id="demo-lavarropas";
const row=parseBulk(BULK_TEMPLATE)[0];
Object.assign(row.cells,{un_pago:"600000",transferencia:"580000",sin_impuestos:"495867,77",
  transferencia_sin_impuestos:"479338.84",cuota_visa:"210000,33",cftea_visa:"28,30"});
const {patch}=prepareBulkRow(row);
const p=patch.storePrices!;
assert.deepEqual(p,{single:60000000,transfer:58000000,net:49586777,transferNet:47933884,visaPayment:21000033,visaCfteaBps:2830});
assert.deepEqual(prepareBulkRow(parseBulk(exportBulk([{id,...patch}]))[0],patch).patch.storePrices,p);
assert.deepEqual(parsePriceForm(priceForm(p)),p);
assert.equal(parsePriceForm(priceForm()),null);
for(const change of [{visaCfteaBps:0},{net:p.single+1},{visaPayment:0},{single:NaN},{transferNet:undefined}])
  assert.equal(readStorePrices({...p,...change}),null);
assert.throws(()=>parsePriceForm({...priceForm(p),visaPayment:"=100"}));
assert.throws(()=>parsePriceForm({...priceForm(p),visaCfteaBps:""}));
const product={...patch,imagenUrls:["/foto.jpg"],nombre:"Lavarropas A & B",proveedor:"SECRETO",
  planesActivos:{1:true,6:false,7:true,8:true,12:true},factoresPlanes:{1:1,6:1.5,8:2.4,12:5}};
const prepared=prepareStorePublication(id,product);
assert.ok(prepared.dto && prepared.fingerprint);
const kanji=prepareStorePublication(KANJI_TARIFF_PRODUCT_ID,{...product,offer:{private:"SECRETO"}});
assert.ok(kanji.dto && kanji.fingerprint && kanji.validation.valid);
assert.equal(kanji.dto.referenciaId,KANJI_TARIFF_PRODUCT_ID);
assert.deepEqual(kanji.dto.storePrices,p);
assert.deepEqual(kanji.dto.planesPublicados,[]);
assert.doesNotMatch(JSON.stringify(kanji.dto),/SECRETO|proveedor|costo|factores|offer/i);
assert.equal(prepareStorePublication(KANJI_TARIFF_PRODUCT_ID,{...product,storePrices:null}).dto,null);
assert.equal(prepareStorePublication(id,{...product,storePrices:null}).dto,null);
assert.notEqual(prepareStorePublication(id,{...product,storePrices:{...p,visaPayment:22000000}}).fingerprint,prepared.fingerprint);
const contaminated={...prepared.dto,storePrices:{...p,secret:"SECRETO"},proveedor:"SECRETO",
  offer:{secret:"SECRETO"},nextOffer:{},planesPublicados:[{cuotas:12,cuotaEstimada:999999}]};
assert.deepEqual(storefront(id,contaminated),prepared.dto);
assert.equal(storefront(id,{...contaminated,publicado:false}),null);
const legacy=storefront(id,{...contaminated,storePrices:undefined});
assert.deepEqual(legacy?.planesPublicados,[]);
assert.equal(legacy?.storePrices,undefined);
const seller=affiliateReference(id,contaminated,product);
assert.deepEqual(seller?.planesPublicados,[{cuotas:8,cuotaEstimada:120000},{cuotas:12,cuotaEstimada:100000}]);
assert.doesNotMatch(JSON.stringify(seller),/SECRETO|storePrices|visa|factor|costo|offer|999999/i);
assert.equal(affiliateReference(id,contaminated,{...product,planesActivos:{1:true,12:false}}),null);
const markup=renderToStaticMarkup(createElement(StoreOffer,{id,name:product.nombre,prices:p}));
assert.match(markup,/PRECIO SIN IMPUESTOS NACIONALES/);
assert.match(markup,/3 cuotas de/);
assert.match(markup,/630.000,99/);
const url=new URL(getnetRequest(id,product.nombre,p));
assert.equal(url.hostname,"wa.me");
for(const detail of ["Getnet",product.nombre,"Visa en 3 cuotas",ars(p.visaPayment),ars(3*p.visaPayment),id])
  assert.ok(url.searchParams.get("text")?.includes(detail));
assert.match(renderToStaticMarkup(createElement(StoreOffer,{id,name:product.nombre})),/Consultar precio/);
console.log("PASS catálogo público, cuotas privadas, importación y solicitud de link de Getnet");
