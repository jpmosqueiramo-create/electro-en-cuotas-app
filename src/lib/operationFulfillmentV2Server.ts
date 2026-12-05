import { deliveryEnabled } from './operationDeliveryV2';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import {proposalMatchesDraft} from './clientProposalServer';
import {clientProposalAcceptance} from './clientProposal';
import {type ContractDraftV2} from './contractV2';
import { clientConformityIsCurrent, contractRefs } from './contractV2Server';
import { operationFromAcceptance, operationRef, verifyOperation } from './operationV2';
import type { BudgetAcceptanceV2 } from './budgetAcceptanceV2';
import { newContractDraft, stable, opaque } from './contractV2';
import { validateBudgetV2 } from './budgetV2';
import { privateBudgetReferenceId } from './budgetV2Persistence';
import { FulfillmentError, initialFulfillment, nextFulfillment, parseFulfillmentCommand, costDifference, fulfillmentNextStep, providerStates, type FulfillmentV2 } from './operationFulfillmentV2';
export function fulfillmentRef(db:Firestore,id:string,v:number) {return operationRef(db,id,v).parent.doc('fulfillment');}
export async function fulfillmentOrigin(db:Firestore,tx:Transaction,id:string,v:number) {
 const r=contractRefs(db,id,v);
 const [b,a,o]=await Promise.all([tx.get(r.budget),tx.get(r.acceptance),tx.get(operationRef(db,id,v))]);
 if(!b.exists||!a.exists)throw new FulfillmentError('Se requiere Acceptance V2 válida.');
 const budget=b.data();validateBudgetV2(budget,privateBudgetReferenceId);
 const acceptance=a.data() as BudgetAcceptanceV2;newContractDraft(budget,acceptance,'read-only',acceptance.acceptedAt);
 const identity=operationFromAcceptance(acceptance);if(o.exists)verifyOperation(o.data(),identity);
 const ref=acceptance.optionSnapshot.referenceSnapshot;
 return {identity,registered:o.exists,initial:initialFulfillment(identity.operationId,ref.nombre,ref.referenceId,ref.costoProveedorSnapshot)};
}
export function storedFulfillment(raw:unknown,initial:FulfillmentV2):FulfillmentV2 {
 if(!raw||typeof raw!=='object')throw new FulfillmentError('Seguimiento inconsistente.');
 const s=raw as FulfillmentV2;
 if(Object.keys(s).filter(k=>k!=='productSerial').length!==Object.keys(initial).length||s.productSerial!==undefined&&(typeof s.productSerial!=='string'||s.productSerial.length>100||/[<>\x00-\x1f\x7f]/.test(s.productSerial))||s.schemaVersion!==initial.schemaVersion||s.operationId!==initial.operationId||s.productName!==initial.productName||s.referenceId!==initial.referenceId||s.budgetedCost!==initial.budgetedCost||!Number.isSafeInteger(s.revision)||s.revision<1||(s.deliveryClosure!==initial.deliveryClosure&&!(s.deliveryClosure==='DELIVERED_EMULATOR'&&s.logisticsState==='DELIVERED_EMULATOR'&&deliveryEnabled()||s.deliveryClosure==='DELIVERED'&&s.logisticsState==='DELIVERED'))||!providerStates.includes(s.providerState)||!['PENDIENTE_RETIRO','RETIRADO','RECIBIDO','VIAJE_PROGRAMADO','ENTREGA_PROGRAMADA','EN_CUSTODIA_POR_RECHAZO','DELIVERED_EMULATOR','DELIVERED'].includes(s.logisticsState)||!Array.isArray(s.incidents))throw new FulfillmentError('Seguimiento inconsistente.');
 costDifference(s);return s;
}
export async function readFulfillment(db:Firestore,id:string,v:number,before?:number) {
 const ref=fulfillmentRef(db,id,v);
 return db.runTransaction(async tx=>{
  const source=await fulfillmentOrigin(db,tx,id,v),snap=await tx.get(ref);
  if(snap.exists&&!source.registered)throw new FulfillmentError('Falta identidad operativa registrada.');
  const state=snap.exists?storedFulfillment(snap.data(),source.initial):source.initial;
  if(state.deliveryClosure==='DELIVERED'){const {operationRuntime,productionDeliveryProof}=await import('./productionV2/gates');const runtime=await operationRuntime(db,tx,id,v);if(!runtime)throw new FulfillmentError('Entrega no acreditada.');await productionDeliveryProof(runtime,tx,id,v,'DELIVERY',false);}
  let deliveredAt:string|null=null;
  if(['DELIVERED','DELIVERED_EMULATOR'].includes(state.deliveryClosure)){const delivery=(await tx.get(ref.parent.doc('delivery'))).data();const occurred=delivery?.event?.occurredAt;if(delivery?.operationId===state.operationId&&delivery?.status===state.deliveryClosure&&typeof occurred==='string'&&Number.isFinite(Date.parse(occurred)))deliveredAt=occurred;}
  let query=ref.collection('events').orderBy('revision','desc').limit(30);if(before!==undefined)query=query.startAfter(before);
  const [events,handoff]=await Promise.all([tx.get(query),tx.get(ref.parent.doc('logisticsHandoff'))]);
  return {sentAt:handoff.data()?.sentAt as string | undefined,available:source.registered,identity:source.identity,state,deliveredAt,costDifference:costDifference(state),nextStep:fulfillmentNextStep(state),
   events:events.docs.map(d=>d.data()),before:events.size===30?events.docs.at(-1)!.data().revision as number:null};
 });
}
export async function sendToLogistics(db:Firestore,id:string,v:number,actor:string) {
  const {assertCreditPreparation, creditRefs} = await import('./creditReviewV2Server');
  return db.runTransaction(async tx => {
   const source = await fulfillmentOrigin(db, tx, id, v);
   if (!source.registered) throw new FulfillmentError('Falta registrar la operación.');
   const ref = fulfillmentRef(db, id, v);
   const handoff = ref.parent.doc('logisticsHandoff');
   const draftRef=contractRefs(db,id,v).draft;
   const [prior, review, draftDoc, consentDoc, tracking] = await Promise.all([
    tx.get(handoff), tx.get(creditRefs(db,id,v).review), tx.get(draftRef), tx.get(draftRef.collection('conformity').doc('current')), tx.get(ref)
   ]);
   if (prior.exists) return {sentAt: prior.get('sentAt')};
   if (tracking.exists && storedFulfillment(tracking.data(),source.initial).providerState !== 'PENDIENTE_PEDIDO') throw new FulfillmentError('El pedido ya tiene seguimiento. Revisá su estado en Logística.');
   if (!review.exists) throw new FulfillmentError('Registrá la aprobación de la solicitud.');
   await assertCreditPreparation(db,tx,id,v).catch(()=>{throw new FulfillmentError('Revisá la identidad, la documentación y la aprobación vigente antes de enviar.');});
   const consent=consentDoc.data(), draft=draftDoc.data() as ContractDraftV2 | undefined;
   const missingMandate='Registrá la respuesta digital que autoriza la compra para la propuesta vigente.';
   if (!draft || !consent?.proposalCommandId || !consent.evidence || !consent.confirmedBy || !consent.confirmedAt || !clientConformityIsCurrent(draft,consent)) throw new FulfillmentError(missingMandate);
   const proposal=(await tx.get(draftRef.collection('clientProposals').doc(opaque(consent.proposalCommandId)))).data();
   if (!proposal || !proposalMatchesDraft(proposal,draft) || !proposal.message?.includes(clientProposalAcceptance(proposal.reference))) throw new FulfillmentError(missingMandate);
   const sentAt = new Date().toISOString();
   tx.create(handoff,{operationId:source.identity.operationId,sentAt,sentBy:actor,
    digitalMandate:{proposalCommandId:consent.proposalCommandId,reference:proposal.reference,pdfSha256:proposal.pdfSha256,
     evidence:consent.evidence,recordedBy:consent.confirmedBy,recordedAt:consent.confirmedAt,termsDigest:consent.confirmedDigest}});
   return {sentAt};
  });
}
export async function fulfillmentCommand(db:Firestore,id:string,v:number,input:unknown,actor:string) {
 const c=parseFulfillmentCommand(input);opaque(c.commandId);
 const ref=fulfillmentRef(db,id,v),command=ref.collection('commands').doc(c.commandId);
 const digest=createHash('sha256').update(stable({actor,command:c})).digest('hex');
 return db.runTransaction(async tx=>{
  const source=await fulfillmentOrigin(db,tx,id,v);
  if(!source.registered)throw new FulfillmentError('Aceptación histórica sin identidad registrada: no se migra automáticamente.');
  if(c.operationId!==source.identity.operationId)throw new FulfillmentError('Operación de otro expediente.');
  const [prior,snap]=await Promise.all([tx.get(command),tx.get(ref)]);
  const current=snap.exists?storedFulfillment(snap.data(),source.initial):source.initial;
  if(prior.exists) {
   if(prior.data()!.digest!==digest)throw new FulfillmentError('Conflicto de commandId.');
   return {state:storedFulfillment(prior.data()!.result,source.initial),replay:true};
  }
  if(['DELIVERED_EMULATOR','DELIVERED'].includes(current.deliveryClosure))throw new FulfillmentError('Entrega cerrada en Emulator. No se modifica el producto entregado.');
  const now=new Date().toISOString(),next=nextFulfillment(current,c,actor,now);
  tx.set(ref,next);tx.create(command,{digest,result:next,actor,createdAt:now});
  tx.create(ref.collection('events').doc(c.commandId),{commandId:c.commandId,operationId:c.operationId,action:c.action,actor,at:now,expectedRevision:c.expectedRevision,revision:next.revision,data:c.data,
    from:{provider:current.providerState,logistics:current.logisticsState},to:{provider:next.providerState,logistics:next.logisticsState}});
  return {state:next,replay:false};
 });
}
export type FulfillmentViewV2 = Awaited<ReturnType<typeof readFulfillment>>;
