import {NextResponse} from 'next/server';
import {admin} from '@/lib/firebaseAdmin';
import {portalIdentity} from '@/lib/legacyPortalServer';
import {contractHeaders,contractJson} from '@/lib/contractV2Http';
import {isHistoricalShareOriginAllowed} from '@/lib/historicalShareOrigin';
import {ownHistoricalSales,historicalComments,addOwnHistoricalComment} from '@/lib/historicalSalesSharingServer';
export const runtime='nodejs';
const denied=()=>NextResponse.json({error:'Ventas anteriores no disponibles. Verificá tu cuenta y la asignación con Administración.'},{status:403,headers:contractHeaders});
export async function GET(req:Request){
 try{
  const actor=await portalIdentity(req),p=new URL(req.url).searchParams;
  if([...p.keys()].some(k=>!['saleId','saleCursor','cursor','paymentCursor','paymentRevision'].includes(k)||p.getAll(k).length!==1)||
   (p.has('saleId')&&p.has('saleCursor'))||(!p.has('saleId')&&(p.has('cursor')||p.has('paymentCursor')||p.has('paymentRevision')))||
   (p.has('cursor')&&p.has('paymentCursor'))||(p.has('paymentCursor')!==p.has('paymentRevision')))return denied();
  const result=p.has('saleId')?await historicalComments(admin.firestore(),p.get('saleId')!,p.get('cursor'),{affiliate:actor},p.get('paymentCursor'),p.has('paymentRevision')?Number(p.get('paymentRevision')):null):await ownHistoricalSales(admin.firestore(),actor,p.get('saleCursor'));
  return NextResponse.json(result,{headers:contractHeaders});
 }catch{return denied();}
}
export async function POST(req:Request){
 if(!isHistoricalShareOriginAllowed(req))return denied();
 try{const actor=await portalIdentity(req);return NextResponse.json(await addOwnHistoricalComment(admin.firestore(),await contractJson(req),actor),{headers:contractHeaders});}catch{return denied();}
}
