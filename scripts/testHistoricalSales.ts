import assert from 'node:assert/strict';
import {compareHistoricalPromises,historicalCollectionAge,parseHistoricalSale,historicalMonthlySchedule,historicalSummary,historicalSearch} from '../src/lib/historicalSales';
const rows=historicalMonthlySchedule('2024-01-31',3,10000);assert.deepEqual(rows.map(q=>q.dueDate),['2024-01-31','2024-02-29','2024-03-31']);
const input={clientName:'María Pérez',clientDocument:'12345678',phone:'',product:'Producto anterior',saleDate:'2024-01-01',originalReference:'Venta 123',notes:'',installments:rows.map((q,i)=>({...q,paidCents:i===0?10000:i===1?5000:0,paidOn:i<2?'2024-02-15':null}))};
export const historicalFixture=()=>structuredClone(input);
const parsed=parseHistoricalSale(input,'2026-10-30'),summary=historicalSummary({installments:parsed.installments,paidByInstallment:parsed.installments.map(q=>q.paidCents)},'2026-10-30');assert.equal(summary.totalCents,30000);assert.equal(summary.paidCents,15000);assert.equal(summary.balanceCents,15000);assert.equal(summary.overdueCount,2);assert.equal(summary.installments[1].status,'PARCIAL');
for(const patch of [{saleDate:'2027-01-01'}, {clientName:''},{factor:3}, {installments:[{...rows[0],paidCents:10001,paidOn:'2024-02-15'}]},{installments:[{...rows[0],paidCents:100,paidOn:null}]},{installments:[{...rows[0],paidCents:100,paidOn:'2023-12-31'}]},{installments:[{...rows[0],paidCents:100,paidOn:'2027-01-01'}]}])assert.throws(()=>parseHistoricalSale({...input,...patch},'2026-10-30'));
assert.equal(historicalSearch('PÉREZ María'),'perez maria');assert.throws(()=>historicalMonthlySchedule('2026-01-01',121,100));assert.equal(historicalMonthlySchedule('2024-02-29',13,100).at(-1)!.dueDate,'2025-02-28');
const dates=Array.from({length:10},(_,i)=>`2024-04-${String((i+1)*2).padStart(2,'0')}`);
const manual=parseHistoricalSale({...input,installments:Array.from({length:12},(_,i)=>({
 number:i+1,dueDate:null,amountCents:10000,paidCents:i<10?10000:0,paidOn:dates[i]??null,
}))},'2026-10-30');
assert.deepEqual(manual.installments.map(row=>row.paidOn),[...dates,null,null]);
const manualSummary=historicalSummary({installments:manual.installments,paidByInstallment:manual.installments.map(row=>row.paidCents)},'2026-10-30');
assert.equal(manualSummary.paidInstallmentCount,10);
assert.equal(manualSummary.balanceCents,20000);
assert.equal(manualSummary.overdueCount,0);
assert.equal(manualSummary.nextDueDate,null);
console.log('HISTORICAL_SALES_ORIGINAL_AMOUNTS_PARTIAL_PAID_DATES_OVERDUE_CALENDAR_VALIDATION=PASS');

const unpaid={saleDate:'2024-01-31',lastPaidOnByInstallment:[null]};
assert.equal(historicalCollectionAge(unpaid,100,'2024-02-29').overdue,false);
assert.equal(historicalCollectionAge(unpaid,100,'2024-03-01').overdue,true);
assert.equal(historicalCollectionAge(unpaid,0,'2024-03-01').overdue,false);
const partiallyPaid={...unpaid,lastPaidOnByInstallment:['2024-04-08',null,'2024-03-17']};
assert.equal(historicalCollectionAge(partiallyPaid,50,'2024-05-08').overdue,false);
assert.equal(historicalCollectionAge(partiallyPaid,50,'2024-05-09').overdue,true);

const promiseRows=[
 {id:'futura',promisedOn:'2026-12-06',summary:{balanceCents:100}},
 {id:'pagada',promisedOn:'2026-12-05',summary:{balanceCents:0}},
 {id:'hoy',promisedOn:'2026-12-05',summary:{balanceCents:100}},
 {id:'sin-fecha',summary:{balanceCents:100}},
 {id:'anterior',promisedOn:'2026-12-04',summary:{balanceCents:100}},
];
assert.deepEqual(promiseRows.sort((a,b)=>compareHistoricalPromises(a,b,'2026-12-05')).map(row=>row.id),
 ['hoy','anterior','futura','pagada','sin-fecha']);
