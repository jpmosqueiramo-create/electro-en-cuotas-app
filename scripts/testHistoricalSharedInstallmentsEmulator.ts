import './helpers/requireSafeEmulatorEnvironment';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {admin} from '../src/lib/firebaseAdmin';
import {historicalSalesCommand,historicalSalesCollection,historicalSaleDetail} from '../src/lib/historicalSalesServer';
import {createHistoricalShare,createHistoricalGuestShare,readHistoricalShare,historicalComments} from '../src/lib/historicalSalesSharingServer';
async function main(){
 const db=admin.firestore(),id=randomUUID(),vendorId=randomUUID(),uid='synthetic-'+randomUUID();
 await db.collection('vendedores').doc(vendorId).set({activo:true,nombre:'Vendedor sintético',authUid:uid});
 await historicalSalesCommand(db,{saleId:id,commandId:'create',expectedRevision:0,action:'CREATE',data:{vendorId,clientName:'Cliente ficticio',clientDocument:'PRIVATE-DOC',phone:'PRIVATE-PHONE',product:'Producto sintético',saleDate:'2024-01-01',originalReference:'PRIVATE-REF',notes:'PRIVATE-NOTE',installments:[10000,5000,0].map((paidCents,i)=>({number:i+1,dueDate:i===2?null:`2024-0${i+3}-01`,amountCents:10000,paidCents,paidOn:paidCents?'2024-02-01':null}))}},'synthetic-admin');
 const accountId=randomUUID(),guestId=randomUUID(),accessToken=randomBytes(32).toString('hex');
 await createHistoricalShare(db,{action:'CREATE',id:accountId,vendorId,saleIds:[id]},'synthetic-admin');
 await createHistoricalGuestShare(db,{action:'CREATE_LINK',id:guestId,vendorId,saleIds:[id],accessToken},'synthetic-admin');
 const principals=[{shareId:accountId,actor:{uid,email:'synthetic@example.invalid',emailVerified:true}},{shareId:guestId,actor:{guestToken:accessToken}}];
 async function check(paid:number){
  const before=(await db.collection(historicalSalesCollection).doc(id).get()).data();
  for(const {shareId,actor} of principals){
   const list=await readHistoricalShare(db,shareId,actor),detail=await historicalComments(db,id,null,{shareId,actor});
   const original=(await historicalSaleDetail(db,id,null))!;
   assert.equal(detail.installments.length,3);
   for(const row of detail.installments){
    const source=original.summary.installments[row.number-1];
    assert.deepEqual(row,{number:source.number,dueDate:source.dueDate,amountCents:source.amountCents,paidCents:source.paidCents,balanceCents:source.balanceCents,status:source.status,overdue:source.overdue,lastPaymentDate:original.lastPaidOnByInstallment[row.number-1]??null});
   }
   assert(!JSON.stringify(detail.installments).includes('PRIVATE-'));
   assert.equal(detail.installments[2].dueDate,null);
   for(const sale of [list.items[0],detail.sale]){assert.equal(sale.paidInstallmentCount,paid);assert.equal(sale.installmentCount,3);assert(!JSON.stringify(sale).includes('PRIVATE-'));}
  }
  assert.deepEqual((await db.collection(historicalSalesCollection).doc(id).get()).data(),before,'reading counters does not write sales');
 }
 await check(1); // A partial installment does not count as paid.
 await historicalSalesCommand(db,{saleId:id,commandId:'complete',expectedRevision:1,action:'PAY',data:{installmentNumber:2,amountCents:5000,paidOn:'2024-03-01',kind:'FOLLOW_UP',reference:''}},'synthetic-admin');await check(2);
 await historicalSalesCommand(db,{saleId:id,commandId:'undo',expectedRevision:2,action:'REVERSE',data:{paymentId:'payment_complete',reason:'Corrección sintética'}},'synthetic-admin');await check(1);
 await historicalSalesCommand(db,{saleId:id,commandId:'undo-initial',expectedRevision:3,action:'REVERSE',data:{paymentId:'initial_001',reason:'Corrección sintética'}},'synthetic-admin');await check(0);
 let revision=4;
 for(const [i,amountCents] of [10000,5000,10000].entries())await historicalSalesCommand(db,{saleId:id,commandId:'finish-'+i,expectedRevision:revision++,action:'PAY',data:{installmentNumber:i+1,amountCents,paidOn:'2024-04-01',kind:'FOLLOW_UP',reference:''}},'synthetic-admin');await check(3);
 console.log('PASS shared installments: account/guest list and detail, complete/partial/zero/all paid, live updates, reversals, private projection and no sale writes on reads');
 await admin.app().delete();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
