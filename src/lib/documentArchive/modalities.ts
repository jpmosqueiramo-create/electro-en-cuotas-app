import {modalityRows,type MandateModalities} from '../mandateModalities';
export function archiveModalityRows(m:MandateModalities,money:(n:number)=>string){
 return modalityRows(m,money).map(([label,value])=>[label.replace('CFTEA simulado','CFTEA'),value]);
}
