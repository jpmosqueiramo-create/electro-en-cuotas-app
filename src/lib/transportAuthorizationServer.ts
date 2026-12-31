import {createHash,randomBytes} from 'node:crypto';
import type {Firestore} from 'firebase-admin/firestore';
import {assertAdministrativeRecordActive} from './adminRecordRemovalServer';
import {contractRefs,clientConformityIsCurrent} from './contractV2Server';
import {type ContractDraftV2,opaque,stable} from './contractV2';
import {contractPaymentAddress} from './contractPaymentAddress';

export type TransportAction='status'|'invite'|'read'|'authorize'|'correction'|'receipt';
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
export async function transportAuthorization(db:Firestore,id:string,v:number,action:TransportAction,options:{actor?:string;command?:string;secret?:string;digest?:string;destination?:string}){
 const draft=contractRefs(db,id,v).draft,root=draft.collection('transportAuthorization').doc('current');
 const administrative=action==='status'||action==='invite'||action==='receipt';
 if(administrative&&!options.actor)throw Error('Acceso denegado.');
 const standalone=options.command==='traslado';
 if(!administrative&&!/^[a-f0-9]{64}$/.test(options.secret??''))throw Error('Enlace inválido.');
 const secret=randomBytes(32).toString('hex');
 return db.runTransaction(async tx=>{
  await assertAdministrativeRecordActive(db,tx,{kind:'CONTRACT',id,version:v});
  const [snapshot,consent,state]=await Promise.all([tx.get(draft),tx.get(draft.collection('conformity').doc('current')),tx.get(root)]);
  const d=snapshot.data() as ContractDraftV2;
  if(!d||!consent.get('confirmedAt')||!clientConformityIsCurrent(d,consent.data()!)){
   if(action==='status')return {status:'WAIT_CONTRACT'};
   throw Error('Falta la conformidad vigente del contrato.');
  }
  const originAddress=contractPaymentAddress(d.personalData).display;
  const product=d.acceptedReferenceSnapshot.nombre,quantity=d.productDetails?.quantity??1;
  const basis=hash(stable({originAddress,product,quantity,customer:d.personalData.dni,acceptedAt:consent.get('confirmedAt')}));
  const saved=state.data(),current=saved?.basis===basis?saved:undefined;
  const destination=action==='invite'&&options.destination?.trim()?options.destination.trim():current?.destination??originAddress;
  if(typeof destination!=='string'||destination.length>500||/[<>\x00-\x1f]/.test(destination))throw Error('Domicilio inválido.');
  const digest=hash(stable({basis,destination})),matches=current?.digest===digest;
  const response={product,quantity,destination,digest,status:matches?current.status:'PENDING',at:matches?current.at??null:null,text:matches?current.text??null:null};
  if(action==='status')return response;
  if(action==='receipt'){
   if(response.status!=='AUTHORIZED'||!response.at||!response.text)throw Error('No existe una autorización vigente para imprimir.');
   return {...response,budgetId:id,version:v,clientName:d.personalData.fullName,clientDni:d.personalData.dni,contractAcceptedAt:consent.get('confirmedAt') as string};
  }
  if(action==='invite'){
   if(matches&&current.status==='AUTHORIZED')throw Error('Este traslado ya está autorizado.');
   const now=new Date().toISOString();
   tx.set(root,{basis,digest,destination,status:'PENDING',tokenHash:hash(secret),expiresAt:new Date(Date.now()+7*86400000).toISOString(),issuedAt:now,issuedBy:options.actor});
   return {...response,status:'PENDING',at:null,text:null,secret};
  }
  if(standalone){
   if(!matches||current.tokenHash!==hash(options.secret!)||current.expiresAt<new Date().toISOString())throw Error('Enlace vencido.');
  }else{
   const command=opaque(options.command),active=await tx.get(draft.collection('finalReview').doc('current'));
   const proof=await tx.get(draft.collection('clientProposals').doc(command).collection('finalReview').doc('evidence'));
   if(active.get('command')!==command||consent.get('proposalCommandId')!==command||!proof.get('acceptedAt')||proof.get('tokenHash')!==hash(options.secret!)||proof.get('expiresAt')<new Date().toISOString()||saved?.issuedAt)throw Error('Solicitá el enlace de traslado vigente.');
  }
  if(action==='read')return response;
  if(options.digest!==digest)throw Error('Los datos cambiaron. Revisá el traslado vigente.');
  const status=action==='authorize'?'AUTHORIZED':'CORRECTION';
  if(response.status===status)return response;
  if(response.status!=='PENDING')throw Error('La respuesta ya fue registrada.');
  const at=new Date().toISOString(),text=action==='authorize'?'Autorizo el traslado de '+quantity+' × '+product+' a '+destination+'.':'Solicito corregir el domicilio de entrega.';
  const record={basis,digest,destination,product,quantity,status,at,text,contractAcceptedAt:consent.get('confirmedAt'),channel:'WEB_LINK'};
  tx.set(root,{...(current??{}),...record});tx.create(root.collection('responses').doc(),record);
  return {...response,status,at,text};
 });
}
