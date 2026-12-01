import assert from 'node:assert/strict';
import {createCatalogReferenceDraft} from '../src/lib/catalogReferenceEditor';
import {simulateCatalogPlan} from '../src/lib/catalogEconomicSimulation';
import {modalPrice} from '../src/lib/loopContractDisclosure';
import {loopReferenceTariffs} from '../src/lib/loopServiceTariffs';

const draft=createCatalogReferenceDraft(), tariff=loopReferenceTariffs.C;
Object.assign(draft,{costoProveedor:'399979',categoriaLogistica:'C'});
assert.equal(modalPrice(39997900,tariff,'cash').priceCents,53997900);
const run=(count:number,prices=tariff)=>simulateCatalogPlan(draft,count,prices,2,'2026-10-28',9);
assert.throws(()=>run(12));
draft.planesActivos[8]=draft.planesActivos[12]=true;
draft.factoresPlanes[12]=3;
const sample=run(12);
assert.equal(sample.breakdown.cashPriceCents,58997900);
assert.equal(sample.breakdown.totalCents,120108000);
assert.equal(sample.breakdown.financeGrossCents,61110100);
assert.equal(sample.breakdown.financeNetCents+sample.breakdown.financeVatCents,61110100);
assert.equal(sample.breakdown.amortization.at(-1)?.balanceCents,0);
assert.notEqual(run(8).terms.contractInstallmentAmount,sample.terms.contractInstallmentAmount);
for(const [rate,days] of [[sample.representative,sample.breakdown.amortization.map((_,i)=>30*(i+1))],[sample.contractual,sample.breakdown.amortization.map(row=>(Date.parse(row.dueDate)-Date.parse('2026-10-28'))/86400000)]] as const){
 const pv=days.reduce((sum,d)=>sum+sample.terms.contractInstallmentAmount/(1+rate)**(d/365),0);
 assert(Math.abs(pv-539979)<0.005);
}
const custom=run(12,{...tariff,assistanceCents:6000000});
assert.equal(custom.cash.priceCents,sample.cash.priceCents);
assert.equal(custom.contractual,sample.contractual);
assert.equal(custom.breakdown.financeGrossCents,sample.breakdown.financeGrossCents-1000000);
assert.throws(()=>run(12,{...tariff,deliveryCents:999999999}));
assert.deepEqual(run(12),sample);
console.log('Simulación privada, equivalencia de flujos, personalización y restauración: PASS');
