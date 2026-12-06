import type {Firestore,Transaction} from 'firebase-admin/firestore';
import {catalogOfferSource} from './catalogOfferSource';
import {createCatalogReferenceDraft} from './catalogReferenceEditor';
import {activeProductTariff,isKanjiTariff,KANJI_TARIFF_PRODUCT_ID,type ProductTariffRevision} from './productTariff';
import {loopTariffsPath,parseLoopTariffConfiguration} from './loopServiceTariffsServer';
import {localEconomicEnvironment,productionKanjiTariffEnvironment,productTariffRoot} from './productTariffServer';
import {catalogEligibility} from './catalogPlanEligibility';
import {advertisingCalendar,simulateCatalogPlan} from './catalogEconomicSimulation';
import {modalPrice} from './loopContractDisclosure';
import {contractAmountCents} from './contractCommercialPreparation';
import {fiscalCashNet} from './catalogCashFiscal';
import {readOffer,todayArgentina,type OfferPlan,type OfferDetails} from './catalogOfferProjection';

interface CatalogOfferReview {
 source:string;
 economicStatus:Record<number,string>;
 minimumCoverage?:Record<number,{payment:number;shortfallCents:number}>;
 cashStatus:string;
 planStatus:Record<number,string>;
 offer?:OfferDetails;
 consultation?:boolean;
 privateApprovalAvailable?:boolean;
}

