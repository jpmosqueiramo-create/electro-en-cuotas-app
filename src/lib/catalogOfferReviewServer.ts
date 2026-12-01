import type {Firestore,Transaction} from 'firebase-admin/firestore';
import {contractValueHash} from './contractIntegrityV2';
import {createCatalogReferenceDraft} from './catalogReferenceEditor';
import {activeProductTariff,type ProductTariffRevision} from './productTariff';
import {loopTariffsPath,parseLoopTariffConfiguration} from './loopServiceTariffsServer';
import {productTariffRoot} from './productTariffServer';
import {catalogEligibility} from './catalogPlanEligibility';
import {simulateCatalogPlan} from './catalogEconomicSimulation';
import {modalPrice} from './loopContractDisclosure';
import {contractAmountCents} from './contractCommercialPreparation';
import {readOffer,todayArgentina,type OfferPlan} from './catalogOfferProjection';

export async function reviewCatalogOffer(db:Pick<Firestore,'doc'>,tx:Transaction,id:string,raw:FirebaseFirestore.DocumentData){
 const head=productTariffRoot+'/'+id;
 const [general,particular,approval]=await Promise.all([loopTariffsPath,head,head+'/publicationReview/current'].map(path=>tx.get(db.doc(path))));
 const draft=createCatalogReferenceDraft(raw),review=approval.data(),today=todayArgentina();
 const source=contractValueHash({id,draft,revision:general.get('revision')??null,override:particular.get('revision')??null});
 const reviewed=review?.source===source && review?.scope==='EMULATOR_OFFER_REVIEW';
 const enabled=Object.entries(draft.planesActivos).filter(([,active])=>active).map(([n])=>Number(n));
 const economicStatus:Record<number,string>=Object.fromEntries(enabled.map(n=>[n,'DATOS INSUFICIENTES']));
 let cashStatus='Datos pendientes';
 const planStatus:Record<number,string>=Object.fromEntries(enabled.map(n=>[n,'Datos pendientes']));
 try{
  const config=parseLoopTariffConfiguration(general.data()),category=draft.categoriaLogistica;
  if(!category||!config.tariffs)return {source,economicStatus,cashStatus,planStatus};
  const override=activeProductTariff(particular.data() as ProductTariffRevision|undefined,category),tariff=override?.tariff??config.tariffs[category];
  const extra=override?.extra,other=extra?.cents??0,cashOther=extra?.appliesTo==='BOTH'?other:0;
  const capital=contractAmountCents(Number(draft.costoProveedor)),cash=modalPrice(capital,tariff,'cash',cashOther);
  const expired=reviewed&&(review.until<today || (particular.get('mode')==='PARTICULAR' && particular.get('validUntil') && particular.get('validUntil').slice(0,10)<=review.until));
  const legal=reviewed&&!expired&&review.legalReference&&review.territory&&review.availability&&review.from<=today&&review.until>=today;
  const fiscal=reviewed&&review.fiscalReference&&review.supplierInvoice&&Number.isSafeInteger(review.supplierIndirectTaxCents)&&review.supplierIndirectTaxCents>=0&&review.supplierIndirectTaxCents<=capital&&Number.isSafeInteger(review.otherServiceTaxesCents)&&review.otherServiceTaxesCents>=0&&review.otherServiceTaxesCents<=cash.services.reduce((sum,r)=>sum+r.netCents,0);
  const net=fiscal?cash.priceCents-review.supplierIndirectTaxCents-review.otherServiceTaxesCents-cash.services.reduce((sum,r)=>sum+r.vatCents,0):undefined;
  cashStatus=expired?'Oferta vencida':!legal?'Revisión jurídica pendiente':!review.cashEnabled?'Modalidad no habilitada':!fiscal?'Revisión fiscal pendiente':'Completa';
  const plans:OfferPlan[]=[];
  for(const count of enabled){
   const eligibility=catalogEligibility(Number(draft.costoProveedor),count,draft.factoresPlanes[count],tariff,other);
   economicStatus[count]=eligibility.status;
   if(eligibility.status!=='POSITIVA'&&eligibility.status!=='CERO'){planStatus[count]=eligibility.status;continue;}
   if(!fiscal){planStatus[count]='Revisión fiscal pendiente';continue;}
   if(!legal||review.financialPolicy!=='ACT365_ENTREGA_V1'||!review.financialReference||!review.approvedPlans?.includes(count)){planStatus[count]=expired?'Oferta vencida':'Revisión jurídica pendiente';continue;}
   try{
    if(review.delivery<today||review.delivery<review.until||!Number.isInteger(review.dueDay)||review.dueDay<1||review.dueDay>31)throw Error();
    const sim=simulateCatalogPlan(draft,count,tariff,config.revision,review.delivery,review.dueDay,other,cashOther,extra?.description);
    plans.push({count,payment:sim.terms.contractInstallmentAmount*100,total:sim.breakdown.totalCents,cftea:sim.contractual*100,delivery:review.delivery,lastDue:sim.breakdown.originalFinalDate,dates:sim.breakdown.amortization.map(r=>r.dueDate),...(other?{extra:extra!.description}:{})});
    planStatus[count]='Completa';
   }catch{planStatus[count]='Error económico';}
  }
  const offer=legal?readOffer({cash:cash.priceCents,cashEnabled:cashStatus==='Completa',...(net!==undefined?{net}:{}),...(cashOther?{cashExtra:extra!.description}:{}),plans,territory:review.territory,availability:review.availability,from:review.from,until:review.until}):undefined;
  return {source,economicStatus,cashStatus,planStatus,...(offer?{offer}:{})};
 }catch{return {source,economicStatus,cashStatus:'Error económico',planStatus:Object.fromEntries(enabled.map(n=>[n,'Error económico']))};}
}
