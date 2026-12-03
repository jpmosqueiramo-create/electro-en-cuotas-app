import { calcularPlanReferenciaCatalogo, redondearCuotaCatalogo } from './catalogReference';
import { contractAmountCents } from './contractCommercialPreparation';
import { modalPrice } from './loopContractDisclosure';
import type { LoopTariff } from './loopServiceTariffs';

export function minimumCoverage(cost: number, count: number, subtotal: number) {
  const covers = (nominal: number) => nominal > 0 &&
    redondearCuotaCatalogo(nominal / count) * count * 100 >= subtotal;
  let low = 1;
  let high = Math.ceil(subtotal / 100);
  // At exact thousands the commercial payment can dip for one nominal peso.
  while (low < high) {
    const mid = low + Math.floor((high - low) / 2);
    if (covers(mid) || covers(mid - 1)) high = mid;
    else low = mid + 1;
  }
  let factor = (low - 0.5) / cost;
  if (Math.round(cost * factor) < low) factor += factor * Number.EPSILON;
  const payment = calcularPlanReferenciaCatalogo({costoProveedor:cost, cuotas:count, factor}).cuotaExhibidaCatalogo;
  if (payment * count * 100 < subtotal) throw Error('Cobertura mínima sin verificar');
  return { factor, payment };
}

export function catalogEligibility(cost:number, count:number, factor:number, tariff?:LoopTariff, other=0) {
  if (!cost || !factor || !tariff) return {count,status:'DATOS INSUFICIENTES'} as const;
  try {
    const capital = contractAmountCents(cost);
    const pack = modalPrice(capital,tariff,'installments',other);
    const payment = calcularPlanReferenciaCatalogo({costoProveedor:cost,cuotas:count,factor}).cuotaExhibidaCatalogo;
    const total = contractAmountCents(payment * count);
    const residual = total - pack.priceCents;
    const minimum = residual < 0 ? minimumCoverage(cost,count,pack.priceCents) : undefined;
    return {count,status:residual<0?'NEGATIVA':residual===0?'CERO':'POSITIVA',
      capital,services:pack.serviceGrossCents,subtotal:pack.priceCents,total,residual,payment,factor,minimum} as const;
  } catch { return {count,status:'ERROR DE CÁLCULO'} as const; }
}

export function recommendation(rows:ReturnType<typeof catalogEligibility>[]) {
  const negative=rows.filter(r=>r.status==='NEGATIVA').map(r=>r.count);
  const eligible=rows.filter(r=>r.status==='POSITIVA'||r.status==='CERO').map(r=>r.count);
  if (!negative.length) return '';
  if (eligible.length) return 'Ofrecer este producto en '+eligible.join(' o ')+' cuotas y revisar o deshabilitar el plan de '+negative.join(' y ')+' cuotas.';
  if (negative.length<rows.length) return 'Completar los datos de los demás planes y revisar los planes incompatibles.';
  return 'Evaluar ofrecer de contado, revisar los factores comerciales, evaluar tarifas particulares justificadas o deshabilitar temporalmente los planes afectados.';
}
