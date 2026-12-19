import {HISTORICAL_GUEST_DAYS,historicalGuestAllowance,historicalGuestHash,verifyHistoricalGuestToken,type HistoricalGuestPrincipal} from './historicalSalesGuestServer';
import {createHash} from 'node:crypto';
import {FieldValue,FieldPath, type Firestore, type Transaction} from 'firebase-admin/firestore';
import {activePortalAffiliate, type PortalIdentity} from './legacyPortalServer';
import {historicalCollectionAge, historicalFail, historicalId, historicalObject, historicalSummary, historicalText, HISTORICAL_SALES_VERSION, type HistoricalSale, type HistoricalPayment} from './historicalSales';
import {historicalSalesCollection} from './historicalSalesServer';
import {argentinaBusinessDate} from './productionV2/businessDate';
import {HISTORICAL_SHARE_LIMIT, type HistoricalAffiliateComment, type HistoricalAffiliateFollowUp, type HistoricalShareInfo, type HistoricalSharedSale, type HistoricalSharedInstallment, type HistoricalSharedPayment} from './historicalSalesSharing';

export const historicalSharesCollection='ventas_anteriores_seguimientos_v1';
interface Share extends HistoricalShareInfo {schemaVersion:1; affiliateUid:string|null; tokenHash?:string; createdBy:string; digest:string; revokedBy:string|null}
export function shareId(value:unknown){if(typeof value!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))historicalFail('Enlace inválido.');return value;}
const info=(s:Share):HistoricalShareInfo=>({accessMode:s.accessMode??'ACCOUNT',id:s.id,vendorId:s.vendorId,vendorName:s.vendorName,saleIds:s.saleIds,createdAt:s.createdAt,expiresAt:s.expiresAt,revokedAt:s.revokedAt});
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
/** Explicit LINK creation/rotation, separate from the unchanged ACCOUNT command. */
export async function createHistoricalGuestShare(db:Firestore,input:unknown,actor:string){
 const renew=!!input&&typeof input==='object'&&(input as {action?:unknown}).action==='RENEW_LINK';
 const o=historicalObject(input,renew?['action','id','previousId','accessToken']:['action','id','vendorId','saleIds','accessToken']);
 if(o.action!==(renew?'RENEW_LINK':'CREATE_LINK'))historicalFail();
 const id=shareId(o.id),previousId=renew?shareId(o.previousId):null,tokenHash=historicalGuestHash(id,o.accessToken);
 if(id===previousId)historicalFail();
 return db.runTransaction(async tx=>{
  const ref=db.collection(historicalSharesCollection).doc(id),prior=await tx.get(ref);
  const previousRef=previousId?db.collection(historicalSharesCollection).doc(previousId):null;
  const previous=previousRef?(await tx.get(previousRef)).data() as Share|undefined:undefined;
  if(previousRef&&(!previous||previous.accessMode!=='LINK'))historicalFail('No se puede renovar este enlace.');
  const vendorId=historicalId(previous?.vendorId??o.vendorId),rawIds=previous?.saleIds??o.saleIds;
  if(!Array.isArray(rawIds)||!rawIds.length||rawIds.length>HISTORICAL_SHARE_LIMIT)historicalFail('Seleccioná entre 1 y 500 ventas.');
  const saleIds=rawIds.map(historicalId);
  if(new Set(saleIds).size!==saleIds.length)historicalFail();
  const v=(await tx.get(db.collection('vendedores').doc(vendorId))).data();
  if(v?.activo!==true||typeof v.nombre!=='string')historicalFail('Elegí un vendedor afiliado activo.');
  const digest=createHash('sha256').update(JSON.stringify({vendorId,saleIds,actor,tokenHash,previousId,accessMode:'LINK'})).digest('hex');
  if(prior.exists){const saved=prior.data() as Share;if(saved.digest!==digest||saved.accessMode!=='LINK'||saved.revokedAt||saved.expiresAt<=new Date().toISOString())historicalFail('El enlace ya no está disponible. Generá uno nuevo.');return info(saved);}
  if(previous?.revokedAt)historicalFail('El enlace ya fue revocado o renovado. Actualizá el listado.');
  const sales=await tx.getAll(...saleIds.map(saleId=>db.collection(historicalSalesCollection).doc(saleId)));
  for(const doc of sales)if(validSale(doc.data(),doc.id).vendorId!==vendorId)historicalFail('La selección cambió. Volvé a filtrar las ventas y generá otro enlace.');
  const now=new Date();
  const saved:Share={schemaVersion:1,id,accessMode:'LINK',vendorId,vendorName:v.nombre,affiliateUid:null,tokenHash,saleIds,createdAt:now.toISOString(),expiresAt:new Date(now.getTime()+HISTORICAL_GUEST_DAYS*86400000).toISOString(),createdBy:actor,revokedAt:null,revokedBy:null,digest};
  tx.create(ref,saved);
  if(previousRef)tx.update(previousRef,{revokedAt:now.toISOString(),revokedBy:actor,replacedBy:id});
  return info(saved);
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
type SharePrincipal=PortalIdentity|HistoricalGuestPrincipal;
async function authorizedShare(db:Firestore,tx:Transaction,id:string,actor:SharePrincipal,kind:'read'|'comment'='read'){
 const snap=await tx.get(db.collection(historicalSharesCollection).doc(shareId(id)));
 const s=snap.data() as Share|undefined;
 if(!s||s.schemaVersion!==1||s.revokedAt||!Number.isFinite(Date.parse(s.expiresAt))||s.expiresAt<=new Date().toISOString())historicalFail('Enlace no disponible o vencido. Consultá a Administración.');
 if('guestToken' in actor){
  if(s.accessMode!=='LINK')historicalFail('Este enlace requiere una cuenta.');
  verifyHistoricalGuestToken(id,actor.guestToken,s.tokenHash);
  const vendor=(await tx.get(db.collection('vendedores').doc(s.vendorId))).data();
  if(vendor?.activo!==true)historicalFail('Enlace no disponible.');
  return {share:s,commitUsage:await historicalGuestAllowance(db,tx,id,kind)};
 }
 if((s.accessMode??'ACCOUNT')!=='ACCOUNT')historicalFail('Este enlace requiere su clave de acceso.');
 const affiliate=await activePortalAffiliate(db,actor,tx);
 if(s.vendorId!==affiliate.id||s.affiliateUid!==actor.uid)historicalFail('Enlace no disponible para esta cuenta.');
 return {share:s,commitUsage:()=>{}};
}
function sharedSale(sale:HistoricalSale):HistoricalSharedSale {
 const summary=historicalSummary(sale),age=historicalCollectionAge(sale,summary.balanceCents,argentinaBusinessDate());
 return {id:sale.id,clientName:sale.clientName,product:sale.product,saleDate:sale.saleDate,currency:sale.currency??'ARS',balanceCents:summary.balanceCents,paidInstallmentCount:summary.paidInstallmentCount,installmentCount:summary.installments.length,lastPaymentDate:age.lastPaymentDate,status:!summary.balanceCents?'Pagada':age.overdue?'Con cuotas vencidas':'Al día'};
}
export async function readHistoricalShare(db:Firestore,id:string,actor:SharePrincipal,offset=0){
 if(!Number.isSafeInteger(offset)||offset<0||offset>HISTORICAL_SHARE_LIMIT||offset%25)historicalFail();
 return db.runTransaction(async tx=>{
  const {share:s,commitUsage}=await authorizedShare(db,tx,id,actor),ids=s.saleIds.slice(offset,offset+25);
  const docs=ids.length?await tx.getAll(...ids.map(saleId=>db.collection(historicalSalesCollection).doc(saleId))):[];
  const items=docs.flatMap(d=>{if(!d.exists)return [];const sale=validSale(d.data(),d.id);return sale.vendorId===s.vendorId?[sharedSale(sale)]:[];});
  commitUsage();
  return {vendorName:s.vendorName,expiresAt:s.expiresAt,items,nextOffset:offset+25<s.saleIds.length?offset+25:null,unavailable:docs.length-items.length};
 });
}
type HistoricalAccess={shareId:string;actor:SharePrincipal}|{affiliate:PortalIdentity};
async function ownAffiliate(db:Firestore,tx:Transaction,actor:PortalIdentity){
 const owner=await activePortalAffiliate(db,actor,tx);
 const vendor=await tx.get(db.collection('vendedores').doc(owner.id));
 return {vendorId:owner.id,vendorName:historicalText(vendor.get('nombre'),200,true)};
}
/** No share is created: ownership is resolved from the authenticated UID on every call. */
export async function ownHistoricalSales(db:Firestore,actor:PortalIdentity,cursor:string|null=null){
 return db.runTransaction(async tx=>{
  const owner=await ownAffiliate(db,tx,actor);
  let query=db.collection(historicalSalesCollection).where('vendorId','==',owner.vendorId).orderBy(FieldPath.documentId()).limit(26);
  if(cursor)query=query.startAfter(historicalId(cursor));
  const page=await tx.get(query),docs=page.docs.slice(0,25);
  return {vendorName:owner.vendorName,expiresAt:'',items:docs.map(d=>sharedSale(validSale(d.data(),d.id))),nextOffset:null,unavailable:0,nextSaleCursor:page.size>25?docs.at(-1)!.id:null};
 });
}
export async function historicalComments(db:Firestore,saleId:string,cursor:string|null,access?:HistoricalAccess,paymentCursor:string|null=null,paymentRevision:number|null=null){
 const ref=db.collection(historicalSalesCollection).doc(historicalId(saleId));
 return db.runTransaction(async tx=>{
  const permission=access&&'shareId' in access?await authorizedShare(db,tx,access.shareId,access.actor):null;
  const owner=access&&'affiliate' in access?await ownAffiliate(db,tx,access.affiliate):null;
  const share=permission?.share;
  const sale=validSale((await tx.get(ref)).data(),saleId);
  if((owner&&sale.vendorId!==owner.vendorId)||(share&&(!share.saleIds.includes(saleId)||sale.vendorId!==share.vendorId)))historicalFail('Venta no disponible para esta cuenta.');
  if(paymentCursor&&(!Number.isSafeInteger(paymentRevision)||paymentRevision!==sale.revision))historicalFail('El plan cambió. Actualizá el seguimiento antes de continuar.');
  let paymentQuery=ref.collection('payments').orderBy('recordedAt','desc').orderBy(FieldPath.documentId(),'desc').limit(51);
  if(paymentCursor){const after=await tx.get(ref.collection('payments').doc(historicalId(paymentCursor)));if(!after.exists)historicalFail('Página de pagos no disponible.');paymentQuery=paymentQuery.startAfter(after);}
  const paymentPage=await tx.get(paymentQuery),paymentDocs=paymentPage.docs.slice(0,50);
  const payments:HistoricalSharedPayment[]=paymentDocs.map(doc=>{const p=doc.data() as HistoricalPayment;return {id:doc.id,installmentNumber:p.installmentNumber,amountCents:p.amountCents,paidOn:p.paidOn,reversed:!!p.reversedAt,historical:p.kind==='HISTORICAL'};});
  let q=ref.collection('affiliate_comments').orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc').limit(26);
  if(cursor){const after=await tx.get(ref.collection('affiliate_comments').doc(shareId(cursor)));if(!after.exists)historicalFail();q=q.startAfter(after);}
  const page=await tx.get(q),docs=page.docs.slice(0,25);
  permission?.commitUsage();
  const installments:HistoricalSharedInstallment[]=historicalSummary(sale).installments.map(row=>({number:row.number,dueDate:row.dueDate,amountCents:row.amountCents,paidCents:row.paidCents,balanceCents:row.balanceCents,status:row.status,overdue:row.overdue,lastPaymentDate:sale.lastPaidOnByInstallment[row.number-1]??null}));
  return {sale:sharedSale(sale),installments,payments,paymentRevision:sale.revision,nextPaymentCursor:paymentPage.size>50?paymentDocs.at(-1)!.id:null,items:docs.map(d=>{const n=d.data() as HistoricalAffiliateComment;return {id:n.id,text:n.text,authorName:n.authorName,authorKind:n.authorKind??'ACCOUNT',createdAt:n.createdAt};}),nextCursor:page.size>25?docs[24].id:null};
 });
}
export async function addHistoricalComment(db:Firestore,input:unknown,actor:SharePrincipal){return writeHistoricalComment(db,input,actor,false);}
export async function addOwnHistoricalComment(db:Firestore,input:unknown,actor:PortalIdentity){return writeHistoricalComment(db,input,actor,true);}
async function writeHistoricalComment(db:Firestore,input:unknown,actor:SharePrincipal,own:boolean){
 const o=historicalObject(input,own?['saleId','commandId','text']:['shareId','saleId','commandId','text']);
 const id=own?null:shareId(o.shareId),saleId=historicalId(o.saleId),commandId=shareId(o.commandId),text=historicalText(o.text,2000,true);
 return db.runTransaction(async tx=>{
  if(own&&'guestToken' in actor)historicalFail();
  const permission=own?null:await authorizedShare(db,tx,id!,actor,'comment');
  const s=permission?.share??await ownAffiliate(db,tx,actor as PortalIdentity),ref=db.collection(historicalSalesCollection).doc(saleId);
  const commitUsage=permission?.commitUsage??(()=>{});
  if(permission&&!permission.share.saleIds.includes(saleId))historicalFail('Venta no disponible para esta cuenta.');
  const [snap,prior]=await Promise.all([tx.get(ref),tx.get(ref.collection('affiliate_comments').doc(commandId))]);
  const sale=validSale(snap.data(),saleId);
  if(sale.vendorId!==s.vendorId)historicalFail('La venta ya no está asignada a este vendedor afiliado.');
  const actorUid='guestToken' in actor?null:actor.uid,authorKind='guestToken' in actor?'LINK':'ACCOUNT';
  if(prior.exists){const p=prior.data() as HistoricalAffiliateComment;if(p.actorUid!==actorUid||(p.authorKind??'ACCOUNT')!==authorKind||p.text!==text||p.shareId!==id)historicalFail('El envío cambió. Revisá el comentario.');return {id:commandId};}
  const previous=snap.get('affiliateFollowUp') as HistoricalAffiliateFollowUp|undefined;
  const note:HistoricalAffiliateComment={id:commandId,text,actorUid,authorKind,authorName:s.vendorName,vendorId:s.vendorId,shareId:id,createdAt:new Date().toISOString()};
  commitUsage();
  tx.create(ref.collection('affiliate_comments').doc(commandId),note);
  // The comment and its administrative alert commit together; replays return above.
  const alertId='historical_comment_'+createHash('sha256').update(JSON.stringify([saleId,commandId])).digest('hex');
  const author=authorKind==='LINK'?`Desde el enlace de ${s.vendorName.slice(0,200)} (identidad no verificada)`:`${s.vendorName.slice(0,200)} (vendedor afiliado)`;
  tx.create(db.collection('alertas_admin').doc(alertId),{schemaVersion:'HISTORICAL_COMMENT_ALERT_V1',tipo:'COMENTARIO_VENTA_ANTERIOR',mensaje:`${author} dejó un comentario sobre ${sale.clientName.slice(0,200)}. ${text.slice(0,400)}`,fechaCreacion:FieldValue.serverTimestamp(),leida:false,saleId,commentId:commandId,vendorId:s.vendorId,authorKind});
  tx.update(ref,{affiliateFollowUp:{count:(previous?.count??0)+1,latest:note}});
  return {id:commandId};
 });
}

/** Admin-only route authenticates the actor before calling this service. */
export async function addHistoricalAdminComment(db:Firestore,input:unknown,actorUid:string){
 const o=historicalObject(input,['action','saleId','commandId','expectedRevision','text']);
 if(o.action!=='ADMIN_COMMENT'||!Number.isSafeInteger(o.expectedRevision)||Number(o.expectedRevision)<1)historicalFail();
 const saleId=historicalId(o.saleId),commandId=shareId(o.commandId),text=historicalText(o.text,2000,true);
 return db.runTransaction(async tx=>{
  const ref=db.collection(historicalSalesCollection).doc(saleId),noteRef=ref.collection('affiliate_comments').doc(commandId);
  const [snap,prior]=await Promise.all([tx.get(ref),tx.get(noteRef)]);
  const sale=validSale(snap.data(),saleId);
  if(prior.exists){const p=prior.data() as HistoricalAffiliateComment;if(p.authorKind!=='ADMIN'||p.actorUid!==actorUid||p.text!==text)historicalFail('El comentario cambió. Revisá el contenido.');return {id:commandId};}
  if(sale.revision!==o.expectedRevision)historicalFail('La venta cambió. Actualizá los comentarios antes de publicar.');
  if(!sale.vendorId)historicalFail('Asigná un vendedor afiliado antes de compartir el comentario.');
  const vendor=await tx.get(db.collection('vendedores').doc(sale.vendorId));
  if(!vendor.exists||vendor.get('activo')!==true)historicalFail('El vendedor afiliado no está disponible.');
  const previous=snap.get('affiliateFollowUp') as HistoricalAffiliateFollowUp|undefined;
  const note:HistoricalAffiliateComment={id:commandId,text,actorUid,authorKind:'ADMIN',authorName:'Administración',vendorId:sale.vendorId,shareId:null,createdAt:new Date().toISOString()};
  tx.create(noteRef,note);
  tx.update(ref,{affiliateFollowUp:{count:(previous?.count??0)+1,latest:note}});
  // No self-notification: administrative alerts remain reserved for seller comments.
  return {id:commandId};
 });
}
