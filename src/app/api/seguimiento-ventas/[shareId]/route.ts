import {isHistoricalShareOriginAllowed} from '@/lib/historicalShareOrigin';
import {NextResponse} from 'next/server';
import {admin} from '@/lib/firebaseAdmin';
import {contractHeaders,contractJson} from '@/lib/contractV2Http';
import {historicalObject} from '@/lib/historicalSales';
import {HistoricalGuestLimitError,historicalGuestToken} from '@/lib/historicalSalesGuestServer';
import {addHistoricalComment,historicalComments,readHistoricalShare,shareId} from '@/lib/historicalSalesSharingServer';
export const runtime='nodejs';
type Context={params:Promise<{shareId:string}>};
const cookieName='ch_historical_link';
function path(id:string){return '/api/seguimiento-ventas/'+id;}
function cookie(req:Request){
 const values=(req.headers.get('cookie')??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(cookieName+'='));
 if(values.length!==1)throw Error('DENIED');
 return historicalGuestToken(values[0].slice(cookieName.length+1));
}
function failure(error:unknown){
 if(error instanceof HistoricalGuestLimitError)return NextResponse.json({error:'Alcanzaste el límite de uso de este enlace. Esperá un minuto y reintentá.'},{status:429,headers:{...contractHeaders,'Retry-After':'60'}});
 const response=NextResponse.json({error:'Enlace no disponible, vencido o revocado. Pedí un enlace nuevo a Administración.'},{status:403,headers:contractHeaders});
 return response;
}
export async function GET(req:Request,ctx:Context){
 let id:string|undefined;
 try{
  id=shareId((await ctx.params).shareId);
  if(req.headers.get('sec-fetch-site')==='cross-site')throw Error('DENIED');
  const principal={guestToken:cookie(req)},p=new URL(req.url).searchParams;
  if([...p.keys()].some(k=>!['saleId','cursor','offset','paymentCursor','paymentRevision'].includes(k))||(p.has('saleId')&&p.has('offset'))||(!p.has('saleId')&&(p.has('cursor')||p.has('paymentCursor')||p.has('paymentRevision')))||(p.has('cursor')&&p.has('paymentCursor'))||(p.has('paymentCursor')!==p.has('paymentRevision')))throw Error('DENIED');
  const result=p.get('saleId')?await historicalComments(admin.firestore(),p.get('saleId')!,p.get('cursor'),{shareId:id,actor:principal},p.get('paymentCursor'),p.has('paymentRevision')?Number(p.get('paymentRevision')):null):await readHistoricalShare(admin.firestore(),id,principal,Number(p.get('offset')??0));
  return NextResponse.json(result,{headers:contractHeaders});
 }catch(e){return failure(e);}
}
export async function POST(req:Request,ctx:Context){
 let id:string|undefined;
 try{
  id=shareId((await ctx.params).shareId);
  if(!isHistoricalShareOriginAllowed(req))throw Error('DENIED');
  const raw=await contractJson(req);
  if(raw&&typeof raw==='object'&&(raw as {action?:unknown}).action==='OPEN'){
   const o=historicalObject(raw,['action','accessToken']);
   const token=historicalGuestToken(o.accessToken);
   const result=await readHistoricalShare(admin.firestore(),id,{guestToken:token});
   const response=NextResponse.json(result,{headers:contractHeaders});
   response.cookies.set(cookieName,token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:path(id),maxAge:Math.max(0,Math.floor((Date.parse(result.expiresAt)-Date.now())/1000))});
   return response;
  }
  const o=historicalObject(raw,['action','saleId','commandId','text']);
  if(o.action!=='COMMENT')throw Error('DENIED');
  const result=await addHistoricalComment(admin.firestore(),{shareId:id,saleId:o.saleId,commandId:o.commandId,text:o.text},{guestToken:cookie(req)});
  return NextResponse.json(result,{headers:contractHeaders});
 }catch(e){return failure(e);}
}
