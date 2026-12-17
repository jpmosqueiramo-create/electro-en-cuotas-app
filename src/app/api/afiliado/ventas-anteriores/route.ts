import {isHistoricalShareOriginAllowed} from '@/lib/historicalShareOrigin';
import {NextResponse} from 'next/server';
import {admin} from '@/lib/firebaseAdmin';
import {portalIdentity} from '@/lib/legacyPortalServer';
import {contractHeaders,contractJson} from '@/lib/contractV2Http';
import {addHistoricalComment,historicalComments,readHistoricalShare} from '@/lib/historicalSalesSharingServer';
export const runtime='nodejs';
const denied=()=>NextResponse.json({error:'Seguimiento no disponible. Verificá tu cuenta de vendedor afiliado y la vigencia del enlace.'},{status:403,headers:contractHeaders});
export async function GET(req:Request){
 try{
  const actor=await portalIdentity(req),p=new URL(req.url).searchParams;
  if([...p.keys()].some(k=>!['shareId','saleId','cursor','offset'].includes(k))||!p.get('shareId')||(p.has('saleId')&&p.has('offset'))||(!p.has('saleId')&&p.has('cursor')))return denied();
  const id=p.get('shareId')!;
  const result=p.get('saleId')?await historicalComments(admin.firestore(),p.get('saleId')!,p.get('cursor'),{shareId:id,actor}):await readHistoricalShare(admin.firestore(),id,actor,Number(p.get('offset')??0));
  return NextResponse.json(result,{headers:contractHeaders});
 }catch{return denied();}
}
export async function POST(req:Request){
 if(!isHistoricalShareOriginAllowed(req))return denied();
 try{
  const actor=await portalIdentity(req);
  return NextResponse.json(await addHistoricalComment(admin.firestore(),await contractJson(req),actor),{headers:contractHeaders});
 }catch{return NextResponse.json({error:'No se pudo confirmar el comentario. Reintentá con el mismo texto; si el enlace venció o la venta cambió de vendedor, consultá a Administración.'},{status:403,headers:contractHeaders});}
}
