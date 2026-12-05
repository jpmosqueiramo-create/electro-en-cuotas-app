import {verifyAdminAuth} from '@/lib/adminAuth';
import {admin} from '@/lib/firebaseAdmin';
import {createDocumentLink} from '@/lib/clientDocumentUpload';
import {contractHeaders as headers} from '@/lib/contractV2Http';
export async function POST(req:Request,ctx:{params:Promise<{budgetId:string;version:string}>}){
  const auth=await verifyAdminAuth(req);
  if(!auth.authorized)return auth.errorResponse!;
  const {budgetId,version}=await ctx.params;
  try{return Response.json(await createDocumentLink(admin.firestore(),budgetId,Number(version),auth.uid!),{headers});}
  catch(error){const message=error instanceof Error?error.message:'';
    return Response.json({error:/^(Primero revisá|Revisá la identidad|No hay documentación)/.test(message)?message:'No se pudo preparar el enlace para esta solicitud.'},{status:409,headers});}
}
