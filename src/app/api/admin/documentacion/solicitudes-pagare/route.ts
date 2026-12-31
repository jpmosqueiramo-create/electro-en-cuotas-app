import {admin} from '@/lib/firebaseAdmin';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {boundedBody} from '@/lib/boundedRequestBody';
import {getBudgetDocumentationBucket} from '@/lib/budgetDocumentationStorage';
import {IntakeError,exactIntake} from '@/lib/independentNoteIntake';
import {recoverNoteIntakeAlerts,markNoteIntakeReviewed,createNoteIntake,listNoteIntakes,readNoteIntake,revokeNoteIntake,downloadNoteIntake} from '@/lib/independentNoteIntakeServer';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
export async function POST(req:Request){const auth=await verifyAdminAuth(req);if(!auth.authorized||!auth.uid)return auth.errorResponse!;
 try{const raw=JSON.parse((await boundedBody(req,4096)).toString()),c=exactIntake(raw,raw?.action==='CREATE'?['action','id','token']:['LIST','RECOVER_ALERTS'].includes(raw?.action)?['action','cursor']:raw?.action==='DOWNLOAD'?['action','id','type']:['action','id']);const db=admin.firestore();let result;
 switch(c.action){case 'RECOVER_ALERTS':result=await recoverNoteIntakeAlerts(db,c.cursor??null);break;case 'REVIEWED':result=await markNoteIntakeReviewed(db,c.id,auth.uid);break;case 'CREATE':result=await createNoteIntake(db,c.id,c.token,auth.uid);break;case 'LIST':result=await listNoteIntakes(db,c.cursor??null);break;case 'DETAIL':result=await readNoteIntake(db,c.id);break;case 'REVOKE':result=await revokeNoteIntake(db,c.id,auth.uid);break;case 'DOWNLOAD':{const file=await downloadNoteIntake(db,await getBudgetDocumentationBucket(),c.id,c.type);return new Response(new Uint8Array(file.bytes),{headers:{...headers,'Content-Type':file.mime,'Content-Disposition':'attachment; filename="documentacion-cliente.'+(file.mime==='application/pdf'?'pdf':file.mime==='image/jpeg'?'jpg':file.mime==='image/png'?'png':'webp')+'"','Content-Security-Policy':"sandbox; default-src 'none'"}});}default:throw new IntakeError('Operación inválida.');}
 return Response.json(result,{headers});
 }catch(e){return Response.json({error:e instanceof IntakeError?e.message:'No se pudo completar la operación.'},{status:e instanceof IntakeError?e.status:400,headers});}}
