/** Additive follow-up data; never used as evidence of payment or a formal promise. */
export interface HistoricalAffiliateComment {
  id: string; text: string; authorName: string; actorUid: string; vendorId: string;
  shareId: string; createdAt: string;
}
export interface HistoricalAffiliateFollowUp { count: number; latest: HistoricalAffiliateComment }
export interface HistoricalShareInfo {
  id: string; vendorId: string; vendorName: string; saleIds: string[];
  createdAt: string; expiresAt: string; revokedAt: string | null;
}
export interface HistoricalSharedSale {
  id: string; clientName: string; product: string; saleDate: string;
  currency: 'ARS' | 'USD'; balanceCents: number; lastPaymentDate: string | null;
  status: 'Pagada' | 'Con cuotas vencidas' | 'Al día';
}
export interface HistoricalSharedComment { id: string; text: string; authorName: string; createdAt: string }
export const HISTORICAL_SHARE_LIMIT = 500;
