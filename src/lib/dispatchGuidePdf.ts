import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { drawCuentaHogarLogo } from './pdfBranding';
import type { DispatchGuide } from './dispatchGuides';
const date = (s: string) => s.split('-').reverse().join('/');
/** Pure renderer for this module only. Never imports or changes sales-remito renderers. */
export function dispatchGuidePdf(guide: DispatchGuide, copies: 1 | 2 = 1): Uint8Array {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setCreationDate(new Date(guide.createdAt));
  doc.setFileId(guide.id.replace(/-/g, '').toUpperCase());
  doc.setProperties({ title: `Guía de traslado ${guide.number}`, author: guide.issuer.legalName, subject: 'Redespacho de mercadería de terceros' });
  let copy = 'ORIGINAL';
  function header() {
    doc.setTextColor(25, 62, 58); doc.setDrawColor(25, 62, 58); doc.setLineWidth(0.4);
    drawCuentaHogarLogo(doc, 15, 10, 19);
    doc.rect(98, 9, 14, 14); doc.setFont('helvetica', 'bold'); doc.setFontSize(25); doc.text('X', 105, 19.5, { align: 'center' });
    doc.setFontSize(9); doc.text(copy, 195, 15, { align: 'right' });
    doc.setFontSize(8); doc.text('DOCUMENTO NO VÁLIDO COMO FACTURA', 105, 29, { align: 'center' });
    doc.setFontSize(12); doc.text('GUÍA DE TRASLADO / REMITO DE REDESPACHO', 105, 37, { align: 'center' });
    doc.setFontSize(10); doc.text(guide.number, 15, 46); doc.text(`Salida: ${date(guide.issueDate)}`, 195, 46, { align: 'right' });
    doc.line(15, 49, 195, 49); doc.setTextColor(25, 25, 25);
    if (guide.status === 'anulado') { doc.setTextColor(160, 0, 0); doc.setFontSize(12); doc.text('ANULADO', 195, 24, { align: 'right' }); doc.setTextColor(25, 25, 25); }
  }
  function table(body: string[][], startY: number, head?: string[][], widths?: Record<number, { cellWidth: number }>) {
    autoTable(doc, { startY, head, body, margin: { top: 55, bottom: 23, left: 15, right: 15 }, styles: { font: 'helvetica', fontSize: 9, cellPadding: 2, overflow: 'linebreak', textColor: [25, 25, 25] }, headStyles: { fillColor: [25, 62, 58], textColor: [255, 255, 255] }, columnStyles: widths, theme: 'grid', rowPageBreak: 'avoid', willDrawPage: header });
    return (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  }
  for (let n = 0; n < copies; n++) {
    if (n) doc.addPage(); copy = n ? 'DUPLICADO' : 'ORIGINAL';
    header();
    let y = table([
      ['ORIGEN / RESPONSABLE DEL TRASLADO', `${guide.issuer.legalName}\n${guide.issuer.tradeName} · CUIT ${guide.issuer.taxId}\nDepósito de origen: ${guide.issuer.originAddress}`],
      ['DESTINATARIO', `${guide.clientName}\nDNI / CUIT: ${guide.clientTaxId}\n${guide.destinationAddress}\n${guide.destinationCity}${guide.clientPhone ? '\nTel.: ' + guide.clientPhone : ''}`],
      ['TRANSPORTE', `Patente: ${guide.vehiclePlate}\nChofer: ${guide.driverName}\nDNI: ${guide.driverDni}`],
    ], 55, undefined, { 0: { cellWidth: 48 }, 1: { cellWidth: 132 } });
    y = table([[`Traslado de mercadería de terceros amparada por Remito R N° ${guide.originalRemitoNumber} de fecha ${date(guide.originalRemitoDate)}, emitido por ${guide.supplierName}, consolidada en depósito para redespacho.`]], y + 4, [['REFERENCIA AL REMITO ORIGINAL DEL PROVEEDOR']]);
    y = table(guide.items.map(i => [String(i.quantity), i.description, i.serialOrNotes]), y + 4, [['Cantidad', 'Descripción', 'Serie / Observaciones']], { 0: { cellWidth: 20 }, 1: { cellWidth: 95 }, 2: { cellWidth: 65 } });
    if (guide.notes) y = table([[guide.notes]], y + 4, [['OBSERVACIONES ADICIONALES']]);
    if (y + 52 > 270) { doc.addPage(); header(); y = 55; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('CONFORMIDAD DE ENTREGA', 15, y + 10);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.text('Firma del receptor: __________________________', 15, y + 26);
    doc.text('Aclaración: __________________________', 112, y + 26);
    doc.text('DNI: __________________________', 15, y + 44);
    doc.text('Fecha y hora: ________________________', 112, y + 44);
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(25, 62, 58);
    doc.text('Circular obligatoriamente adjuntando el Remito R original del proveedor.', 105, 281, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.text(`${guide.number} · Página ${page} de ${pages}`, 105, 288, { align: 'center' });
  }
  return new Uint8Array(doc.output('arraybuffer'));
}
