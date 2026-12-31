import type {CatalogHighlights} from "./catalogHighlights";
import type {CatalogReferencePublic} from './catalogReference';
import {datedRate} from './loopContractDisclosure';
interface PlanAmounts {count:number;payment:number;total:number;cftea:number;extra?:string}
export type OfferPlan = PlanAmounts & (
 {calendar:'ENTREGA_30D';days:number[]} |
 {calendar?:undefined;delivery:string;lastDue:string;dates:string[]}
);
export interface OfferDetails {cash:number;cashEnabled:boolean;net?:number;cashExtra?:string;plans:OfferPlan[];from:string;until:string;territory:string;availability:string}
export type PublicOfferReference=CatalogReferencePublic & CatalogHighlights & {storePrices?:import("./storePrices").StorePrices;offer?:OfferDetails;estimatedPlanCounts?:number[];tipoProducto?:string};
const cents=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const date=(s:unknown):s is string=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function todayArgentina(at=new Date()){return at.toLocaleDateString('en-CA',{timeZone:'America/Argentina/Buenos_Aires'});}
export function readOffer(input:unknown,today=todayArgentina(),recalculate=false):OfferDetails|undefined{
 if(!input||typeof input!=='object')return;
 const v=input as OfferDetails;
 if(!date(v.from)||!date(v.until)||v.from>today||v.until<today||!v.territory||typeof v.territory!=='string'||typeof v.availability!=='string'||!v.availability.trim()||!cents(v.cash)||v.cash<=0||typeof v.cashEnabled!=='boolean'||!Array.isArray(v.plans))return;
 if(v.cashEnabled&&(!cents(v.net)||v.net>v.cash))return;
 const plans:OfferPlan[]=[];
 for(const p of v.plans){
  if(!p||!Number.isInteger(p.count)||p.count<1||p.count>18||plans.some(plan=>plan.count===p.count)||!cents(p.payment)||!p.payment||!cents(p.total)||p.total!==p.count*p.payment||p.total<v.cash)continue;
  const amounts={count:p.count,payment:p.payment,total:p.total,cftea:p.cftea,...(typeof p.extra==='string'&&p.extra?{extra:p.extra}:{})};
  let plan: OfferPlan;
  let times: number[];
  if(p.calendar==='ENTREGA_30D'){
   if(!Array.isArray(p.days)||p.days.length!==p.count||!p.days.every((d,i)=>d===i*30))continue;
   plan={...amounts,calendar:p.calendar,days:[...p.days]};
   times=p.days.map(day=>day*86_400_000);
  }else{
   if(p.calendar!==undefined||!date(p.delivery)||!date(p.lastDue)||p.delivery<today||p.lastDue<p.delivery||!Array.isArray(p.dates)||p.dates.length!==p.count||p.dates[0]!==p.delivery||p.dates.at(-1)!==p.lastDue||p.dates.some((d,i)=>!date(d)||(i>0&&p.dates[i-1]>=d)))continue;
   plan={...amounts,delivery:p.delivery,lastDue:p.lastDue,dates:[...p.dates]};
   times=p.dates.map(day=>Date.parse(day));
  }
  if(recalculate){
   try{
    plan.cftea=datedRate(v.cash,times[0],times,times.map(()=>plan.payment))*100;
   }catch{continue;}
  }
  if(Number.isFinite(plan.cftea)&&plan.cftea>=0)plans.push(plan);
 }
 if(!v.cashEnabled&&!plans.length)return;
 return {cash:v.cash,cashEnabled:v.cashEnabled,...(v.cashEnabled?{net:v.net}:{}),...(v.cashEnabled&&typeof v.cashExtra==='string'?{cashExtra:v.cashExtra}:{}),plans,from:v.from,until:v.until,territory:v.territory,availability:v.availability};
}


export function readScheduledOffer(current:unknown,next:unknown,today:string):OfferDetails|undefined {
 const until=(current as Partial<OfferDetails>|null)?.until;
 const nextFrom=(next as Partial<OfferDetails>|null)?.from;
 if(!date(until)||!date(nextFrom)||nextFrom<=until)return readOffer(current,today);
 return today>=nextFrom ? readOffer(next,today,true) : readOffer(current,today,true);
}
