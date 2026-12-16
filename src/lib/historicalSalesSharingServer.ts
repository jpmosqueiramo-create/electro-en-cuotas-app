import {createHash} from 'node:crypto';
import {FieldPath, type Firestore, type Transaction} from 'firebase-admin/firestore';
import {activePortalAffiliate, type PortalIdentity} from './legacyPortalServer';
import {historicalCollectionAge, historicalFail, historicalId, historicalObject, historicalSummary, historicalText, HISTORICAL_SALES_VERSION, type HistoricalSale} from './historicalSales';
import {historicalSalesCollection} from './historicalSalesServer';
import {argentinaBusinessDate} from './productionV2/businessDate';
import {HISTORICAL_SHARE_LIMIT, type HistoricalAffiliateComment, type HistoricalAffiliateFollowUp, type HistoricalShareInfo, type HistoricalSharedSale} from './historicalSalesSharing';

export const historicalSharesCollection='ventas_anteriores_seguimientos_v1';
interface Share extends HistoricalShareInfo {schemaVersion:1; affiliateUid:string; createdBy:string; digest:string; revokedBy:string|null}
export function shareId(value:unknown){if(typeof value!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))historicalFail('Enlace inválido.');return value;}
const info=(s:Share):HistoricalShareInfo=>({id:s.id,vendorId:s.vendorId,vendorName:s.vendorName,saleIds:s.saleIds,createdAt:s.createdAt,expiresAt:s.expiresAt,revokedAt:s.revokedAt});
function validSale(data:unknown,id:string):HistoricalSale {
 const sale=data as HistoricalSale|undefined;
 if(!sale||sale.id!==id||sale.schemaVersion!==HISTORICAL_SALES_VERSION)historicalFail('Venta no disponible.');
 return sale;
}
export async function createHistoricalShare(db:Firestore,input:unknown,actor:string){
 const o=historicalObject(input,['action','id','vendorId','saleIds']);
 if(o.action!=='CREATE')historicalFail();
 const id=shareId(o.id),vendorId=historicalId(o.vendorId);
 if(!Array.isArray(o.saleIds)||!o.saleIds.length||o.saleIds.length>HISTORICAL_SHARE_LIMIT)historicalFail('Seleccioná entre 1 y 500 ventas. Acotá los filtros si hay más resultados.');
 const saleIds=o.saleIds.map(historicalId);
 if(new Set(saleIds).size!==saleIds.length)historicalFail();
 const digest=createHash('sha256').update(JSON.stringify({vendorId,saleIds,actor})).digest('hex');
 return db.runTransaction(async tx=>{
  const ref=db.collection(historicalSharesCollection).doc(id);
  const [prior,vendor]=await Promise.all([tx.get(ref),tx.get(db.collection('vendedores').doc(vendorId))]);
  const v=vendor.data();
  if(v?.activo!==true||typeof v.authUid!=='string'||!v.authUid||typeof v.nombre!=='string')historicalFail('El vendedor afiliado debe tener una cuenta activa vinculada antes de compartir.');
  if(prior.exists){const s=prior.data() as Share;if(s.digest!==digest||s.revokedAt||s.affiliateUid!==v.authUid||s.expiresAt<=new Date().toISOString())historicalFail('El enlace ya no es válido. Generá uno nuevo.');return info(s);}
  const sales=await tx.getAll(...saleIds.map(saleId=>db.collection(historicalSalesCollection).doc(saleId)));
  for(const doc of sales)if(validSale(doc.data(),doc.id).vendorId!==vendorId)historicalFail('Las ventas cambiaron de vendedor. Actualizá el listado.');
  const now=new Date();
  const s:Share={schemaVersion:1,id,vendorId,vendorName:v.nombre,affiliateUid:v.authUid,saleIds,createdAt:now.toISOString(),expiresAt:new Date(now.getTime()+30*86400000).toISOString(),createdBy:actor,revokedAt:null,revokedBy:null,digest};
  tx.create(ref,s);return info(s);
 });
}
export async function listHistoricalShares(db:Firestore,vendorId:string,cursor:string|null){
 let q=db.collection(historicalSharesCollection).where('vendorId','==',historicalId(vendorId)).orderBy(FieldPath.documentId()).limit(21);
 if(cursor)q=q.startAfter(shareId(cursor));
 const page=await q.get();return {items:page.docs.slice(0,20).map(d=>info(d.data() as Share)),nextCursor:page.size>20?page.docs[19].id:null};
}
export async function revokeHistoricalShare(db:Firestore,id:string,actor:string){
 const ref=db.collection(historicalSharesCollection).doc(shareId(id));
 await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists)historicalFail('Enlace no disponible.');if(!snap.get('revokedAt'))tx.update(ref,{revokedAt:new Date().toISOString(),revokedBy:actor});});
 return {revoked:true};
}
async function authorizedShare(db:Firestore,tx:Transaction,id:string,actor:PortalIdentity){
 const affiliate=await activePortalAffiliate(db,actor,tx);
 const snap=await tx.get(db.collection(historicalSharesCollection).doc(shareId(id)));
 const s=snap.data() as Share|undefined;
 if(!s||s.schemaVersion!==1||s.vendorId!==affiliate.id||s.affiliateUid!==actor.uid||s.revokedAt||s.expiresAt<=new Date().toISOString())historicalFail('Enlace no disponible para esta cuenta o vencido. Consultá a Administración.');
 return s;
}
function sharedSale(sale:HistoricalSale):HistoricalSharedSale {
 const summary=historicalSummary(sale),age=historicalCollectionAge(sale,summary.balanceCents,argentinaBusinessDate());
 return {id:sale.id,clientName:sale.clientName,product:sale.product,saleDate:sale.saleDate,currency:sale.currency??'ARS',balanceCents:summary.balanceCents,lastPaymentDate:age.lastPaymentDate,status:!summary.balanceCents?'Pagada':age.overdue?'Con cuotas vencidas':'Al día'};
}
export async function readHistoricalShare(db:Firestore,id:string,actor:PortalIdentity,offset=0){
 if(!Number.isSafeInteger(offset)||offset<0||offset>HISTORICAL_SHARE_LIMIT||offset%25)historicalFail();
 return db.runTransaction(async tx=>{
  const s=await authorizedShare(db,tx,id,actor),ids=s.saleIds.slice(offset,offset+25);
  const docs=ids.length?await tx.getAll(...ids.map(saleId=>db.collection(historicalSalesCollection).doc(saleId))):[];
  const items=docs.flatMap(d=>{if(!d.exists)return [];const sale=validSale(d.data(),d.id);return sale.vendorId===s.vendorId?[sharedSale(sale)]:[];});
  return {vendorName:s.vendorName,expiresAt:s.expiresAt,items,nextOffset:offset+25<s.saleIds.length?offset+25:null,unavailable:docs.length-items.length};
 });
}
export async function historicalComments(db:Firestore,saleId:string,cursor:string|null,access?:{shareId:string;actor:PortalIdentity}){
 const ref=db.collection(historicalSalesCollection).doc(historicalId(saleId));
 return db.runTransaction(async tx=>{
  const share=access?await authorizedShare(db,tx,access.shareId,access.actor):null;
  const sale=validSale((await tx.get(ref)).data(),saleId);
  if(share&&(!share.saleIds.includes(saleId)||sale.vendorId!==share.vendorId))historicalFail('Venta no disponible para esta cuenta.');
  let q=ref.collection('affiliate_comments').orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc').limit(26);
  if(cursor){const after=await tx.get(ref.collection('affiliate_comments').doc(shareId(cursor)));if(!after.exists)historicalFail();q=q.startAfter(after);}
  const page=await tx.get(q),docs=page.docs.slice(0,25);
  return {sale:sharedSale(sale),items:docs.map(d=>{const n=d.data() as HistoricalAffiliateComment;return {id:n.id,text:n.text,authorName:n.authorName,createdAt:n.createdAt};}),nextCursor:page.size>25?docs[24].id:null};
 });
}
export async function addHistoricalComment(db:Firestore,input:unknown,actor:PortalIdentity){
 const o=historicalObject(input,['shareId','saleId','commandId','text']);
 const id=shareId(o.shareId),saleId=historicalId(o.saleId),commandId=shareId(o.commandId),text=historicalText(o.text,2000,true);
 return db.runTransaction(async tx=>{
  const s=await authorizedShare(db,tx,id,actor),ref=db.collection(historicalSalesCollection).doc(saleId);
  if(!s.saleIds.includes(saleId))historicalFail('Venta no disponible para esta cuenta.');
  const [snap,prior]=await Promise.all([tx.get(ref),tx.get(ref.collection('affiliate_comments').doc(commandId))]);
  const sale=validSale(snap.data(),saleId);
  if(sale.vendorId!==s.vendorId)historicalFail('La venta ya no está asignada a este vendedor afiliado.');
  if(prior.exists){const p=prior.data() as HistoricalAffiliateComment;if(p.actorUid!==actor.uid||p.text!==text||p.shareId!==id)historicalFail('El envío cambió. Revisá el comentario.');return {id:commandId};}
  const previous=snap.get('affiliateFollowUp') as HistoricalAffiliateFollowUp|undefined;
  const note:HistoricalAffiliateComment={id:commandId,text,actorUid:actor.uid,authorName:s.vendorName,vendorId:s.vendorId,shareId:id,createdAt:new Date().toISOString()};
  tx.create(ref.collection('affiliate_comments').doc(commandId),note);
  tx.update(ref,{affiliateFollowUp:{count:(previous?.count??0)+1,latest:note}});
  return {id:commandId};
 });
}
