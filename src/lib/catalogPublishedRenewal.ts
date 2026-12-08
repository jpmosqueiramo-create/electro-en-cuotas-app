import {readOffer,todayArgentina} from "./catalogOfferProjection";
import {parsePublicCatalogReference} from "./publicCatalogContract";
import {contractValueHash} from "./contractIntegrityV2";
import {modalPrice} from "./loopContractDisclosure";
import type {LoopTariff} from "./loopServiceTariffs";
import {calendarDate} from "./contractV2";

type Doc = FirebaseFirestore.DocumentData;
export function evaluatePublishedRenewal(id:string,raw:Doc|undefined,until:string,
  economics:{capital:number;tariff?:LoopTariff;extra:number;cashExtra:number;error?:string},today=todayArgentina()) {
  const name=String(raw?.nombre??id);
  const blocked=(reason:string)=>({id,name,status:"review" as const,reason});
  if(calendarDate(until)<today) throw Error("La fecha elegida ya pasó.");
  if(!raw || !parsePublicCatalogReference(id,raw,true,today)) return blocked("Revisá los datos de la ficha en Editar referencia.");
  const current=raw.offer,next=raw.nextOffer;
  if(!current) return blocked("Falta la oferta inicial con precio y vigencia. Preparala desde la vista previa de publicación.");
  if(typeof current.territory!=="string" || !current.territory.trim() || typeof current.availability!=="string" || !current.availability.trim())
    return blocked("Falta cobertura o disponibilidad. Revisá las condiciones comerciales de la oferta.");
  if(!readOffer(current,current.from)) return blocked("Revisá precio de contado, fechas y modalidades de la última oferta en la ficha.");
  if(next!==undefined && (!next || !readOffer(next,next.from) || next.from<=current.until))
    return blocked("Vigencias superpuestas o inválidas. Revisá la oferta programada.");
  if(next && next.from>today && next.from<=until && current.until<until)
    return blocked("Hay otra oferta programada dentro del período elegido. Revisá Próxima vigencia.");
  const slot=next && next.from<=today ? "nextOffer" : "offer";
  const previous=raw[slot];
  if(previous.from>today) return blocked("La oferta aún no comenzó. Revisá su vigencia.");
  if(!previous.territory?.trim() || !previous.availability?.trim()) return blocked("Completá cobertura y disponibilidad en las condiciones comerciales.");
  if(economics.error || !economics.tariff) return blocked(economics.error??"Revisá la tarifa de servicios de la categoría.");
  const cash=modalPrice(economics.capital,economics.tariff,"cash",economics.cashExtra);
  if(cash.priceCents!==previous.cash) return blocked("El contado publicado difiere del costo y la tarifa aplicables. Revisá Liquidación económica y financiera.");
  const floor=modalPrice(economics.capital,economics.tariff,"installments",economics.extra).priceCents;
  const plans=previous.plans.filter((p:Doc)=>!Array.isArray(raw.enabledPlanCounts)||raw.enabledPlanCounts.includes(p?.count));
  for(const plan of plans) {
    if(!plan || plan.total<floor) return blocked(`El plan de ${plan?.count??"?"} cuotas no cubre producto y servicios. Revisá el factor en Editar referencia.`);
  }
  if(!plans.length&&!previous.cashEnabled) return blocked("No quedan modalidades publicadas activas. Revisá los planes en el administrador.");
  const end=previous.until>=until ? previous.until : until;
  const candidate={...previous,plans,from:previous.until<today?today:previous.from,until:end};
  const checked=readOffer(candidate,until,true);
  if(!checked || checked.plans.length!==plans.length || checked.plans.some((p,i)=>Math.abs(p.cftea-plans[i].cftea)>0.01 || !Number.isFinite(plans[i].cftea)))
    return blocked("Calendario, importes o CFTEA incompatibles con la vigencia. Revisá las condiciones del plan en la ficha.");
  if(previous.until>=until) return {id,name,status:"current" as const,reason:"Ya cubre la fecha elegida."};
  const source=contractValueHash({id,slot,current,next:next??null,enabled:raw.enabledPlanCounts??null,candidate,today});
  return {id,name,status:"ready" as const,reason:"",source,patch:{[slot]:candidate}};
}
