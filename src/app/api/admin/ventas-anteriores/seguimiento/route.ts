import {isHistoricalShareOriginAllowed} from '@/lib/historicalShareOrigin';
import {NextResponse} from 'next/server';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {admin} from '@/lib/firebaseAdmin';
import {historicalJson} from '@/lib/historicalSalesHttp';
import {contractHeaders} from '@/lib/contractV2Http';
import {HistoricalSaleError,historicalObject} from '@/lib/historicalSales';
import {addHistoricalAdminComment,createHistoricalGuestShare,createHistoricalShare,historicalComments,listHistoricalShares,revokeHistoricalShare} from '@/lib/historicalSalesSharingServer';
export const runtime='nodejs';
async function authorize(req:Request){
 const auth=await verifyAdminAuth(req);
 if(!auth.authorized)return {response:auth.errorResponse!};
 const user=await admin.auth().getUser(auth.uid!).catch(()=>null);
 if(!user?.emailVerified)return {response:NextResponse.json({error:'Verificá tu correo administrativo.'},{status:403,headers:contractHeaders})};
 return {uid:auth.uid!};
}
export async function GET(req:Request){
 const auth=await authorize(req);if(auth.response)return auth.response;
 try{
  const p=new URL(req.url).searchParams;
  if([...p.keys()].some(k=>!['vendorId','saleId','cursor'].includes(k))||Boolean(p.get('saleId'))===Boolean(p.get('vendorId')))throw Error();
  const result=p.get('saleId')?await historicalComments(admin.firestore(),p.get('saleId')!,p.get('cursor')):await listHistoricalShares(admin.firestore(),p.get('vendorId')!,p.get('cursor'));
  return NextResponse.json(result,{headers:contractHeaders});
 }catch{return NextResponse.json({error:'No se pudo consultar el seguimiento.'},{status:400,headers:contractHeaders});}
}
export async function POST(req:Request){
 const auth=await authorize(req);if(auth.response)return auth.response;
 if(!isHistoricalShareOriginAllowed(req))return NextResponse.json({error:'Origen no permitido.'},{status:403,headers:contractHeaders});
 try{
  const body=await historicalJson(req) as Record<string,unknown>;
  const result=body?.action==='ADMIN_COMMENT'?await addHistoricalAdminComment(admin.firestore(),body,auth.uid):body?.action==='REVOKE'?await (async()=>{const o=historicalObject(body,['action','id']);return revokeHistoricalShare(admin.firestore(),String(o.id),auth.uid);})():body?.action==='CREATE_LINK'||body?.action==='RENEW_LINK'?await createHistoricalGuestShare(admin.firestore(),body,auth.uid):await createHistoricalShare(admin.firestore(),body,auth.uid);
  return NextResponse.json(result,{headers:contractHeaders});
 }catch(e){return NextResponse.json({error:e instanceof HistoricalSaleError?e.message:'No se pudo guardar el seguimiento. Reintentá.'},{status:409,headers:contractHeaders});}
}
