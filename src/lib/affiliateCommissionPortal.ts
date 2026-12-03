import { withAffiliateCommissionAccess } from './affiliateCommissionAccess';
import type { Firestore } from 'firebase-admin/firestore';
import { activePortalAffiliate,type PortalIdentity } from './legacyPortalServer';
import { obtenerCuentaCorrienteVendedor,obtenerSaldoDisponibleLiquidacion,obtenerLedgerCustodiaEfectivo } from './settlementsEngine';
import { commissionRecoveryView } from './operationCommissionV2Server';
/** Beneficiary access survives reassignment only for their own accrued movements, never the operation dossier. */
export async function readAffiliateCommissions(db:Firestore,actor:PortalIdentity){return withAffiliateCommissionAccess(db,actor,()=>db.runTransaction(async tx=>{
 const affiliate=await activePortalAffiliate(db,actor,tx),account=await obtenerCuentaCorrienteVendedor(db,affiliate.id,tx),available=await obtenerSaldoDisponibleLiquidacion(db,affiliate.id,tx);
 const cash=await obtenerLedgerCustodiaEfectivo(db,affiliate.id,tx),remittances=await tx.get(db.collection('rendiciones_efectivo').where('vendedorAfiliadoId','==',affiliate.id));
 const liqs=await tx.get(db.collection('liquidaciones_comision').where('vendedorAfiliadoId','==',affiliate.id));
 const cutoff=affiliate.commissionHistoryAfter;
 const movements=cutoff?account.movimientos.filter(m=>m.createdAt>cutoff):account.movimientos;
 const settlements=liqs.docs.filter(doc=>!cutoff||String(doc.data().createdAt??'')>cutoff);
 const allocations=new Map<string,{paid:number;settled:number}>();
 for(const l of settlements){const state=l.data().estado;if(!['CONFIRMADA','PAGADA'].includes(state))continue;const items=await tx.get(l.ref.collection('items'));for(const item of items.docs){const row=item.data(),prior=allocations.get(row.movimientoFuenteId)||{paid:0,settled:0};prior.settled+=row.montoAsignadoCentavos;if(state==='PAGADA')prior.paid+=row.montoAsignadoCentavos;allocations.set(row.movimientoFuenteId,prior);}}
 return {cashHeldCents:cash.efectivoPendienteRendicionCentavos,remittances:remittances.docs.map(d=>d.data()).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,50).map(r=>({id:r.id,amountCents:r.montoRendidoCentavos,at:r.createdAt,method:r.metodoEntrega,reference:r.comprobanteReferencia??null})),...commissionRecoveryView(account.movimientos),availableCents:available,
 accruedCents:movements.filter(m=>m.tipo==='DEVENGAMIENTO_PAGO').reduce((n,m)=>n+m.montoComisionCentavos,0),
 reversedCents:Math.abs(movements.filter(m=>m.tipo==='REVERSA_COMISION').reduce((n,m)=>n+m.montoComisionCentavos,0)),
 paidCents:movements.filter(m=>m.tipo==='PAGO_LIQUIDACION').reduce((n,m)=>n+Math.abs(m.montoComisionCentavos),0),
 movements:movements.slice(-50).reverse().map(m=>({id:m.id,operationId:m.solicitudId,installmentNumber:m.cuotaNumero??null,client:m.clienteNombre??'Cliente sin informar',product:m.productoResumen??'',paymentId:m.ledgerPagoMovimientoId??null,type:m.tipo,amountCents:m.montoComisionCentavos,baseCents:m.baseComisionableCentavos,percentage:m.porcentajeAplicadoBasisPoints/100,at:m.createdAt,settledCents:allocations.get(m.id)?.settled??0,paidCommissionCents:allocations.get(m.id)?.paid??0})),
 historyTruncated:movements.length>50,
 settlements:settlements.map(d=>d.data()).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,50).map(l=>({id:l.id,amountCents:l.montoTotalLiquidadoCentavos,state:l.estado,at:l.createdAt,paymentDate:l.fechaPago??null,methods:Array.isArray(l.componentesPago)?l.componentesPago.map((c:{formaPago:string;referenciaBancaria?:string;notas?:string})=>({method:c.formaPago,reference:c.referenciaBancaria??null})):[]})),
 productiveSettlementsEnabled:false};
 }));}
