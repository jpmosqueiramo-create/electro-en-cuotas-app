import {admin} from '@/lib/firebaseAdmin';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {boundedBody} from '@/lib/boundedRequestBody';
import {historicalObject} from '@/lib/historicalSales';
import {ClientLookupError} from '@/lib/historicalClientLookupServer';
import {getBudgetDocumentationBucket} from '@/lib/budgetDocumentationStorage';
import {listHistoricalClientDocuments,downloadHistoricalClientDocument} from '@/lib/historicalClientDocumentsServer';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
export async function POST(req:Request){const auth=await verifyAdminAuth(req);if(!auth.authorized||!auth.uid)return auth.errorResponse!;
 if(!(await admin.auth().getUser(auth.uid)).emailVerified)return Response.json({error:'Verificá tu correo administrativo.'},{status:403,headers});
 try{const raw=JSON.parse((await boundedBody(req,8192)).toString()),b=historicalObject(raw,raw?.action==='LIST'?['action','saleId','revision','cursor']:['action','saleId','revision','source','id','sourceRevision','type','fileId']);
 if(b.action==='LIST')return Response.json(await listHistoricalClientDocuments(admin.firestore(),b.saleId,b.revision,b.cursor),{headers});
 if(b.action!=='DOWNLOAD')throw Error();
 const f=await downloadHistoricalClientDocument(admin.firestore(),await getBudgetDocumentationBucket(),b as Parameters<typeof downloadHistoricalClientDocument>[2]);
 return new Response(new Uint8Array(f.bytes),{headers:{...headers,'Content-Type':f.mime,'Content-Disposition':'attachment; filename="documentacion-cliente.'+(f.mime==='application/pdf'?'pdf':f.mime==='image/png'?'png':f.mime==='image/jpeg'?'jpg':'webp')+'"','Content-Security-Policy':"sandbox; default-src 'none'"}});
 }catch(e){return Response.json({error:e instanceof ClientLookupError?e.message:'No se pudo consultar el documento. Actualizá e intentá nuevamente.'},{status:e instanceof ClientLookupError?e.status:400,headers});}}
