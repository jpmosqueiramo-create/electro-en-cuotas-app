import {admin} from '@/lib/firebaseAdmin';
import {boundedBody} from '@/lib/boundedRequestBody';
import {getBudgetDocumentationBucket} from '@/lib/budgetDocumentationStorage';
import {MAX_ATTACHMENT_SIZE_BYTES} from '@/lib/budgetAcceptanceV2';
import {isPublicSolicitudOriginAllowed} from '@/lib/publicSolicitudOrigin';
import {IntakeError,exactIntake} from '@/lib/independentNoteIntake';
import {publicIntakeStatus,submitNoteIntake,uploadNoteIntake} from '@/lib/independentNoteIntakeServer';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
export async function POST(req:Request,ctx:{params:Promise<{id:string}>}){try{
 if(req.headers.get('sec-fetch-site')==='cross-site'||!req.headers.get('origin')||!isPublicSolicitudOriginAllowed(req.headers.get('origin')))throw new IntakeError('Origen no permitido.',403);
 const {id}=await ctx.params,token=req.headers.get('x-intake-token')??'',db=admin.firestore();const state=await publicIntakeStatus(db,id,token);
 if(req.headers.has('x-document-type')){const bytes=await boundedBody(req,MAX_ATTACHMENT_SIZE_BYTES);return Response.json(await uploadNoteIntake(db,await getBudgetDocumentationBucket(),id,token,req.headers.get('x-document-type'),req.headers.get('content-type')??'',bytes),{headers});}
 const body=exactIntake(JSON.parse((await boundedBody(req,4096)).toString()),['action','personal','confirmed']);
 if(body.action==='STATUS'&&Object.keys(body).length===1)return Response.json(state,{headers});
 if(body.action!=='SUBMIT'||body.confirmed!==true)throw new IntakeError('Confirmá el envío de datos.');
 return Response.json(await submitNoteIntake(db,id,token,body.personal),{headers});
 }catch(e){return Response.json({error:e instanceof IntakeError?e.message:'No se pudo completar la carga. Revisá el archivo y reintentá.'},{status:e instanceof IntakeError?e.status:400,headers});}}
