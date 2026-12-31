import {createHash} from 'node:crypto';
import {FieldPath,type DocumentReference,type Firestore} from 'firebase-admin/firestore';
import {withAdminCommissionAccess} from './affiliateCommissionAccess';
import {obtenerConfiguracionComisionVigente, meEsBasisPointsValido, type LedgerComisionMovimiento} from './commissionsEngine';
import {activeHistoricalVendor,assignHistoricalVendor,availableHistoricalSources,parseVendorAssignment} from './historicalVendorServer';
import {stable} from './contractV2';
import {type HistoricalPaymentOrder,type HistoricalLastPayment,historicalAllocation,historicalFollowUp,historicalDate,historicalAmount,historicalFail,historicalId,historicalObject,historicalSummary,historicalText,parseHistoricalSale,HISTORICAL_SALES_VERSION,type HistoricalSale,type HistoricalPayment} from './historicalSales';
export const historicalSalesCollection='ventas_anteriores_v1';
export async function historicalTransferOptions(db: Firestore, id: string, actor: string) {
  const ref = db.collection(historicalSalesCollection).doc(historicalId(id));
  return withAdminCommissionAccess(db, actor, true, () => db.runTransaction(async tx => {
    const sale = (await tx.get(ref)).data() as HistoricalSale | undefined;
    if (sale?.schemaVersion !== HISTORICAL_SALES_VERSION || sale.id !== id) historicalFail('Venta no disponible.');
    const commissions = sale.commissionByInstallment ?? {};
    const available = await availableHistoricalSources(db, tx, Object.values(commissions));
    const transferable = Object.entries(commissions)
      .filter(([, c]) => available.get(c.movementId) === c.amountCents)
      .map(([n]) => Number(n));
    return { revision: sale.revision, transferable };
  }, { readOnly: true }));
}

