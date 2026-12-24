import {NextResponse} from 'next/server';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {admin} from '@/lib/firebaseAdmin';
import {deleteIndependentNote,saveIndependentNote,listIndependentNotes,NoteHistoryError} from '@/lib/independentNoteHistoryServer';
import {IndependentNoteValidationError} from '@/lib/independentPromissoryNote';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
export async function POST(req:Request){
 const auth=await verifyAdminAuth(req);if(!auth.authorized||!auth.uid)return auth.errorResponse??NextResponse.json({error:'Acceso administrativo requerido.'},{status:401,headers});
 try{
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new NoteHistoryError('Formato inválido.',415);
  const reader=req.body?.getReader();if(!reader)throw new NoteHistoryError('Faltan datos.');const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw new NoteHistoryError('Solicitud demasiado extensa.',413);}chunks.push(value);}}finally{reader.releaseLock();}
  let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new NoteHistoryError('Datos inválidos.');}
  if(!body||typeof body!=='object'||Array.isArray(body))throw new NoteHistoryError('Datos inválidos.');
  const allowed=body.action==='SAVE'?['action','commandId','input','confirmed']:body.action==='LIST'?['action','search','cursor']:body.action==='DELETE'?['action','id','expectedSavedAt','confirmed']:[];
  if(!allowed.length||Object.keys(body).some(k=>!allowed.includes(k)))throw new NoteHistoryError('Operación inválida.');
  const db=admin.firestore();
  if(body.action==='DELETE'){if(body.confirmed!==true)throw new NoteHistoryError('Confirmá la eliminación definitiva.');return NextResponse.json(await deleteIndependentNote(db,auth.uid,body.id,body.expectedSavedAt),{headers});}
  if(body.action==='SAVE'){if(body.confirmed!==true)throw new NoteHistoryError('Confirmá el guardado.');return NextResponse.json(await saveIndependentNote(db,auth.uid,body.commandId,body.input),{headers});}
  return NextResponse.json(await listIndependentNotes(db,body.search??'',body.cursor??null),{headers});
 }catch(error){const status=error instanceof NoteHistoryError?error.status:error instanceof IndependentNoteValidationError?400:500;return NextResponse.json({error:status<500&&error instanceof Error?error.message:'No se pudo completar la operación. Reintentá sin cambiar los datos para evitar duplicados.'},{status,headers});}
}
