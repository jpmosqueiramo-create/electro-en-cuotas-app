import assert from 'node:assert/strict';
import {catalogEligibility,minimumCoverage,recommendation} from '../src/lib/catalogPlanEligibility';
import {redondearCuotaCatalogo} from '../src/lib/catalogReference';
import {loopReferenceTariffs as tariffs} from '../src/lib/loopServiceTariffs';

const cost=30000, zero={managementCents:0,deliveryCents:0,assistanceCents:0};
const plan=(n:number,f:number,tariff=tariffs.C)=>catalogEligibility(cost,n,f,tariff);
const bad=plan(8,2),good=plan(12,8);
assert.equal(bad.status,'NEGATIVA');assert.equal(good.status,'POSITIVA');
assert.match(recommendation([bad,good]),/Ofrecer este producto en 12/);
assert.match(recommendation([plan(8,8),plan(12,2)]),/en 8 cuotas/);
assert.match(recommendation([bad,plan(12,2)]),/de contado/);
assert.equal(plan(8,1.6, {...zero,managementCents:1800000}).status,'CERO');
assert.equal(plan(8,2,zero).status,'POSITIVA');
assert.equal(plan(8,2).status,'NEGATIVA');
assert.equal(catalogEligibility(500000,8,2,tariffs.C).status,'POSITIVA');
assert.equal(catalogEligibility(0,8,2).status,'DATOS INSUFICIENTES');
assert.equal(plan(19,2).status,'ERROR DE CÁLCULO');
for(const tariff of Object.values(tariffs))assert.equal(plan(8,2,tariff).status,'NEGATIVA');
for(const n of [1,8,12,18]){
 for(const target of [999,1000,1001,1090,1091,2000,2001]){
  const subtotal=target*n*100;
  let first=1;
  while(redondearCuotaCatalogo(first/n)<target)first++;
  const m=minimumCoverage(cost,n,subtotal);
  assert.equal(Math.round(cost*m.factor),first);
  assert(m.payment>=target);
 }
}
console.log('Elegibilidad P5.3, recomendaciones y mínimos contra búsqueda exhaustiva: PASS');
