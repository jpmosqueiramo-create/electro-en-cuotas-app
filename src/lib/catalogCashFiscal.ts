import {includedVatAmounts} from './includedVat';
import type {modalPrice} from './loopContractDisclosure';

type Fields = Record<string, unknown>;
type Coverage = {supplier: unknown; productId: string; from: unknown; until: unknown};
const present = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
const cents = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;
function isoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

/** All inputs are private evidence. Only the resulting net cash price may be published. */
export function fiscalCashNet(cash: ReturnType<typeof modalPrice>, capital: number,
  review: Fields | undefined, profile: Fields | undefined, coverage: Coverage): number | undefined {
  if (!review || capital !== cash.priceCents - cash.serviceGrossCents) return;
  const serviceNet = cash.services.reduce((total, row) => total + row.netCents, 0);
  if (review.fiscalProfileRevision !== undefined) {
    // A profile covers only an explicitly certified homogeneous group. An expired
    // or incomplete profile must never fall back to a different fiscal method.
    if (!profile || !present(review.fiscalProfileRevision) || profile.revision !== review.fiscalProfileRevision ||
      profile.method !== 'SUPPLIER_INCLUDED_VAT_ONLY_V1' || !present(profile.approvedBy) ||
      !present(profile.fiscalReference) || !present(profile.supplierInvoiceReference) ||
      profile.noOtherNationalIndirectTaxes !== true || !present(coverage.supplier) || coverage.supplier !== profile.supplier ||
      !Array.isArray(profile.productIds) || !profile.productIds.includes(coverage.productId) ||
      !isoDate(coverage.from) || !isoDate(coverage.until) || !isoDate(profile.from) || !isoDate(profile.until) ||
      coverage.from > coverage.until || profile.from > coverage.from || profile.until < coverage.until ||
      !cents(profile.supplierVatBps, 10000)) return;
    return includedVatAmounts(capital, profile.supplierVatBps).baseCents + serviceNet;
  }
  if (!present(review.fiscalReference) || !present(review.supplierInvoice) ||
    !cents(review.supplierIndirectTaxCents, capital) || !cents(review.otherServiceTaxesCents, serviceNet)) return;
  return capital - review.supplierIndirectTaxCents + serviceNet - review.otherServiceTaxesCents;
}
