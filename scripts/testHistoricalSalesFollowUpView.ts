import assert from 'node:assert/strict';
import {filterHistoricalSales,loadHistoricalSales,type HistoricalSharedPage} from '../src/lib/historicalSalesFollowUpView';
import type {HistoricalSharedSale} from '../src/lib/historicalSalesSharing';
async function main(){
 const base={paidInstallmentCount:0,installmentCount:1,saleDate:'2024-01-01',currency:'ARS',balanceCents:100,status:'Al día'} as const;
 const sales:HistoricalSharedSale[]=[{...base,id:'a',clientName:'Ángela',product:'Lavarropas',lastPaymentDate:null},{...base,id:'b',clientName:'Zulema',product:'Heladera',lastPaymentDate:'2024-12-01'},{...base,id:'c',clientName:'Ana',product:'Televisor',lastPaymentDate:'2024-01-01'}];
 const snapshot=JSON.stringify(sales),ids=(order:Parameters<typeof filterHistoricalSales>[2])=>filterHistoricalSales(sales,'',order).map(s=>s.id);
 assert.deepEqual(ids('payment-desc'),['b','c','a']);assert.deepEqual(ids('payment-asc'),['c','b','a']);
 assert.deepEqual(ids('name-asc'),['c','a','b']);assert.deepEqual(ids('name-desc'),['b','a','c']);
 assert.deepEqual(ids('product-asc'),['b','a','c']);assert.deepEqual(ids('product-desc'),['c','a','b']);
 assert.equal(filterHistoricalSales(sales,' ANGELA lavar ','original')[0].id,'a');assert.equal(filterHistoricalSales(sales,'missing','original').length,0);assert.equal(JSON.stringify(sales),snapshot);
 const page:HistoricalSharedPage={vendorName:'Sintético',expiresAt:'2027-01-01',items:sales,nextOffset:25,unavailable:1};let calls=0;
 const complete=await loadHistoricalSales(async offset=>{calls++;assert.equal(offset,25);return {...page,items:[sales[0],{...sales[2],id:'last'}],nextOffset:null};},page);
 assert.equal(calls,1);assert.equal(complete.items.length,4);assert.equal(complete.unavailable,2);assert.equal(complete.nextOffset,null);
 await assert.rejects(loadHistoricalSales(async()=>{throw Error('Revocado');},page),/Revocado/);
 await assert.rejects(loadHistoricalSales(async()=>({...page,nextOffset:25}),page),/completar/);
 await assert.rejects(loadHistoricalSales(async()=>page,{...page,nextOffset:500}),/completar/);
 console.log('PASS follow-up view: all sort directions, null dates last, accented multiword search, no mutation, full pagination, deduplication, failures and bounded loading');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
