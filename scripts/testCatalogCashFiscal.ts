import assert from 'node:assert/strict';
import {fiscalCashNet} from '../src/lib/catalogCashFiscal';
import {modalPrice} from '../src/lib/loopContractDisclosure';
const capital = 11050;
const cash = modalPrice(capital, {managementCents:1210,deliveryCents:2420,assistanceCents:5000}, 'cash');
const coverage = {supplier:'Proveedor sintético',productId:'demo',from:'2026-12-01',until:'2026-12-31'};
const review = {fiscalProfileRevision:'r1'};
const profile = {...coverage,revision:'r1',method:'SUPPLIER_INCLUDED_VAT_ONLY_V1',approvedBy:'Contador de prueba',
  fiscalReference:'Dictamen sintético',supplierInvoiceReference:'Comprobante sintético',productIds:['demo'],
  noOtherNationalIndirectTaxes:true,supplierVatBps:1050};
assert.equal(fiscalCashNet(cash,capital,review,profile,coverage),13000);
for (const change of [{from:'2027-01-01'},{until:'2026-12-30'},{revision:'r2'},{supplier:'Otro'},
  {productIds:[]},{supplierVatBps:-1},{noOtherNationalIndirectTaxes:false},{supplierInvoiceReference:''}]) {
  assert.equal(fiscalCashNet(cash,capital,review,{...profile,...change},coverage),undefined);
}
const invoice = {fiscalReference:'Dictamen',supplierInvoice:'Factura',supplierIndirectTaxCents:100,otherServiceTaxesCents:40};
assert.equal(fiscalCashNet(cash,capital,invoice,undefined,coverage),13910);
assert.equal(fiscalCashNet(cash,capital,{...invoice,...review},undefined,coverage),undefined);
assert.equal(fiscalCashNet(cash,capital,{...invoice,supplierInvoice:''},undefined,coverage),undefined);
console.log('Perfil fiscal central e individual: importes, cobertura, vigencia y evidencia verificados.');
