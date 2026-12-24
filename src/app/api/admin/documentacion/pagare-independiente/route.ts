import {NextResponse} from 'next/server';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {independentPromissoryNotePdf,IndependentNoteValidationError} from '@/lib/independentPromissoryNote';
export const runtime='nodejs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
export async function POST(req:Request){
 const auth=await verifyAdminAuth(req);
 if(!auth.authorized||!auth.uid)return auth.errorResponse??NextResponse.json({error:'Acceso administrativo requerido.'},{status:401,headers});
 if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return NextResponse.json({error:'Formato de solicitud inválido.'},{status:415,headers});
 const reader=req.body?.getReader();if(!reader)return NextResponse.json({error:'Faltan los datos.'},{status:400,headers});
 let body='';
 try{
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return NextResponse.json({error:'La solicitud es demasiado extensa.'},{status:413,headers});}chunks.push(value);}
  body=Buffer.concat(chunks).toString('utf8');
 }catch{return NextResponse.json({error:'No se pudieron leer los datos.'},{status:400,headers});}finally{reader.releaseLock();}
 let input:unknown;try{input=JSON.parse(body);}catch{return NextResponse.json({error:'Datos inválidos.'},{status:400,headers});}
 try{
  const bytes=independentPromissoryNotePdf(input);
  return new NextResponse(new Uint8Array(bytes),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="Pagare-independiente-ARS.pdf"','Content-Length':String(bytes.length)}});
 }catch(error){return NextResponse.json({error:error instanceof IndependentNoteValidationError?error.message:'No se pudo preparar el PDF. Reintentá.'},{status:error instanceof IndependentNoteValidationError?400:500,headers});}
}
