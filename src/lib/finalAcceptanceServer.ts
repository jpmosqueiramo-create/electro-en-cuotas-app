import {createHash} from 'node:crypto';
import type {Firestore} from 'firebase-admin/firestore';
import candidate from '../../docs/catalogo-economico/paquete-v9-candidato.json';
import {mandateBlocks} from './documentArchive/webMandate';
import {provinceLabel} from './contractAddress';
import {editionBinding} from './approvedDocumentEdition';
import {clientProposal} from './clientProposal';
import {proposalMatchesDraft} from './clientProposalServer';
import {clientTermsDigest,contractRefs} from './contractV2Server';
import {paymentAddressHashOrNull} from './contractPaymentAddress';
import {assertAdministrativeRecordActive} from './adminRecordRemovalServer';
import {type ContractDraftV2,opaque,stable} from './contractV2';
import type {FinalPackage} from './productionV2/catalog';

const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const localMinute=(iso:string)=>new Date(Date.parse(iso)-3*3600000).toISOString().slice(0,16);
function review(d:ContractDraftV2,reference:string,serial:string){
 const proposal=clientProposal(d);
 if(!editionBinding(d).documentEdition||!proposal.modalities)throw Error('Esta edición requiere revisión manual.');
 const pending='Pendiente',place=proposal.issuePlace;
 const snapshot={contractNumber:pending,sourceDraft:d,personalData:d.personalData,employmentData:d.employmentData,
  addressInterpretation:{provinceDisplayName:provinceLabel(d.personalData.province??'')},acceptedReference:d.acceptedReferenceSnapshot,
  issuer:candidate.issuer,economicTerms:d.economicTerms!,productDetails:d.productDetails,documentContext:{
   contractIssuePlace:place,promissoryNoteIssuePlace:place,contractIssueDate:pending,promissoryNoteIssueDate:pending,
   parameters:{loopProductSerial:serial,loopAcceptedProposalReference:reference,loopClientTermsDigest:pending,loopConformityEvidence:pending}}};
 const loop={...d.commercialPreparation!.loop!,acceptanceChannel:'WEB_LINK',proposalSentAt:pending,clientAcceptedAt:pending};
 const blocks=['MANDATE','PAGARE'].flatMap(kind=>mandateBlocks(snapshot,candidate as FinalPackage,kind as 'MANDATE'|'PAGARE',loop,proposal.modalities));
 return {reference,blocks,phrase:'ACEPTO la propuesta '+reference+', con el contrato, el pagaré y todos sus anexos, conforme a las condiciones que revisé.'};
}
export async function finalAcceptance(db:Firestore,id:string,v:number,command:string,secret:string,action:'prepare'|'sent'|'read'|'accept',actor?:string,text?:string){
 if(!/^[a-f0-9]{64}$/.test(secret))throw Error('Enlace inválido.');
 const refs=contractRefs(db,id,v),receipt=refs.draft.collection('clientProposals').doc(opaque(command)),active=refs.draft.collection('finalReview').doc('current');
 const evidence=receipt.collection('finalReview').doc('evidence');
 return db.runTransaction(async tx=>{
  await assertAdministrativeRecordActive(db,tx,{kind:'CONTRACT',id,version:v});
  const [ds,ps,ev,cur]=await Promise.all([tx.get(refs.draft),tx.get(receipt),tx.get(evidence),tx.get(active)]);
  const d=ds.data() as ContractDraftV2,now=new Date().toISOString(),tokenHash=hash(secret);
  if(!ps.exists||(!actor&&action==='prepare')||(action!=='prepare'&&(!ev.exists||ev.get('tokenHash')!==tokenHash||cur.get('command')!==command)))throw Error('Enlace inválido.');
  if(ev.get('acceptedAt') && action!=='prepare')return {acceptedAt:ev.get('acceptedAt') as string,sentAt:ev.get('sentAt') as string};
  if(!d||d.status!=='DRAFT'||!proposalMatchesDraft(ps.data()!,d))throw Error('La propuesta cambió. Solicitá el enlace vigente.');
  const fulfillment=await tx.get(refs.draft.collection('operation').doc('fulfillment'));
  const serial=fulfillment.get('productSerial')??'';
  if(typeof serial!=='string'||ps.get('revision')!==d.revision)throw Error('La propuesta cambió.');
  const document=review(d,ps.get('reference'),serial),digest=hash(stable(document));
  if(action==='prepare'&&!ev.exists){
   tx.create(evidence,{tokenHash,digest,createdAt:now,expiresAt:new Date(Date.now()+7*86400000).toISOString(),documentJson:JSON.stringify(document)});
   tx.set(active,{command});return {};
  }
  if(ev.get('tokenHash')!==tokenHash||ev.get('digest')!==digest||cur.get('command')!==command||ev.get('expiresAt')<now)throw Error('El enlace venció o la propuesta cambió.');
  if(action==='prepare')return {};
  if(action==='sent'){
   if(!actor)throw Error('Acceso denegado.');
   if(!ev.get('sentAt'))tx.update(evidence,{sentAt:now,sentBy:actor});
   return {sentAt:ev.get('sentAt')||now};
  }
  if(action==='read')return {...document,sent:Boolean(ev.get('sentAt'))};
  if(!ev.get('sentAt')||text!==document.phrase)throw Error('Verificá el envío y copiá la aceptación completa.');
  const loop=d.commercialPreparation!.loop!;
  loop.acceptanceChannel='WEB_LINK';loop.proposalSentAt=localMinute(ev.get('sentAt'));loop.clientAcceptedAt=localMinute(now);
  d.revision++;d.updatedAt=now;d.updatedBy='client-link';
  const terms=clientTermsDigest(d),address=paymentAddressHashOrNull(d.personalData);
  if(!address)throw Error('Falta el domicilio de pago.');
  const origin=await tx.get(refs.budget);
  const collection=origin.get('sourceCollection'),requestId=origin.get('solicitudId');
  if(!['solicitudes','solicitudes_cuenta'].includes(collection)||!requestId)throw Error('Falta la solicitud de origen.');
  const source=db.collection(collection).doc(requestId);
  if(!(await tx.get(source)).exists)throw Error('Falta la solicitud de origen.');
  tx.create(source.collection('aceptacionesFinales').doc(hash(receipt.path)),{budgetId:id,version:v,proposalCommandId:command,reference:document.reference,documentDigest:digest,sentAt:ev.get('sentAt'),sentBy:ev.get('sentBy'),acceptedAt:now,text,channel:'WEB_LINK'});
  tx.update(evidence,{acceptedAt:now,text,channel:'WEB_LINK'});
  tx.set(refs.draft,d);
  tx.set(refs.draft.collection('conformity').doc('current'),{termsDigest:terms,confirmedDigest:terms,confirmedPaymentAddressHash:address,confirmedAt:now,confirmedBy:'client-link',evidence:text,proposalCommandId:command});
  return {acceptedAt:now};
 });
}
