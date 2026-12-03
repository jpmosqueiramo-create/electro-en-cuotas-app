import {archiveContent} from './content';
import {archiveModalityRows} from './modalities';
import {proposalMoney,proposalDate,type ClientProposal} from '../clientProposal';
import source from '../productionV2/proposedPackages/loop-consolidated-20261030.json';
/** A proposal for prior acceptance. Does not issue a contract number, note, invoice or receipt. */
export function archiveProposal(p:ClientProposal,reference:string){
 const money=(n:number)=>proposalMoney(n/100),rate=(n:number|null)=>n===null?'No corresponde':(n*100).toLocaleString('es-AR',{maximumFractionDigits:6})+' %';
 const {blocks,line,table}=archiveContent();
 line('Propuesta de gestión de compra',true);line('LOOP GESTIÓN INTEGRAL S.R.L. - Cuenta Hogar');line('Referencia: '+reference);line('Cliente: '+p.name);line('Domicilio de entrega: '+p.address);
 line(`${p.product} | Cantidad: ${p.quantity} | Condición: ${p.condition}`);line(`Proveedor: ${p.provider} | CUIT: ${p.supplierTaxId}`);
 table(['Concepto','Neto','IVA incluido (21%)','Total'],[['Precio de adquisición','Según factura proveedor','Según factura proveedor',money(p.capitalCents)],...p.services.filter(x=>x.grossCents>0).map(x=>[x.label,money(x.netCents),money(x.vatCents),money(x.grossCents)]),...(p.modalities?[]:[['Precio completo sin financiación','—','—',money(p.cashPriceCents)]]),['Financiación',money(p.financeNetCents),money(p.financeVatCents),money(p.financeGrossCents)],['TOTAL CONTRACTUAL','—','—',proposalMoney(p.total)]]);
 line(`Plan: ${p.installments} cuotas de ${proposalMoney(p.installmentAmount)}. Primera cuota en la entrega: ${proposalDate(p.firstDueDate)}. Anticipo adicional fuera de cuotas: $ 0.`,true);
 line(`TEA implícita, IVA financiero incluido: ${rate(p.effectiveAnnualRate)}. TNA mensual equivalente de referencia, IVA incluido: ${rate(p.nominalMonthlyAnnualRate)}. Convención: 12 × tasa efectiva mensual equivalente; año de 365 días.`);
 if(p.modalities)table(['Modalidades y CFTEA','Importe o tasa'],archiveModalityRows(p.modalities,money));
 else line(`CFT efectivo anual informado: ${p.cftAnnualPercent.toLocaleString('es-AR')} %. Criterio: ${p.cftBasis}.`);
 table(['Cuota','Fecha','Importe','Capital','Interés neto','IVA interés','Saldo'],p.amortization.map(x=>[String(x.installmentNumber),proposalDate(x.dueDate),money(x.paymentCents),money(x.principalCents),money(x.interestNetCents),money(x.interestVatCents),money(x.balanceCents)]));
 line(`Pagaré por ${proposalMoney(p.total)}, con vencimiento único el ${proposalDate(p.noteDueDate)}. Lugar de pago: ${p.notePaymentPlace}. Lugar de emisión: ${p.issuePlace}.`);
 line('Condiciones de la gestión por mandato',true);
 for(const c of source.clauses){line(`${c.number}. ${c.title}`,true);line(c.body);}
 line('La aceptación no limita tus derechos legales como consumidor. La firma física de la documentación se realizará al momento de la entrega.');
 return blocks;
}
