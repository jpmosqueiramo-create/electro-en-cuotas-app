/** Additive follow-up data; never used as evidence of payment or a formal promise. */
export interface HistoricalAffiliateComment {
  id: string; text: string; authorName: string; actorUid: string | null; authorKind?: HistoricalCommentKind; vendorId: string;
  shareId: string | null; createdAt: string;
}
export interface HistoricalAffiliateFollowUp { count: number; latest: HistoricalAffiliateComment }
export type HistoricalShareMode = 'ACCOUNT' | 'LINK';
export type HistoricalCommentKind = HistoricalShareMode | 'ADMIN';
export interface HistoricalShareInfo {
  accessMode?: HistoricalShareMode;
  id: string; vendorId: string; vendorName: string; saleIds: string[];
  createdAt: string; expiresAt: string; revokedAt: string | null;
}
export interface HistoricalSharedSale {
  id: string; clientName: string; product: string; saleDate: string;
  currency: 'ARS' | 'USD'; balanceCents: number; lastPaymentDate: string | null;
  paidInstallmentCount: number; installmentCount: number;
  status: 'Pagada' | 'Con cuotas vencidas' | 'Al día';
}
export interface HistoricalSharedComment { authorKind?: HistoricalCommentKind; id: string; text: string; authorName: string; createdAt: string }
export const HISTORICAL_SHARE_LIMIT = 500;

export function historicalCommentAuthor(note: Pick<HistoricalSharedComment, 'authorName' | 'authorKind'>) {
  if(note.authorKind === 'ADMIN')return 'Administración';
  return note.authorKind === 'LINK' ? `Desde el enlace de ${note.authorName} — identidad no verificada` : note.authorName;
}

/** Explicit read-only projection: no payment commands or internal administrative data. */
export interface HistoricalSharedInstallment {
 number:number; dueDate:string|null; amountCents:number; paidCents:number;
 balanceCents:number; status:'PAGADA'|'PARCIAL'|'PENDIENTE'; overdue:boolean;
 lastPaymentDate:string|null;
}

export interface HistoricalSharedPayment {
 id:string; installmentNumber:number; amountCents:number; paidOn:string;
 reversed:boolean; historical:boolean;
}
