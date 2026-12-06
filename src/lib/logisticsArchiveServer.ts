import { createHash } from 'node:crypto';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { operationRef } from './operationV2';
import { stable } from './contractV2';
import type { LogisticsSubject, LogisticsArchiveStatus } from './logisticsArchive';

const digest=(input:unknown)=>createHash('sha256').update(stable(input)).digest('hex');
function archiveRef(db:Firestore,subject:LogisticsSubject){
  if(subject.kind!=='LOGISTICS'||typeof subject.id!=='string'||!subject.id.trim()||subject.id.startsWith('_')||
     subject.id.includes('/')||['.','..'].includes(subject.id)||!Number.isSafeInteger(subject.version)||subject.version<1)throw Error('REMOVAL_INVALID');
  return operationRef(db,subject.id,subject.version).parent.doc('logisticsArchive');
}
// Per accepted version. Missing marker means active for all historical operations.
export async function readLogisticsArchive(db:Firestore,subject:LogisticsSubject,tx:Transaction){
  const data=(await tx.get(archiveRef(db,subject))).data();
  return data ? {state:data.state,reason:data.reason,at:data.at,revision:data.revision} as LogisticsArchiveStatus : null;
}
async function preview(db:Firestore,subject:LogisticsSubject,tx:Transaction){
  const ref=archiveRef(db,subject);
  const [accepted,tracking,marker]=await tx.getAll(db.collection('presupuestos_v2').doc(subject.id).collection('acceptances').doc(String(subject.version)),ref.parent.doc('fulfillment'),ref);
  if(!accepted.exists)throw Error('REMOVAL_NOT_FOUND');
  const state=marker.get('state')??'ACTIVE';
  if(state==='ACTIVE' && ['DELIVERED','DELIVERED_EMULATOR'].includes(tracking.get('deliveryClosure')))throw Error('LOGISTICS_DELIVERED');
  return {subject,state,resultState:'ARCHIVED',revision:marker.get('revision')??0,
    preservedPaths:[accepted,tracking].filter(s=>s.exists).map(s=>s.ref.path),
    fingerprint:digest([subject,...[accepted,tracking,marker].map(s=>s.updateTime?[s.updateTime.seconds,s.updateTime.nanoseconds]:null)]),
    description:'El pedido saldrá de los pendientes de Logística. Podés recuperarlo desde Ventas no concretadas. Se conservan la solicitud, los movimientos y los pagos.'};
}
export function previewLogisticsArchive(db:Firestore,subject:LogisticsSubject){return db.runTransaction(tx=>preview(db,subject,tx));}
export function manageLogisticsArchive(db:Firestore,input:Record<string,unknown>,actor:string){
  const subject=input.subject as LogisticsSubject,ref=archiveRef(db,subject);
  if(!['REMOVE','RESTORE'].includes(String(input.action))||input.confirmed!==true||typeof input.commandId!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(input.commandId)||typeof input.reason!=='string'||!input.reason.trim()||input.reason.length>500)throw Error('REMOVAL_INVALID');
  const reason=input.reason.trim(), command=ref.collection('commands').doc(input.commandId),hash=digest({input,actor});
  return db.runTransaction(async tx=>{
    const prior=(await tx.get(command)).data();
    if(prior){if(prior.hash!==hash)throw Error('REMOVAL_COMMAND_CONFLICT');return {...prior.result,replayed:true};}
    const current=await preview(db,subject,tx);
    if(current.fingerprint!==input.fingerprint||(current.state==='ACTIVE')!==(input.action==='REMOVE'))throw Error('REMOVAL_CHANGED');
    const result={state:input.action==='REMOVE'?'ARCHIVED':'ACTIVE',revision:current.revision+1,at:new Date().toISOString(),reason};
    tx.set(ref,{...result,actor});tx.create(command,{hash,actor,result});
    return {...result,replayed:false};
  });
}
