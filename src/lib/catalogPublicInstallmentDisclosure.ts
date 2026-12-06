import { contractAmountCents } from './contractCommercialPreparation';
import { advertisingCalendar } from './catalogEconomicSimulation';
import { readOffer, type OfferDetails, type OfferPlan } from './catalogOfferProjection';
import { catalogEligibility } from './catalogPlanEligibility';
import { modalPrice } from './loopContractDisclosure';
import type { LoopTariff } from './loopServiceTariffs';

type OfferTerms = Pick<OfferDetails, 'from' | 'until' | 'territory' | 'availability'>;
type PublishedPlan = { cuotas: number; cuotaEstimada: number };

export function preparePublicEightInstallmentDisclosure(input: {
  cost: number;
  factor: number;
  tariff: LoopTariff;
  payment: number;
  publishedPlans: readonly PublishedPlan[];
  existingOffer?: OfferDetails;
  terms: OfferTerms;
}) {
  const { cost, factor, tariff, payment, publishedPlans, existingOffer, terms } = input;
  const plan = catalogEligibility(cost, 8, factor, tariff);
  if ((plan.status !== 'POSITIVA' && plan.status !== 'CERO') || plan.payment !== payment) {
    throw Error('La cuota de 8 no coincide con el cálculo vigente.');
  }

  const cash = modalPrice(contractAmountCents(cost), tariff, 'cash', 0).priceCents;
  if (existingOffer && existingOffer.cash !== cash) throw Error('El contado ya publicado cambió.');
  const paymentCents = contractAmountCents(payment);
  const { annualRate, days } = advertisingCalendar(cash, Array<number>(8).fill(paymentCents));
  const eight: OfferPlan = { count: 8, payment: paymentCents, total: plan.total,
    cftea: annualRate * 100, calendar: 'ENTREGA_30D', days };
  const plans = [...(existingOffer?.plans ?? []).filter(row => row.count !== 8), eight]
    .sort((a, b) => a.count - b.count);
  const offer = readOffer({ ...terms, cash, cashEnabled: false, ...existingOffer, plans });
  if (offer?.plans.length !== plans.length) throw Error('La oferta pública quedó incompleta o fuera de vigencia.');

  const estimated = publishedPlans.filter(row => !plans.some(published => published.count === row.cuotas));
  return {
    offer,
    planesPublicados: [...plans.map(row => ({ cuotas: row.count, cuotaEstimada: row.payment / 100 })), ...estimated]
      .sort((a, b) => a.cuotas - b.cuotas),
    ...(estimated.length ? { estimatedPlanCounts: estimated.map(row => row.cuotas) } : {}),
  };
}
