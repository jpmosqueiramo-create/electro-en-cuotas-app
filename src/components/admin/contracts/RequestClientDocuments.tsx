'use client';
import {useRef,useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import {budgetWhatsappUrl} from '@/lib/budgetSharingV2';
import {DOCUMENT_LABELS,type DocumentType} from '@/lib/budgetAcceptanceV2';

export function RequestClientDocuments({id,version,phone}:{id:string;version:number;phone:string}){
 const {user}=useAuth(),flight=useRef(false),[busy,setBusy]=useState(false),[link,setLink]=useState(''),[message,setMessage]=useState(''),[notice,setNotice]=useState('');
 async function prepare(){
   if(!user||flight.current)return;
   flight.current=true;setBusy(true);setNotice('');
   try{
     const url='/api/admin/presupuestos-v2/'+encodeURIComponent(id)+'/versions/'+version+'/document-link';
     const res=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken()},cache:'no-store'});
     const data=await res.json();if(!res.ok)throw Error(data.error);
     const privateLink=new URL('/subir-documentos/'+encodeURIComponent(id)+'/'+version,location.origin);
     privateLink.hash=data.secret;
     const names=(data.types as DocumentType[]).map(type=>DOCUMENT_LABELS[type]).join(', ');
     setLink(privateLink.href);setMessage('Hola, para continuar con tu solicitud de Cuenta Hogar necesitamos: '+names+'. Subí los archivos desde tu enlace privado (válido por 7 días): '+privateLink.href);
   }catch(e){setNotice(e instanceof Error?e.message:'No se pudo generar el enlace.');}
   finally{flight.current=false;setBusy(false);}
 }
 return <div className="space-y-2">
 {!link?<button type="button" className="btn-primary min-h-11" disabled={busy} onClick={prepare}>{busy?'Preparando enlace…':'Pedir documentación al cliente'}</button>:<div className="flex flex-wrap gap-3">
 <a className="btn-primary min-h-11" target="_blank" rel="noreferrer" href={budgetWhatsappUrl(phone,message)??'https://wa.me/?text='+encodeURIComponent(message)}>Enviar enlace por WhatsApp</a>
 <button type="button" className="min-h-11 underline" onClick={()=>void navigator.clipboard.writeText(link).then(()=>setNotice('Enlace copiado.')).catch(()=>setNotice(link))}>Copiar enlace privado</button>
 </div>}
 {notice&&<p role="status" className="break-all">{notice}</p>}
 </div>;
}
