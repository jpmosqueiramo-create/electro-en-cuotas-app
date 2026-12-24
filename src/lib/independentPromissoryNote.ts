import {jsPDF} from 'jspdf';
import {numeroALetras} from './pdfGenerator';
import {contractLegalEntity} from './contractDocuments/legalEntity';

export type IndependentNoteInput = {
 name:string; dni:string; address:string; amount:string;
 issueDate:string; issuePlace:string; dueDate:string; paymentPlace:string;
};
export class IndependentNoteValidationError extends Error {}
const fail=(message:string):never=>{throw new IndependentNoteValidationError(message);};
function text(value:unknown,label:string,max:number){
 if(typeof value!=='string'||value.length>max||/[^\u0020-\u007e\u00a0-\u00ff]/u.test(value))return fail(`Revisá ${label}: usá texto sin saltos de línea ni símbolos especiales (hasta ${max} caracteres).`);
 const result=value.trim().replace(/ +/g,' ');
 if(result.length<2)return fail(`Completá ${label}.`);
 return result;
}
function date(value:unknown,label:string){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-01-01')return fail(`Revisá ${label}.`);
 const parsed=new Date(value+'T12:00:00Z');
 if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==value)return fail(`Revisá ${label}.`);
 return value;
}
export function validateIndependentNote(value:unknown){
 if(!value||typeof value!=='object'||Array.isArray(value))return fail('Datos del pagaré inválidos.');
 const data=value as Record<string,unknown>;
 const keys=['name','dni','address','amount','issueDate','issuePlace','dueDate','paymentPlace'];
 if(Object.keys(data).some(k=>!keys.includes(k)))return fail('El pagaré independiente no admite datos adicionales ni vinculaciones.');
 const name=text(data.name,'nombre y apellido',120),address=text(data.address,'domicilio real',200);
 if(typeof data.dni!=='string'||!/^\d{7,8}$/.test(data.dni.trim()))return fail('Ingresá el DNI con 7 u 8 dígitos, sin puntos.');
 if(typeof data.amount!=='string'||!/^\d{1,9}(?:[.,]\d{1,2})?$/.test(data.amount.trim()))return fail('Ingresá el importe sin separadores de miles y con hasta dos decimales.');
 const [whole,fraction='']=data.amount.trim().replace(',','.').split('.');
 const amountCents=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>99999999999)return fail('El importe debe ser mayor a cero y no superar $999.999.999,99.');
 const issueDate=date(data.issueDate,'fecha de firma'),dueDate=date(data.dueDate,'vencimiento');
 if(dueDate<issueDate)return fail('El vencimiento no puede ser anterior a la fecha de firma.');
 return {name,dni:data.dni.trim(),address,amountCents,issueDate,dueDate,issuePlace:text(data.issuePlace,'lugar de firma',160),paymentPlace:text(data.paymentPlace,'lugar de pago completo',200)};
}
/** In-memory PDF only. No database, contract identifier, numbering, persistence or signature. */
export function independentPromissoryNotePdf(input:unknown):Uint8Array{
 const data=validateIndependentNote(input),doc=new jsPDF({unit:'mm',format:'a4',compress:true});
 doc.setProperties({title:'Pagaré independiente en pesos',author:contractLegalEntity.legalName,subject:'Para firma manuscrita'});
 doc.setTextColor(30,57,80);doc.setFont('helvetica','bold');doc.setFontSize(8);
 doc.text(`CUENTA HOGAR | ${contractLegalEntity.legalName} | CUIT ${contractLegalEntity.taxId}`,18,17);
 doc.setFontSize(19);doc.text('Pagaré sin protesto',18,32);doc.setFontSize(12);doc.text('Pesos argentinos | Vencimiento único',18,40);
 doc.setDrawColor(70,122,185);doc.line(18,45,192,45);
 doc.setTextColor(25,25,25);doc.setFont('times','normal');doc.setFontSize(12);
 let y=55;
 function paragraph(value:string,gap=5){const lines=doc.splitTextToSize(value,174);doc.text(lines,18,y,{lineHeightFactor:1.35});y+=lines.length*5.715+gap;}
 const displayDate=(s:string)=>s.split('-').reverse().join('/');
 paragraph(`Lugar de suscripción: ${data.issuePlace}. Fecha: ${displayDate(data.issueDate)}.`);
 const amount=new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(data.amountCents/100);
 const words=numeroALetras(data.amountCents/100).replace(/^\(Son PESOS: /,'').replace(/ M\.N\.\)$/,'').replace(/\s+/g,' ').trim();
 paragraph(`Por este PAGARÉ, prometo pagar pura y simplemente, a la orden de ${contractLegalEntity.legalName}, CUIT ${contractLegalEntity.taxId}, la suma de PESOS ${words} ($ ${amount}), el día fijo ${displayDate(data.dueDate)}, en ${data.paymentPlace}, sin protesto.`,8);
 paragraph(`Suscriptor: ${data.name}. DNI: ${data.dni}.`);
 paragraph(`Domicilio real: ${data.address}.`,16);
 doc.line(18,y,150,y);y+=7;paragraph('Firma manuscrita del suscriptor',8);
 doc.setFontSize(9);paragraph('Verificá todos los datos antes de firmar. La preparación o impresión de este documento no sustituye la firma manuscrita.');
 if(y>275||doc.getNumberOfPages()!==1)throw new IndependentNoteValidationError('Los datos no caben en una página. Revisá su extensión.');
 doc.setFontSize(8);doc.text('Página 1',105,286,{align:'center'});
 return new Uint8Array(doc.output('arraybuffer'));
}
