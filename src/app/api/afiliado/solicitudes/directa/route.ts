import {NextResponse} from 'next/server';
import {admin} from '@/lib/firebaseAdmin';
import {portalIdentity,activePortalAffiliate} from '@/lib/legacyPortalServer';
import {contractHeaders,contractJson} from '@/lib/contractV2Http';
import {budgetV2ExactObject} from '@/lib/budgetV2';
import {previewDirectRequest,createDirectRequest,directRequestStatus,revokeDirectRequest,renewDirectRequestLink,listAffiliateDirectRequests} from '@/lib/directRequestsServer';
export const runtime='nodejs';
async function identity(req:Request){const actor=await portalIdentity(req);await activePortalAffiliate(admin.firestore(),actor);return actor;}
export async function GET(req:Request){
 let actor;try{actor=await identity(req);}catch{return NextResponse.json({error:'Se requiere una cuenta activa de vendedor afiliado con correo verificado.'},{status:403,headers:contractHeaders});}
 try{if(new URL(req.url).search)throw Error();return NextResponse.json(await listAffiliateDirectRequests(admin.firestore(),actor),{headers:contractHeaders});}
 catch{return NextResponse.json({error:'No se pudieron consultar tus solicitudes.'},{status:503,headers:contractHeaders});}
}
export async function POST(req:Request){
 let actor;try{actor=await identity(req);}catch{return NextResponse.json({error:'Se requiere una cuenta activa de vendedor afiliado con correo verificado.'},{status:403,headers:contractHeaders});}
 try{
  const b=await contractJson(req) as Record<string,unknown>,db=admin.firestore();let result:unknown;
  if(b.action==='PREVIEW'){budgetV2ExactObject(b,['action','input']);const p=await previewDirectRequest(db,b.input,actor);result={fingerprint:p.fingerprint,view:p.view};}
  else if(b.action==='CREATE'){const r=await createDirectRequest(db,b,actor.uid,actor);result={id:r.id,requestId:r.requestId,secret:r.secret};}
  else if(b.action==='STATUS'){budgetV2ExactObject(b,['action','id']);result=await directRequestStatus(db,String(b.id),actor);}
  else if(b.action==='RENEW'){budgetV2ExactObject(b,['action','id','requestId','secret']);result=await renewDirectRequestLink(db,String(b.id),String(b.requestId),String(b.secret),actor.uid,actor);}
  else if(b.action==='REVOKE'){budgetV2ExactObject(b,['action','id','requestId']);result=await revokeDirectRequest(db,String(b.id),String(b.requestId),actor.uid,actor);}
  else throw Error();
  return NextResponse.json(result,{headers:contractHeaders});
 }catch{return NextResponse.json({error:'No se pudo completar la solicitud. Revisá el producto y el plan publicados, tu acceso y la vigencia del enlace. Si persiste, consultá a Administración. No crees otra solicitud para reintentar.'},{status:409,headers:contractHeaders});}
}
