import {admin} from '@/lib/firebaseAdmin';
import {contractHeaders as headers} from '@/lib/contractV2Http';
import {inspectDocumentLink,receiveClientFile} from '@/lib/clientDocumentUpload';
import {getBudgetDocumentationBucket} from '@/lib/budgetDocumentationStorage';
import {boundedBody} from '@/lib/boundedRequestBody';
import {MAX_ATTACHMENT_SIZE_BYTES,documentType} from '@/lib/budgetAcceptanceV2';
import {isPublicSolicitudOriginAllowed} from '@/lib/publicSolicitudOrigin';
async function handle(req:Request,ctx:{params:Promise<{budgetId:string;version:string}>}){
  const origin=req.headers.get('origin');
  try{
    if(!isPublicSolicitudOriginAllowed(origin)||req.headers.get('sec-fetch-site')==='cross-site'||(req.method==='POST'&&!origin))throw Error();
    const db=admin.firestore(),{budgetId,version}=await ctx.params,v=Number(version),secret=req.headers.get('x-document-token')??'';
    const state=await db.runTransaction(tx=>inspectDocumentLink(db,tx,budgetId,v,secret));
    if(req.method==='GET')return Response.json({types:state.types},{headers});
    const type=documentType(req.headers.get('x-document-type'));
    if(!state.types.includes(type)&&!state.received[type])throw Error();
    const bytes=await boundedBody(req,MAX_ATTACHMENT_SIZE_BYTES);
    await receiveClientFile(db,await getBudgetDocumentationBucket(),budgetId,v,secret,type,decodeURIComponent(req.headers.get('x-file-name')??'documento'),req.headers.get('content-type')??'',bytes);
    return Response.json({received:true},{headers});
  }catch{return Response.json({error:req.method==='GET'?'Enlace vencido o reemplazado. Pedí uno nuevo.':'No se pudo guardar. Revisá el archivo y actualizá los pendientes.'},{status:400,headers});}
}
export const POST=handle,GET=handle;
