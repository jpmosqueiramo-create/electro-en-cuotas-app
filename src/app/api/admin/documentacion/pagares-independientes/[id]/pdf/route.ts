import {NextResponse} from 'next/server';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {admin} from '@/lib/firebaseAdmin';
import {readIndependentNotePdf,NoteHistoryError} from '@/lib/independentNoteHistoryServer';
export const runtime='nodejs';
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const auth=await verifyAdminAuth(req);if(!auth.authorized||!auth.uid)return auth.errorResponse??NextResponse.json({error:'Acceso administrativo requerido.'},{status:401});
 const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
 try{const {id}=await params,bytes=await readIndependentNotePdf(admin.firestore(),id);return new NextResponse(new Uint8Array(bytes),{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="Pagare-independiente-guardado.pdf"','Content-Length':String(bytes.length)}});}
 catch(error){return NextResponse.json({error:error instanceof NoteHistoryError?error.message:'No se pudo recuperar el PDF guardado.'},{status:error instanceof NoteHistoryError?error.status:500,headers});}
}
