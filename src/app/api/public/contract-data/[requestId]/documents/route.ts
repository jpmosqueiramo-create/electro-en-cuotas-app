import {admin} from '@/lib/firebaseAdmin';
import {contractHeaders as headers} from '@/lib/contractV2Http';
import {intakeDocuments,uploadIntakeDocument} from '@/lib/intakeDocuments';
import {getBudgetDocumentationBucket} from '@/lib/budgetDocumentationStorage';
import {boundedBody} from '@/lib/boundedRequestBody';
import {MAX_ATTACHMENT_SIZE_BYTES,documentType} from '@/lib/budgetAcceptanceV2';
import {isPublicSolicitudOriginAllowed} from '@/lib/publicSolicitudOrigin';

async function handle(req:Request,ctx:{params:Promise<{requestId:string}>}){
  try{
    const origin=req.headers.get('origin');
    if(req.headers.get('sec-fetch-site')==='cross-site'||!isPublicSolicitudOriginAllowed(origin)||(req.method==='POST'&&!origin))throw Error();
    const db=admin.firestore(),{requestId}=await ctx.params,token=req.headers.get('x-document-token')??'';
    const state=await db.runTransaction(tx=>intakeDocuments(db,tx,requestId,token));
    if(req.method==='GET')return Response.json({types:state.types,mandateNumber:state.mandateNumber,expiresAt:state.expiresAt},{headers});
    const type=documentType(req.headers.get('x-document-type'));
    if(!state.types.includes(type)&&!state.received[type])throw Error();
    const bytes=await boundedBody(req,MAX_ATTACHMENT_SIZE_BYTES);
    await uploadIntakeDocument(db,await getBudgetDocumentationBucket(),requestId,token,type,decodeURIComponent(req.headers.get('x-file-name')??'documento'),req.headers.get('content-type')??'',bytes);
    return Response.json({received:true},{headers});
  }catch{return Response.json({error:'No se pudo completar la consulta o la carga. Revisá el archivo y la vigencia del enlace.'},{status:400,headers});}
}
export const GET=handle,POST=handle;
