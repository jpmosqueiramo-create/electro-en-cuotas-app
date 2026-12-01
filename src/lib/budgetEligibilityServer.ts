import type {Firestore,Transaction} from 'firebase-admin/firestore';
import {BudgetV2DomainError,type BudgetV2} from './budgetV2';
import {parseBudgetCommandV2,persistBudgetV2} from './budgetV2Persistence';
import {catalogEligibility} from './catalogPlanEligibility';
import {createCatalogReferenceDraft} from './catalogReferenceEditor';
import {activeProductTariff,type ProductTariffRevision} from './productTariff';
import {productTariffRoot} from './productTariffServer';
import {loopTariffsPath,parseLoopTariffConfiguration} from './loopServiceTariffsServer';

export async function budgetEconomicWarnings(db:Firestore,tx:Transaction,budget:BudgetV2) {
 const config=parseLoopTariffConfiguration((await tx.get(db.doc(loopTariffsPath))).data());
 const warnings:string[]=[];
 for(const [index,option] of budget.options.entries()){
  const s=option.referenceSnapshot,id=s.referenceId;
  const current=id?await tx.get(db.collection('productos').doc(id)):undefined;
  const draft=current?.exists?createCatalogReferenceDraft(current.data()):undefined;
  const category=draft?.categoriaLogistica??s.categoriaLogisticaSnapshot;
  const custom=id?(await tx.get(db.collection(productTariffRoot).doc(id))).data() as ProductTariffRevision|undefined:undefined;
  const tariff=activeProductTariff(custom,category);
  const applied=category?tariff?.tariff??config.tariffs?.[category]:undefined;
  for(const p of s.planesOfrecidos){
   const label='Opción '+(index+1)+' · '+p.cuotas+' cuotas';
   if(id&&(!draft||!draft.planesActivos[p.cuotas]||draft.categoriaLogistica!==s.categoriaLogisticaSnapshot)){
    warnings.push(label+' · referencia, categoría o habilitación pendiente de revisión');continue;
   }
   const results=[catalogEligibility(s.costoProveedorSnapshot,p.cuotas,s.factoresSnapshot[p.cuotas],applied,tariff?.extra.cents)];
   if(draft)results.push(catalogEligibility(Number(draft.costoProveedor),p.cuotas,draft.factoresPlanes[p.cuotas],applied,tariff?.extra.cents));
   const invalid=results.find(r=>r.status!=='POSITIVA'&&r.status!=='CERO');
   if(invalid)warnings.push(label+' · '+invalid.status);
  }
 }
 return warnings;
}

export async function persistReviewedBudget(db:Firestore,input:unknown,actor:string){
 const cmd=parseBudgetCommandV2(input);
 if(cmd.action!=='ISSUE'){
  const budget=await persistBudgetV2(db,input,actor);
  const warnings=await db.runTransaction(tx=>budgetEconomicWarnings(db,tx,budget)).catch(()=>['Tarifas pendientes de revisión']);
  return {budget,warnings};
 }
 // Bind the frozen persistence routine to this transaction. Its receipt, version
 // checks and writes execute under the same locks as the tariff and product reads.
 return db.runTransaction(async tx=>{
  const receipt=db.collection('presupuestos_v2').doc(cmd.budget.id).collection('commands').doc(cmd.commandId);
  if(!(await tx.get(receipt)).exists){
   const warnings=await budgetEconomicWarnings(db,tx,cmd.budget);
   if(warnings.length)throw new BudgetV2DomainError('Simulación administrativa. Revisá antes de emitir: '+warnings.join(' / '));
  }
  const bound=new Proxy(db,{get(target,key){
   if(key==='runTransaction')return (run:(transaction:Transaction)=>Promise<BudgetV2>)=>run(tx);
   const value=Reflect.get(target,key,target);
   return typeof value==='function'?value.bind(target):value;
  }});
  return {budget:await persistBudgetV2(bound,input,actor),warnings:[]};
 });
}
