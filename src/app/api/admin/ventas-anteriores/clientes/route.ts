import {verifyAdminAuth} from '@/lib/adminAuth';
import {admin} from '@/lib/firebaseAdmin';
import {boundedBody} from '@/lib/boundedRequestBody';
import {ClientLookupError,searchHistoricalClients,resolveHistoricalClient} from '@/lib/historicalClientLookupServer';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function POST(req:Request){
 const auth=await verifyAdminAuth(req);if(!auth.authorized||!auth.uid)return auth.errorResponse!;
 try{
  const b=JSON.parse((await boundedBody(req,16384)).toString());const allowed=b?.action==='SEARCH'?['action','query','cursor']:b?.action==='SELECT'?['action','source','id','revision']:[];
  if(!b||typeof b!=='object'||!allowed.length||Object.keys(b).some(k=>!allowed.includes(k)))throw new ClientLookupError('Consulta inválida.');
  return Response.json(b.action==='SEARCH'?await searchHistoricalClients(admin.firestore(),b.query,b.cursor):await resolveHistoricalClient(admin.firestore(),b.source,b.id,b.revision),{headers});
 }catch(e){return Response.json({error:e instanceof ClientLookupError?e.message:'No se pudo completar la búsqueda. Reintentá.'},{status:e instanceof ClientLookupError?e.status:503,headers});}
}
