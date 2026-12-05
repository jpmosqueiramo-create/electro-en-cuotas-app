import type {ClientDataSubmissionV2} from './contractV2';
export type PurchaseMandateSubmission = ClientDataSubmissionV2 & {purchaseMandate?:PurchaseMandateReceipt};
export const purchaseMandateVersion = 'MANDATO_COMPRA_INICIAL_V1';
export function purchaseMandateText(product: string) {
  return `Autorizo a Loop Gestión Integral S.R.L. a comprar en mi nombre y por mi cuenta el producto «${product}» indicado en esta solicitud, conforme a la cotización seleccionada y sujeto a la aprobación de mi solicitud.`;
}
export interface PurchaseMandateReceipt {
  number: string; version: string; text: string; acceptedAt: string;
  budgetId: string; budgetVersion: number; sourceCollection: string; solicitudId: string;
  optionId: string; product: string; fullName: string; dni: string; userAgent: string;
}
