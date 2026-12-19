import {NextResponse} from 'next/server';
import {admin} from '@/lib/firebaseAdmin';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {contractHeaders,contractJson} from '@/lib/contractV2Http';
import {budgetV2SafeErrorMessage} from '@/lib/budgetV2';
import {createDirectRequest,previewDirectRequest,directRequestStatus,revokeDirectRequest,renewDirectRequestLink} from '@/lib/directRequestsServer';
export const runtime='nodejs';
export async function POST(req:Request){
 const auth=await verifyAdminAuth(req);if(!auth.authorized)return auth.errorResponse!;
 try{
  const body=await contractJson(req) as Record<string,unknown>,db=admin.firestore();let result:unknown;
  if(body.action==='PREVIEW'){const p=await previewDirectRequest(db,body.input);result={fingerprint:p.fingerprint,view:p.view};}
  else if(body.action==='CREATE')result=await createDirectRequest(db,body,auth.uid!);
  else if(body.action==='STATUS')result=await directRequestStatus(db,String(body.id));
  else if(body.action==='RENEW')result=await renewDirectRequestLink(db,String(body.id),String(body.requestId),String(body.secret),auth.uid!);
  else if(body.action==='REVOKE')result=await revokeDirectRequest(db,String(body.id),String(body.requestId),auth.uid!);
  else throw Error();
  return NextResponse.json(result,{headers:contractHeaders});
 }catch(e){return NextResponse.json({error:budgetV2SafeErrorMessage(e)},{status:409,headers:contractHeaders});}
}
