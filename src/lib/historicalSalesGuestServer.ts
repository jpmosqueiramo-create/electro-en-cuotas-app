import {createHash,timingSafeEqual} from 'node:crypto';
import type {Firestore,Transaction} from 'firebase-admin/firestore';
import {historicalFail} from './historicalSales';
export const HISTORICAL_GUEST_DAYS=7;
export const HISTORICAL_GUEST_READS_PER_MINUTE=120;
export const HISTORICAL_GUEST_COMMENTS_PER_MINUTE=10;
export interface HistoricalGuestPrincipal {guestToken:string}
export class HistoricalGuestLimitError extends Error {}
export function historicalGuestToken(value:unknown):string {
 if(typeof value!=='string'||! /^[0-9a-f]{64}$/.test(value))historicalFail('Enlace no disponible.');
 return value;
}
export function historicalGuestHash(id:string,token:unknown){
 return createHash('sha256').update('historical-sales-link:v1:'+id+':'+historicalGuestToken(token)).digest('hex');
}
export function verifyHistoricalGuestToken(id:string,token:unknown,hash:unknown){
 const supplied=historicalGuestHash(id,token);
 if(typeof hash!=='string'||! /^[0-9a-f]{64}$/.test(hash)||!timingSafeEqual(Buffer.from(supplied,'hex'),Buffer.from(hash,'hex')))historicalFail('Enlace no disponible.');
}
/** Read within the authorization transaction; call commit only after all other reads.
 * Bounded persistent windows work across server instances. Invalid secrets do not consume another link's quota. */
export async function historicalGuestAllowance(db:Firestore,tx:Transaction,shareId:string,kind:'read'|'comment'){
 const ref=db.collection('ventas_anteriores_seguimientos_v1').doc(shareId).collection('guest_limits').doc('current');
 const snapshot=await tx.get(ref),now=Date.now(),window=Math.floor(now/60000);
 const old=snapshot.data();
 const count=old?.window===window?Number(old[kind]??0):0;
 const limit=kind==='read'?HISTORICAL_GUEST_READS_PER_MINUTE:HISTORICAL_GUEST_COMMENTS_PER_MINUTE;
 return ()=>{
  if(!Number.isSafeInteger(count)||count<0||count>=limit)throw new HistoricalGuestLimitError('Esperá un minuto antes de reintentar.');
  tx.set(ref,{window,read:old?.window===window?old.read??0:0,comment:old?.window===window?old.comment??0:0,[kind]:count+1});
 };
}
