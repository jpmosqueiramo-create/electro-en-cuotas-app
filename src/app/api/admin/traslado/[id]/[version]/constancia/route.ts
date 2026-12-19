import {NextResponse} from 'next/server';
import {admin} from '@/lib/firebaseAdmin';
import {verifyAdminAuth} from '@/lib/adminAuth';
import {transportAuthorization} from '@/lib/transportAuthorizationServer';
import {transportAuthorizationPdf,type TransportReceipt} from '@/lib/transportAuthorizationPdf';
import {contractHeaders} from '@/lib/contractV2Http';
import {budgetV2OpaqueId} from '@/lib/budgetV2';
export const runtime='nodejs';
export async function GET(req:Request,{params}:{params:Promise<{id:string;version:string}>}){
 const auth=await verifyAdminAuth(req);if(!auth.authorized)return auth.errorResponse!;
 try{const {id,version}=await params;if(!budgetV2OpaqueId(id)||!/^([1-9]\d*)$/.test(version)||!Number.isSafeInteger(Number(version)))throw Error();
 const result=await transportAuthorization(admin.firestore(),id,Number(version),'receipt',{actor:auth.uid!});
 if(!('clientName' in result))throw Error();
 const bytes=transportAuthorizationPdf(result as TransportReceipt);
 return new Response(new Uint8Array(bytes),{headers:{...contractHeaders,'Content-Type':'application/pdf','Content-Disposition':`inline; filename="autorizacion-traslado-v${version}.pdf"`}});
 }catch{return NextResponse.json({error:'No existe una autorización de traslado vigente para imprimir.'},{status:409,headers:contractHeaders});}
}
