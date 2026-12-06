import {admin} from '@/lib/firebaseAdmin';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {contractJson,contractHeaders} from '@/lib/contractV2Http';
import {transportAuthorization} from '@/lib/transportAuthorizationServer';
export async function POST(req:Request){
 try{
  const b=await contractJson(req) as Record<string,unknown>,action=b.action;
  if(action!=='status'&&action!=='invite'&&action!=='authorize'&&action!=='correction'&&action!=='read')throw Error();
  let actor:string|undefined;
  if(action==='invite'||action==='status'){const auth=await verifyAdminAuth(req);if(!auth.authorized)return auth.errorResponse!;actor=auth.uid;}
  const result=await transportAuthorization(admin.firestore(),String(b.id),Number(b.version),action,{actor,secret:String(b.secret??''),command:String(b.command??''),digest:String(b.digest??''),destination:typeof b.destination==='string'?b.destination:undefined});
  return Response.json(result,{headers:contractHeaders});
 }catch{return Response.json({error:'No se pudo registrar o consultar el traslado. Verificá los datos y el enlace vigente.'},{status:409,headers:contractHeaders});}
}
