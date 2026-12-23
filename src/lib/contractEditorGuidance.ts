import {calendarDate, dataFields, dueDay, personalFields, type ContractPersonalDataV2} from './contractV2';
import type {LoopServiceSelection} from './loopContractDisclosure';
import {proposalAcceptanceIssues} from './contractIssuanceGuidance';
export type EditorIssue = {field:string; message:string; stage:'save'|'issue'|'acceptance'};
export interface EditorValues {personal:ContractPersonalDataV2;quantity:number|null;condition:string|null;first:string;day:number|null;place:string;services:LoopServiceSelection|null;requiresServices:boolean;lastDue?:string;quotedAt:string;previewError:string}
/** Guidance only: uses existing validators; server authorization and issuance stay authoritative. */
export function contractEditorIssues(v:EditorValues):EditorIssue[]{
 const issues:EditorIssue[]=[];
 const add=(field:string,message:string,stage:EditorIssue['stage']='save')=>issues.push({field,message,stage});
 for(const field of personalFields){const value=v.personal[field]??'';
  if(!value.trim())add(field,'Completá este dato personal antes de emitir.','issue');
  else try{dataFields({[field]:value},[field]);}catch(e){add(field,e instanceof Error?e.message:'Revisá este dato.');}
 }
 if(v.quantity===null)add('quantity','Indicá la cantidad del producto.','issue');
 else if(!Number.isSafeInteger(v.quantity)||v.quantity<1)add('quantity','La cantidad debe ser un número entero mayor que cero.');
 if(!v.condition)add('condition','Seleccioná si el producto es nuevo o usado.','issue');
 try{calendarDate(v.first);}catch{add('first','Completá la fecha real de entrega y primera cuota.');}
 try{dueDay(v.day);}catch{add('day','Indicá el día acordado para las cuotas siguientes (1 a 31).');}
 if(!v.place.trim())add('place','Completá el lugar de emisión.');
 if(v.requiresServices&&!v.services)add('category','Seleccioná la categoría del catálogo para recuperar los servicios.');
 if(v.previewError)add('plan',v.previewError);
 if(v.services){const s=v.services;
  if(!Number.isSafeInteger(s.otherServicesCents)||s.otherServicesCents<0)add('otherServices','Revisá el importe de otros servicios.');
  if(!/^\d{2}-?\d{8}-?\d$/.test(s.supplierTaxId))add('supplierTaxId','Completá o recuperá el CUIT del proveedor.','issue');
  try{calendarDate(s.noteDueDate);if(v.lastDue&&s.noteDueDate<v.lastDue)throw Error();}catch{add('noteDueDate','Indicá el vencimiento del pagaré, igual o posterior a la última cuota.','issue');}
  if(!s.notePaymentPlace.trim())add('notePaymentPlace','Revisá el lugar completo de pago del pagaré.','issue');
  for(const issue of proposalAcceptanceIssues(s,v.quotedAt))add(issue.field,issue.message,'acceptance');
 }
 return issues;
}