export async function historicalSalesCommand(db:Firestore,input:unknown,actor:string){
 const o=historicalObject(input,['saleId','commandId','expectedRevision','action','data']),id=historicalId(o.saleId),commandId=historicalId(o.commandId);
 if(!Number.isSafeInteger(o.expectedRevision)||Number(o.expectedRevision)<0||typeof o.action!=='string'||!['CREATE','PAY','REVERSE','COMMISSION','DELETE','SET_VENDOR','SET_FOLLOW_UP','SET_CLIENT'].includes(o.action))historicalFail();
 const ref=db.collection(historicalSalesCollection).doc(id),command=ref.collection('commands').doc(commandId),digest=createHash('sha256').update(stable({input,actor})).digest('hex');
 const assignment=o.action==='SET_VENDOR'?parseVendorAssignment(o.data):null;
 const execute=()=>db.runTransaction(async tx=>{
  const [saved,prior]=await Promise.all([tx.get(ref),tx.get(command)]);
  if(prior.exists){if(prior.data()!.digest!==digest)historicalFail('El identificador de este envío ya fue usado con otros datos.');return prior.data()!.result as {id:string;revision:number};}
  const now=new Date().toISOString();let sale:HistoricalSale;let previousClient:Record<string,string>|undefined;
  let assignmentAudit;
  const archived=ref.collection('archive').doc('deleted');
  if(o.action==='CREATE'){
   if((await tx.get(archived)).exists)historicalFail('Esta venta fue eliminada.');
   if(saved.exists||o.expectedRevision!==0)historicalFail('La venta ya existe. Actualizá el listado antes de reintentar.');
   const {installments,...data}=parseHistoricalSale(o.data);sale={...data,schemaVersion:HISTORICAL_SALES_VERSION,id,revision:1,installments:installments.map(({number,dueDate,amountCents})=>({number,dueDate,amountCents})),collectionCount:installments.map(q=>q.paidCents?1:0),paidByInstallment:installments.map(q=>q.paidCents),lastPaidOnByInstallment:installments.map(q=>q.paidOn),createdAt:now,createdBy:actor,updatedAt:now,updatedBy:actor};
   if(sale.vendorId)sale.vendorName=(await activeHistoricalVendor(db,tx,sale.vendorId)).name;
   for(const q of installments)if(q.paidCents){const paymentId=`initial_${String(q.number).padStart(3,'0')}`;const p:HistoricalPayment={id:paymentId,installmentNumber:q.number,amountCents:q.paidCents,...(q.receivedArsCents?{receivedArsCents:q.receivedArsCents}:{}),paidOn:q.paidOn!,kind:'HISTORICAL',reference:'Cargado al incorporar la venta anterior',recordedAt:now,recordedBy:actor,reversedAt:null,reversedBy:null,reversalReason:null};tx.create(ref.collection('payments').doc(paymentId),p);}
   tx.create(ref,sale);
  }else{
   if(!saved.exists||saved.data()!.schemaVersion!==HISTORICAL_SALES_VERSION)historicalFail('Venta no disponible.');sale=saved.data() as HistoricalSale;
   if(sale.revision!==o.expectedRevision)historicalFail('Otra sesión actualizó la venta. Actualizá antes de continuar.');
   sale={...sale,paidByInstallment:[...sale.paidByInstallment],lastPaidOnByInstallment:[...sale.lastPaidOnByInstallment],revision:sale.revision+1,updatedAt:now,updatedBy:actor};
   if(o.action==='DELETE'){
    historicalObject(o.data,[]);
    tx.create(archived,{sale:saved.data()!,deletedAt:now,deletedBy:actor,revision:sale.revision});
    tx.delete(ref);
   }else if(o.action==='SET_CLIENT'){
    const data=historicalObject(o.data,['clientName','clientDocument','phone','locality']);
    previousClient={clientName:sale.clientName,clientDocument:sale.clientDocument,phone:sale.phone,locality:sale.locality??''};
    sale.clientName=historicalText(data.clientName,200,true);
    sale.clientDocument=historicalText(data.clientDocument,50);
    sale.phone=historicalText(data.phone,50);
    sale.locality=historicalText(data.locality,120);
   }else if(o.action==='SET_FOLLOW_UP'){
    const data=historicalObject(o.data,['locality','promisedOn','followUpComment']);
    const followUp=historicalFollowUp(data);
    delete sale.locality;
    delete sale.promisedOn;
    delete sale.followUpComment;
    Object.assign(sale,followUp);
   }else if(assignment){
    if(sale.id!==id)historicalFail('Registro histórico incompatible.');
    assignmentAudit=await assignHistoricalVendor(db,tx,sale,assignment,commandId);
   }else if(o.action==='PAY'){
    const data=historicalObject(o.data,['installmentNumber','amountCents','paidOn','kind','reference',...(sale.currency==='USD'?['receivedArsCents']:[])]),number=Number(data.installmentNumber),amountCents=historicalAmount(data.amountCents),paidOn=historicalDate(data.paidOn);
    if(!Number.isInteger(data.installmentNumber)||!sale.installments[number-1]||paidOn<sale.saleDate||!['HISTORICAL','FOLLOW_UP'].includes(String(data.kind)))historicalFail('Revisá la cuota y la fecha del pago.');
    const parts=historicalAllocation(sale,number,amountCents);
    if(!sale.collectionCount){
     const history=await tx.get(ref.collection('payments'));
     sale.collectionCount=sale.installments.map(()=>0);
     for(const doc of history.docs){const p=doc.data() as HistoricalPayment;if(!p.reversedAt)sale.collectionCount[p.installmentNumber-1]++;}
    }
    sale.collectionCount[number-1]++;
    const pesos=sale.currency==='USD'?historicalAmount(data.receivedArsCents):0;
    const reference=historicalText(data.reference,300);
    let cumulative=0,assignedPesos=0;
    for(const [index,part] of parts.entries()){
     const i=part.number-1;
     sale.paidByInstallment[i]+=part.amountCents;
     sale.lastPaidOnByInstallment[i]=[sale.lastPaidOnByInstallment[i]??'',paidOn].sort().at(-1)!;
     cumulative+=part.amountCents;
     const cumulativePesos=Number(BigInt(pesos)*BigInt(cumulative)/BigInt(amountCents));
     const paymentId=parts.length===1?'payment_'+commandId:'split_'+createHash('sha256').update(commandId).digest('hex')+'_'+index;
     const p:HistoricalPayment={id:paymentId,collectionNumber:number,installmentNumber:part.number,amountCents:part.amountCents,
      ...(parts.length>1?{paymentGroup:commandId}:{}),...(sale.currency==='USD'?{receivedArsCents:cumulativePesos-assignedPesos}:{}),
      paidOn,kind:data.kind as HistoricalPayment['kind'],reference,recordedAt:now,recordedBy:actor,reversedAt:null,reversedBy:null,reversalReason:null};
     assignedPesos=cumulativePesos;
     tx.create(ref.collection('payments').doc(paymentId),p);
    }
   }else if(o.action==='COMMISSION'){
    const data=historicalObject(o.data,['installmentNumber','vendorId']);
    const number=Number(data.installmentNumber);
    const installment=sale.installments[number-1];
    if(!Number.isSafeInteger(data.installmentNumber)||!installment||sale.paidByInstallment[number-1]!==installment.amountCents)historicalFail('La cuota debe estar pagada por completo.');
    if(sale.commissionByInstallment?.[number])historicalFail('La cuota ya tiene una comisión registrada.');
    const vendorId=historicalId(data.vendorId);
    if(sale.vendorId&&sale.vendorId!==vendorId)historicalFail('La venta ya tiene un vendedor afiliado asignado.');
    const vendor=(await tx.get(db.collection('vendedores').doc(vendorId))).data();
    if(vendor?.activo!==true||typeof vendor.nombre!=='string'||typeof vendor.email!=='string'||!vendor.email.trim())historicalFail('Elegí un vendedor afiliado activo.');
    const config=await obtenerConfiguracionComisionVigente(db,vendorId,now,tx).catch(()=>historicalFail('El vendedor afiliado no tiene un porcentaje de comisión vigente.'));
    const basisPoints=config.porcentajeComisionBasisPoints;
    if(!meEsBasisPointsValido(basisPoints))historicalFail('El porcentaje de comisión registrado no es válido.');
    let baseCents=installment.amountCents;
    if(sale.currency==='USD'){
     const payments=await tx.get(ref.collection('payments').where('installmentNumber','==',number));
     baseCents=payments.docs.filter(doc=>!doc.data().reversedAt).reduce((sum,doc)=>sum+historicalAmount(doc.data().receivedArsCents,false),0);
     if(!Number.isSafeInteger(baseCents))historicalFail('Base de comisión fuera de rango.');
    }
    const amountCents=Number(BigInt(baseCents)*BigInt(basisPoints)/BigInt(10000));
    if(!amountCents)historicalFail('El porcentaje vigente no genera una comisión para esta cuota.');
    const movementId='historical_'+createHash('sha256').update(stable({id,number})).digest('hex');
    const movement:LedgerComisionMovimiento & {historicalSaleId:string}={id:movementId,solicitudId:'',historicalSaleId:id,vendedorAfiliadoId:vendorId,vendedorAfiliadoEmail:vendor.email,tipo:'AJUSTE_ADMINISTRATIVO',montoComisionCentavos:amountCents,moneda:'ARS',porcentajeAplicadoBasisPoints:basisPoints,baseComisionableCentavos:baseCents,commissionSchemaVersion:'COMMISSION_V1',cuotaNumero:number,idempotencyKey:movementId,registradoPor:actor,clienteNombre:sale.clientName,productoResumen:sale.product,motivo:'Comisión autorizada manualmente por cuota de venta anterior',createdAt:now};
    tx.create(db.collection('ledger_comisiones_movimientos').doc(movementId),movement);
    sale.vendorId=vendorId;sale.vendorName=vendor.nombre;
    sale.commissionByInstallment={...sale.commissionByInstallment,[number]:{vendorId,vendorName:vendor.nombre,amountCents,baseCents,basisPoints,configurationId:config.id,movementId,recordedAt:now,recordedBy:actor}};
   }else{
    const data=historicalObject(o.data,['paymentId','reason']),paymentId=historicalId(data.paymentId),pRef=ref.collection('payments').doc(paymentId),p=(await tx.get(pRef)).data() as HistoricalPayment|undefined;
    if(!p||p.reversedAt)historicalFail('El pago no está disponible para corregir.');
    const reason=historicalText(data.reason,500,true);
    const payments=ref.collection('payments');
    const parts=p.paymentGroup?(await tx.get(payments.where('paymentGroup','==',p.paymentGroup))).docs.map(doc=>doc.data() as HistoricalPayment):[p];
    for(const part of parts){
     if(sale.commissionByInstallment?.[part.installmentNumber])historicalFail('Esta cuota ya generó una comisión. Revisá el movimiento con Administración antes de corregir el pago.');
     const i=part.installmentNumber-1;
     if(part.reversedAt||sale.paidByInstallment[i]<part.amountCents)historicalFail('Saldo inconsistente.');
     const others=await tx.get(payments.where('installmentNumber','==',part.installmentNumber));
     sale.paidByInstallment[i]-=part.amountCents;
     sale.lastPaidOnByInstallment[i]=others.docs.map(d=>d.data() as HistoricalPayment).filter(row=>row.id!==part.id&&!row.reversedAt).map(row=>row.paidOn).sort().at(-1)??null;
    }
    if(sale.collectionCount)sale.collectionCount[(p.collectionNumber??p.installmentNumber)-1]--;
    for(const part of parts)tx.update(payments.doc(part.id),{reversedAt:now,reversedBy:actor,reversalReason:reason});
   }
   if(o.action!=='DELETE'){historicalSummary(sale);tx.set(ref,sale);}
  }
  const result={id,revision:sale.revision};tx.create(command,{schemaVersion:'HISTORICAL_SALE_COMMAND_V1',digest,actor,at:now,action:o.action,data:o.data,...(previousClient?{previousClient}:{}),result,...(assignmentAudit?{assignmentAudit}:{})});return result;
 });
 return o.action==='COMMISSION'||assignment?.numbers.length?withAdminCommissionAccess(db,actor,true,execute):execute();
}
async function lastPaymentForOrder(ref:DocumentReference,field:HistoricalPaymentOrder):Promise<HistoricalLastPayment|null>{
 const receipts=ref.collection('payments');
 const query=receipts.orderBy(field,'desc').limit(16);
 let page=await query.get();
 let payment:HistoricalPayment|undefined;
 while(!page.empty){
  for(const doc of page.docs){
   const candidate=doc.data() as HistoricalPayment;
   if(candidate.reversedAt)continue;
   if(!payment||candidate[field]>payment[field]||(candidate[field]===payment[field]&&candidate.recordedAt>payment.recordedAt))payment=candidate;
  }
  const end=page.docs[page.size-1];
  if(page.size<16||(payment&&end.get(field)<payment[field]))break;
  page=await query.startAfter(end).get();
 }
 if(!payment)return null;
 const parts=payment.paymentGroup?(await receipts.where('paymentGroup','==',payment.paymentGroup).get()).docs.filter(doc=>!doc.get('reversedAt')).map(doc=>doc.data() as HistoricalPayment):[payment];
 return {paidOn:payment.paidOn,recordedAt:payment.recordedAt,installmentNumber:payment.collectionNumber??payment.installmentNumber,
  amountCents:parts.reduce((sum,p)=>sum+p.amountCents,0),...(payment.receivedArsCents!==undefined?{receivedArsCents:parts.reduce((sum,p)=>sum+(p.receivedArsCents??0),0)}:{})};
}

