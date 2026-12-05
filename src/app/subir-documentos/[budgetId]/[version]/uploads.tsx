'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {DOCUMENT_LABELS,ALLOWED_MIME_TYPES,MAX_ATTACHMENT_SIZE_BYTES,type DocumentType} from '@/lib/budgetAcceptanceV2';

export function ClientUploads(props:{id:string;version:string}|{path:string;secret:string}){
 const token=useRef(''),[types,setTypes]=useState<DocumentType[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const path='path' in props?props.path:'/api/public/document-upload/'+encodeURIComponent(props.id)+'/'+encodeURIComponent(props.version);
 const intakeSecret='secret' in props?props.secret:undefined;
 const refresh=useCallback(async()=>{
   const res=await fetch(path,{cache:'no-store',headers:{'X-Document-Token':token.current}});
   const data=await res.json();if(!res.ok)throw Error(data.error);setTypes(data.types);
 },[path]);
 useEffect(()=>{const key='client-upload:'+path;
   if(intakeSecret){token.current=intakeSecret;}else if(location.hash){token.current=location.hash.slice(1);try{sessionStorage.setItem(key,token.current);}catch{} history.replaceState(null,'',location.pathname);}
   else if(!token.current){try{token.current=sessionStorage.getItem(key)??'';}catch{}}
   void refresh().catch(e=>setError(e.message));},[refresh,path,intakeSecret]);
 async function upload(type:DocumentType,file:File){
   setBusy(true);setError('');setNotice('');
   try{
     if(!file.size||file.size>MAX_ATTACHMENT_SIZE_BYTES||!ALLOWED_MIME_TYPES.some(m=>m===file.type))throw Error('Elegí un JPG, PNG, WebP o PDF de hasta 10 MiB.');
     const res=await fetch(path,{method:'POST',headers:{'X-Document-Token':token.current,'X-Document-Type':type,'X-File-Name':encodeURIComponent(file.name),'Content-Type':file.type},body:file});
     if(!res.ok)throw Error((await res.json()).error);
     setNotice(DOCUMENT_LABELS[type]+' recibido para revisión.');await refresh();
   }catch(e){setError(e instanceof Error?e.message:'No se pudo subir el archivo.');}
   finally{setBusy(false);}
 }
 return <section className="mx-auto max-w-xl space-y-5 px-5 py-10"><h1 className="text-2xl font-bold">Documentación de tu solicitud</h1>
 {types?.length===0?<p>Ya recibimos la documentación solicitada. Administración revisará los archivos.</p>:types?<p>Adjuntá cada documento en su casillero. Podés usar fotos JPG, PNG, WebP o PDF de hasta 10 MiB.</p>:!error&&<p>Consultando pendientes…</p>}
 {types?.map(type=><label key={type} className="block space-y-3 rounded-xl border p-4"><strong>{DOCUMENT_LABELS[type]}</strong><input className="block w-full" type="file" disabled={busy} accept={ALLOWED_MIME_TYPES.join(',')} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void upload(type,file);}}/></label>)}
 <p role="status">{busy?'Subiendo archivo…':notice}</p>{error&&<div role="alert">{error} <button className="underline" onClick={()=>void refresh().then(()=>setError('')).catch(e=>setError(e.message))}>Actualizar pendientes</button></div>}</section>;
}