export async function reviewCatalogOffer(db:Firestore,tx:Transaction,id:string,raw:FirebaseFirestore.DocumentData,
 privatePreview=false,candidate?:FirebaseFirestore.DocumentData):Promise<CatalogOfferReview>{
 const head=productTariffRoot+'/'+id;
 const privateKanji=privatePreview&&id===KANJI_TARIFF_PRODUCT_ID;
 const approvalPath=privateKanji?'privatePreview':'current';
 const [general,particular,approval]=await Promise.all([loopTariffsPath,head,head+'/publicationReview/'+approvalPath].map(path=>tx.get(db.doc(path))));
 const draft=createCatalogReferenceDraft(raw),today=todayArgentina();
 let matched=privateKanji?(candidate??approval.data()):approval.data();
 if(!matched&&!privateKanji){
  const batch=(await tx.get(db.doc(productTariffRoot+'/_publicacion/publicationReview/lote'))).data();
  const item=batch?.items && Object.hasOwn(batch.items,id)?batch.items[id]:undefined;
  if(batch?.scope==='APPROVED_CATALOG_OFFER' && item?.source){
   matched={...batch.conditions,...item,scope:batch.scope,approvedBy:batch.approvedBy};
  }
 }
 const review=matched??{};
 const source=catalogOfferSource(id,draft,general.get('revision')??null,particular.get('revision')??null);
 const emulated=localEconomicEnvironment(db);
 const productionKanji=id===KANJI_TARIFF_PRODUCT_ID&&productionKanjiTariffEnvironment(db);
 const legacy=emulated && review?.scope==='EMULATOR_OFFER_REVIEW';
 const approved=review?.scope===(privateKanji?'KANJI_PRIVATE_PREVIEW':'APPROVED_CATALOG_OFFER') &&
   typeof review.approvedBy==='string' && !!review.approvedBy.trim();
 const reviewed=review?.source===source && (legacy||approved);
 const profileId=review?.fiscalProfileRevision;
 const profile=reviewed&&typeof profileId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(profileId)
   ? (await tx.get(db.doc('configuracion_general/catalogo_perfiles_fiscales/revisiones/'+profileId))).data() : undefined;
 const enabled=Object.entries(draft.planesActivos).filter(([n,active])=>active&&(!privateKanji||n==='8')).map(([n])=>Number(n));
 const economicStatus:Record<number,string>=Object.fromEntries(enabled.map(n=>[n,'DATOS INSUFICIENTES']));
 let cashStatus='Datos pendientes';
 const planStatus:Record<number,string>=Object.fromEntries(enabled.map(n=>[n,'Datos pendientes']));
 try{
  const config=parseLoopTariffConfiguration(general.data()),category=draft.categoriaLogistica;
  if(!category||!config.tariffs)return {source,economicStatus,cashStatus,planStatus};
  const saved=particular.data() as ProductTariffRevision|undefined;
  const useParticular=id===KANJI_TARIFF_PRODUCT_ID
    ? (emulated||productionKanji) && saved?.productId===id && isKanjiTariff(saved.category,saved.tariff,saved.extra.cents)
    : emulated;
  const override=useParticular?activeProductTariff(saved,category):undefined,tariff=override?.tariff??config.tariffs[category];
  const extra=override?.extra,other=extra?.cents??0,cashOther=extra?.appliesTo==='BOTH'?other:0;
  const capital=contractAmountCents(Number(draft.costoProveedor)),cash=modalPrice(capital,tariff,'cash',cashOther);
  const expired=reviewed&&(review.until<today || (useParticular && saved?.mode==='PARTICULAR' && saved.validUntil && saved.validUntil.slice(0,10)<=review.until));
  const legal=reviewed&&!expired&&[review.legalReference,review.territory,review.availability].every(x=>typeof x==='string'&&!!x.trim())&&review.from<=today&&review.until>=today;
  const net=reviewed?fiscalCashNet(cash,capital,review,profile,{supplier:draft.proveedor,productId:id,from:review.from,until:review.until}):undefined;
  const fiscal=net!==undefined;
  const cashBasis=legacy || (review?.cashAvailable===true && typeof review.cashReference==='string' && !!review.cashReference.trim());
  cashStatus=expired?'Oferta vencida':!legal?'Revisión jurídica pendiente':(!cashBasis||review.cashEnabled!==true)?'Modalidad no habilitada':!fiscal?'Revisión fiscal pendiente':'Completa';
  const plans:OfferPlan[]=[];
  const minimumCoverage:NonNullable<CatalogOfferReview['minimumCoverage']>={};
  let privateApprovalAvailable=false;
  for(const count of enabled){
   const eligibility=catalogEligibility(Number(draft.costoProveedor),count,draft.factoresPlanes[count],tariff,other);
   economicStatus[count]=eligibility.status;
   if(eligibility.minimum)minimumCoverage[count]={payment:eligibility.minimum.payment,shortfallCents:-eligibility.residual};
   if(privateKanji){
    privateApprovalAvailable=!!override&&'payment' in eligibility&&eligibility.payment===3890&&eligibility.status==='POSITIVA';
    if(!privateApprovalAvailable){planStatus[count]='Tarifa o cuota de la Kanji pendiente';continue;}
   }
   if(eligibility.status!=='POSITIVA'&&eligibility.status!=='CERO'){planStatus[count]=eligibility.status;continue;}
   if(!fiscal && !(approved && review.financedTaxException===true && typeof review.financedTaxReference==='string' && review.financedTaxReference.trim())){planStatus[count]='Revisión fiscal pendiente';continue;}
   const relative=review?.financialPolicy==='ACT365_ENTREGA_30D_V1';
   if(!legal||!cashBasis||(!relative&&!(legacy&&review.financialPolicy==='ACT365_ENTREGA_V1'))||typeof review.financialReference!=='string'||!review.financialReference.trim()||!Array.isArray(review.approvedPlans)||!review.approvedPlans.includes(count)){planStatus[count]=expired?'Oferta vencida':'Revisión jurídica pendiente';continue;}
   try{
    if(relative){
     const payment=contractAmountCents(eligibility.payment);
     const schedule=advertisingCalendar(cash.priceCents,Array<number>(count).fill(payment));
     plans.push({count,payment,total:eligibility.total,cftea:schedule.annualRate*100,calendar:'ENTREGA_30D',days:schedule.days,...(other?{extra:extra!.description}:{})});
     planStatus[count]='Completa';
     continue;
    }
    if(review.delivery<today||review.delivery<review.until||!Number.isInteger(review.dueDay)||review.dueDay<1||review.dueDay>31)throw Error();
    const sim=simulateCatalogPlan(draft,count,tariff,config.revision,review.delivery,review.dueDay,other,cashOther,extra?.description);
    plans.push({count,payment:sim.terms.contractInstallmentAmount*100,total:sim.breakdown.totalCents,cftea:sim.contractual*100,delivery:review.delivery,lastDue:sim.breakdown.originalFinalDate,dates:sim.breakdown.amortization.map(r=>r.dueDate),...(other?{extra:extra!.description}:{})});
    planStatus[count]='Completa';
   }catch{planStatus[count]='Error económico';}
  }
  const offer=legal?readOffer({cash:cash.priceCents,cashEnabled:cashStatus==='Completa',...(net!==undefined?{net}:{}),...(cashOther?{cashExtra:extra!.description}:{}),plans,territory:review.territory,availability:review.availability,from:review.from,until:review.until}):undefined;
  const consultation=!!(reviewed && approved && review.consultationOnly===true && !offer &&
    enabled.every(n=>economicStatus[n]==='NEGATIVA'));
  return {source,economicStatus,minimumCoverage,cashStatus,planStatus,consultation,privateApprovalAvailable,...(offer?{offer}:{})};
 }catch{return {source,economicStatus,cashStatus:'Error económico',planStatus:Object.fromEntries(enabled.map(n=>[n,'Error económico']))};}
}
