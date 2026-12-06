import {admin} from '@/lib/firebaseAdmin';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {contractJson,contractHeaders} from '@/lib/contractV2Http';
import {finalAcceptance} from '@/lib/finalAcceptanceServer';
export async function POST(req:Request){
 try{
  const body=await contractJson(req) as Record<string,unknown>;
  const action=body.action;
  if(action!=='prepare'&&action!=='sent'&&action!=='read'&&action!=='accept')throw Error('Acción inválida.');
  let actor:string|undefined;
  if(action==='prepare'||action==='sent'){
   const auth=await verifyAdminAuth(req);if(!auth.authorized)return auth.errorResponse!;
   actor=auth.uid;
  }
  const result=await finalAcceptance(admin.firestore(),String(body.id),Number(body.version),String(body.command),String(body.secret),action,actor,typeof body.text==='string'?body.text:undefined);
  return Response.json(result,{headers:contractHeaders});
 }catch{return Response.json({error:'No se pudo continuar. Verificá que el enlace esté vigente, el envío esté confirmado y el texto coincida.'},{status:409,headers:contractHeaders});}
}
