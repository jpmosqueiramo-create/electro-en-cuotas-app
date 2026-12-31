import {jsPDF} from 'jspdf';
import {drawCuentaHogarLogo} from './pdfBranding';
export interface TransportReceipt {budgetId:string;version:number;clientName:string;clientDni:string;product:string;quantity:number;destination:string;at:string;text:string;digest:string;contractAcceptedAt:string}
/** Read-only rendering of the currently verified authorization; no contract or logistics mutations. */
export function transportAuthorizationPdf(value:TransportReceipt):Uint8Array{
 const doc=new jsPDF({format:'a4',unit:'mm'});drawCuentaHogarLogo(doc,18,15,22);
 doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text('CUENTA HOGAR',47,23);doc.setFontSize(11);doc.text('CONSTANCIA DE AUTORIZACIÓN DE TRASLADO',47,32);
 let y=50;
 const line=(label:string,text:string)=>{doc.setFont('helvetica','bold');doc.setFontSize(10);if(y>260){doc.addPage();y=20;}doc.text(label,18,y);y+=6;doc.setFont('helvetica','normal');for(const part of doc.splitTextToSize(text,174) as string[]){if(y>270){doc.addPage();y=20;}doc.text(part,18,y);y+=5;}y+=5;};
 line('Destinatario',value.clientName+' · DNI '+value.clientDni);
 line('Producto',value.quantity+' × '+value.product);line('Destino autorizado',value.destination);
 line('Respuesta del cliente',value.text);
 line('Fecha y hora de autorización',new Date(value.at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})+' (hora argentina)');
 line('Registro', 'Aceptación mediante enlace privado. Esta constancia reproduce la respuesta registrada; no es una firma manuscrita ni reemplaza los remitos o la documentación requerida para el traslado.');
 line('Referencia de la operación',value.budgetId+' · Versión '+value.version);
 line('Conformidad contractual vinculada',new Date(value.contractAcceptedAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})+' (hora argentina)');
 line('Identidad de la autorización',value.digest);
 return new Uint8Array(doc.output('arraybuffer'));
}
