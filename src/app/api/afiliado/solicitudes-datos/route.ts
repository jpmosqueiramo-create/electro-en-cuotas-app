import {admin} from '@/lib/firebaseAdmin';
import {portalIdentity,activePortalAffiliate} from '@/lib/legacyPortalServer';
import {boundedBody} from '@/lib/boundedRequestBody';
import {exactIntake,IntakeError} from '@/lib/independentNoteIntake';
import {createNoteIntake,listAffiliateNoteIntakes} from '@/lib/independentNoteIntakeServer';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
export async function POST(req:Request){
 let actor;try{actor=await portalIdentity(req);await activePortalAffiliate(admin.firestore(),actor);}catch{return Response.json({error:'Se requiere una cuenta activa de vendedor afiliado con correo verificado.'},{status:403,headers});}
 try{
  const raw=JSON.parse((await boundedBody(req,4096)).toString()),c=exactIntake(raw,raw?.action==='CREATE'?['action','id','token']:['action','cursor']);
  if(c.action==='LIST')return Response.json(await listAffiliateNoteIntakes(admin.firestore(),actor,c.cursor??null),{headers});
  if(c.action!=='CREATE')throw new IntakeError('Operación no permitida.');
  const s=await createNoteIntake(admin.firestore(),c.id,c.token,actor.uid,actor);
  return Response.json({id:s.id,status:s.status,expired:s.expired,expiresAt:s.expiresAt},{headers});
 }catch(e){return Response.json({error:e instanceof IntakeError?e.message:'No se pudo completar la solicitud.'},{status:e instanceof IntakeError?e.status:400,headers});}
}
