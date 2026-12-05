import type {PurchaseMandateReceipt} from '@/lib/purchaseMandate';

export function PurchaseMandateRecord({receipt}:{receipt?:PurchaseMandateReceipt}){
  if(!receipt)return <p>Sin constancia del mandato inicial en este envío.</p>;
  return <section className="space-y-1 rounded-xl border p-3">
    <h3 className="font-bold">Mandato inicial de compra · {receipt.number}</h3>
    <p>{receipt.fullName} · DNI {receipt.dni} · {new Date(receipt.acceptedAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})} (Argentina)</p>
    <p>{receipt.text}</p>
    <p>Presupuesto {receipt.budgetId} · Versión {receipt.budgetVersion} · Opción {receipt.optionId}</p>
    <p className="break-words">Navegador y sistema informados: {receipt.userAgent || 'Sin información'}</p>
  </section>;
}