export async function listHistoricalSales(db:Firestore,cursor:string|null,order?:HistoricalPaymentOrder){
 let q=db.collection(historicalSalesCollection).orderBy(FieldPath.documentId()).limit(101);if(cursor)q=q.startAfter(historicalId(cursor));const page=await q.get(),docs=page.docs.slice(0,100);
 return {items:await Promise.all(docs.map(async d=>{const sale=d.data() as HistoricalSale;if(sale.schemaVersion!==HISTORICAL_SALES_VERSION||sale.id!==d.id)historicalFail('Registro histórico incompatible.');return {...sale,summary:historicalSummary(sale),...(order?{lastPayment:sale.paidByInstallment.some(n=>n>0)?await lastPaymentForOrder(d.ref,order):null}:{})};})),nextCursor:page.size>100?docs.at(-1)!.id:null};
}
export async function historicalSaleDetail(db:Firestore,id:string,cursor:string|null){
 const ref=db.collection(historicalSalesCollection).doc(historicalId(id));
 return db.runTransaction(async tx=>{const saved=await tx.get(ref);if(!saved.exists)return null;const sale=saved.data() as HistoricalSale;if(sale.schemaVersion!==HISTORICAL_SALES_VERSION||sale.id!==id)historicalFail();let q=ref.collection('payments').orderBy('recordedAt','desc').limit(51);if(cursor){const after=await tx.get(ref.collection('payments').doc(historicalId(cursor)));if(!after.exists)historicalFail('Página de pagos no disponible.');q=q.startAfter(after);}const list=await tx.get(q),docs=list.docs.slice(0,50);return {...sale,summary:historicalSummary(sale),payments:docs.map(d=>d.data() as HistoricalPayment),nextPaymentCursor:list.size>50?docs.at(-1)!.id:null};});
}
