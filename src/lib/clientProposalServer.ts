import {editionBinding,missingMandateServicesMessage} from './approvedDocumentEdition';
import {approvedProposalPdf} from './approvedDocumentRenderer';
import {catalogEligibility} from './catalogPlanEligibility';
import {createHash} from 'node:crypto';
import type {DocumentData,Firestore} from 'firebase-admin/firestore';
import {exact,opaque,stable,newContractDraft,type ContractDraftV2} from './contractV2';
import type {BudgetV2} from './budgetV2';
import type {BudgetAcceptanceV2} from './budgetAcceptanceV2';
import {assertAdministrativeRecordActive} from './adminRecordRemovalServer';
import {clientProposal,clientProposalMessage} from './clientProposal';
import {renderClientProposal} from './clientProposalPdf';
function privateEconomicSnapshot(d:ContractDraftV2 & {pricingSource?:Record<string,unknown>}) {
 if(!d.pricingSource||!d.commercialPreparation?.loop||!d.economicTerms)return {};
 const x=d.commercialPreparation.loop,extra=d.pricingSource.extra as {appliesTo:string;cents:number}|null;
 return {economicSnapshot:{...editionBinding(d),packageId:(d as ContractDraftV2 & {developmentPackageId:string}).developmentPackageId,source:d.pricingSource,terms:d.economicTerms,acquisitionCents:x.capitalCents,
  commercialCashCents:x.cashPriceCents-x.tariff.assistanceCents-(extra?.appliesTo==='INSTALLMENTS'?extra.cents:0),
  schedule:d.paymentScheduleDraft,breakdown:x.services,financeGrossCents:x.financeGrossCents,policy:x.cftPolicy??null,
  cftAnnualPercent:x.cftAnnualPercent,effectiveAnnualRate:x.effectiveAnnualRate,amortization:x.amortization}};
}
export const proposalDigest=(d:ContractDraftV2)=>createHash('sha256').update(stable({...privateEconomicSnapshot(d),proposal:clientProposal(d),identity:{dni:d.personalData.dni,email:d.personalData.email,whatsapp:d.personalData.whatsapp}})).digest('hex');
export function proposalMatchesDraft(saved:DocumentData,d:ContractDraftV2){
 const snapshot=privateEconomicSnapshot(d).economicSnapshot;
 return saved.digest===proposalDigest(d) && (!snapshot || (
   stable(saved.economicSnapshot??null)===stable(snapshot) &&
   stable(saved.projection??null)===stable(clientProposal(d)) &&
   typeof saved.pdfBase64==='string' &&
   createHash('sha256').update(Buffer.from(saved.pdfBase64,'base64')).digest('hex')===saved.pdfSha256));
}
export async function prepareClientProposal(db:Firestore,id:string,version:number,input:unknown,actor:string){
 opaque(id);if(!Number.isSafeInteger(version)||version<1)throw Error('Versión inválida.');
 const b=exact(input,['commandId','expectedRevision']),cid=opaque(b.commandId),root=db.collection('presupuestos_v2').doc(id),draft=root.collection('contracts').doc('v'+version),receipt=draft.collection('clientProposals').doc(cid);
 return db.runTransaction(async tx=>{
  await assertAdministrativeRecordActive(db,tx,{kind:'CONTRACT',id,version});
  const [ds,bs,as,old]=await Promise.all([tx.get(draft),tx.get(root.collection('versions').doc(String(version))),tx.get(root.collection('acceptances').doc(String(version))),tx.get(receipt)]);
  if(!ds.exists||!bs.exists||!as.exists)throw Error('Primero prepará el contrato de la operación aceptada.');
  const d=ds.data() as ContractDraftV2;
  if(d.status!=='DRAFT'||d.revision!==b.expectedRevision)throw Error('Recargá y guardá el panel antes de preparar el mensaje.');
  const origin=newContractDraft(bs.data() as BudgetV2,as.data() as BudgetAcceptanceV2,actor,d.updatedAt);
  if(d.budgetId!==id||d.budgetVersion!==version||d.acceptedOptionId!==origin.acceptedOptionId||stable(d.acceptedReferenceSnapshot)!==stable(origin.acceptedReferenceSnapshot))throw Error('Origen inconsistente.');
  if(editionBinding(d).documentEdition){
   const source=(d as ContractDraftV2 & {pricingSource?:{modality?:string}}).pricingSource;
   if(!d.commercialPreparation?.loop)throw Error(missingMandateServicesMessage(d.acceptedReferenceSnapshot.categoriaLogisticaSnapshot));
   if(source?.modality!=='INSTALLMENTS')throw Error('Esta edición requiere mandato en cuotas.');
 }
 const projection=clientProposal(d),digest=proposalDigest(d);
  if(old.exists){const saved=old.data()!;if(saved.createdBy!==actor||saved.revision!==b.expectedRevision||saved.digest!==digest)throw Error('Conflicto de propuesta. Generá una nueva.');return {commandId:cid,reference:saved.reference,message:saved.message,pdfBase64:saved.pdfBase64};}
  const terms=d.economicTerms!,pack=d.commercialPreparation!.loop!;
  const eligibility=catalogEligibility(terms.capitalAmount,terms.contractPlanCuotas,terms.factorSnapshot,pack.tariff,pack.otherServicesCents);
  if(eligibility.status!=='CERO'&&eligibility.status!=='POSITIVA')throw Error('El plan de la propuesta requiere revisión económica.');
  const reference=`CH-PROP-${id}-V${version}-${digest.slice(0,16)}`,message=clientProposalMessage(projection,reference),pdf=editionBinding(d).documentEdition?await approvedProposalPdf(projection,reference):renderClientProposal(projection,reference),pdfBase64=pdf.toString('base64');
  if(pdf.length>500000)throw Error('La propuesta supera el tamaño permitido.');
  tx.create(receipt,{...privateEconomicSnapshot(d),schemaVersion:'CLIENT_PROPOSAL_V1',revision:d.revision,reference,digest,projection,message,pdfBase64,pdfSha256:createHash('sha256').update(pdf).digest('hex'),createdAt:new Date().toISOString(),createdBy:actor});
  return {commandId:cid,reference,message,pdfBase64};
 });
}
