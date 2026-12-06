"use client";
import {useRef,useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import type {ContractDraftV2} from '@/lib/contractV2';
import {clientMessagePhone} from '@/lib/clientFlowMessages';
import {btn,control} from './ContractDataFields';
export function ClientProposalMessage({draft,disabled,onReference}:{draft:ContractDraftV2;disabled:boolean;onReference:(reference:string,commandId:string)=>void}){
 const {user}=useAuth(),flight=useRef(false),command=useRef<string|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[generated,setGenerated]=useState<{revision:number;commandId:string;reference:string;message:string;pdfBase64:string;secret?:string}|null>(null);
 const current=!disabled&&generated?.revision===draft.revision?generated:null;
 async function generate(){if(!user||flight.current)return;flight.current=true;setBusy(true);setError('');setGenerated(null);command.current??=crypto.randomUUID();
 try{const r=await fetch(`/api/admin/presupuestos-v2/${encodeURIComponent(draft.budgetId)}/versions/${draft.budgetVersion}/client-proposal`,{method:'POST',cache:'no-store',headers:{Authorization:`Bearer ${await user.getIdToken()}`,'Content-Type':'application/json'},body:JSON.stringify({commandId:command.current,expectedRevision:draft.revision})});const body=await r.json();if(!r.ok){command.current=null;throw Error(body.error);}let secret:string|undefined;
 if('documentEdition' in draft){
  secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
  await linkAction('prepare',body.commandId,secret);
  const url=new URL('/aceptacion-final',window.location.origin);
  url.hash=[draft.budgetId,draft.budgetVersion,body.commandId,secret].join('/');
  body.message=body.message.split('En el documento adjunto')[0]+'Revisá el contrato, el pagaré y todos los anexos. Si estás de acuerdo, pegá tu aceptación y enviala desde este enlace privado, vigente por siete días: '+url.href+'\n\nLa firma física de la documentación se realizará al momento de la entrega.';
 }
 setGenerated({...body,secret,revision:draft.revision});onReference(body.reference,body.commandId);command.current=null;}
 catch(e){setError(e instanceof Error?e.message:'No se pudo preparar el mensaje.');}finally{flight.current=false;setBusy(false);}}
 async function linkAction(action:'prepare'|'sent',command:string,secret:string){
  const response=await fetch('/api/aceptacion-final',{method:'POST',headers:{Authorization:'Bearer '+await user!.getIdToken(),'Content-Type':'application/json'},body:JSON.stringify({action,command,secret,id:draft.budgetId,version:draft.budgetVersion})});
  const body=await response.json();if(!response.ok)throw Error(body.error);return body;
 }
 function download(){if(!current)return;const bytes=Uint8Array.from(atob(current.pdfBase64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');a.href=url;a.download=`Propuesta-${current.reference}.pdf`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <section data-testid="client-proposal-message" className="min-w-0 space-y-3 rounded-xl border border-border-color bg-surface p-4"><h3 className="font-bold">Solicitar aceptación por WhatsApp</h3><p>Prepará la propuesta y el mensaje con los datos guardados. {'documentEdition' in draft?'Compartí el enlace por WhatsApp y confirmá el envío.':'Adjuntá el PDF y esperá la aceptación escrita.'}</p><button className={btn} type="button" disabled={disabled||busy} onClick={()=>void generate()}>{busy?'Preparando…':'Preparar propuesta y mensaje'}</button>{current&&<><p className="break-all text-sm">Referencia: {current.reference}</p><button type="button" className={btn} onClick={download}>Descargar propuesta PDF para adjuntar</button><label className="block space-y-2"><span>Mensaje para el cliente</span><textarea aria-label="Mensaje de aceptación para el cliente" readOnly className={`${control} min-h-80 w-full`} value={current.message}/></label><div className="flex flex-wrap gap-2"><button type="button" className={btn} onClick={()=>void navigator.clipboard.writeText(current.message).then(()=>setNotice('Mensaje copiado.')).catch(()=>setError('Seleccioná el mensaje y copialo manualmente.'))}>Copiar mensaje de aceptación</button>{clientMessagePhone(draft.personalData.whatsapp)&&<a className={btn} href={`https://wa.me/${clientMessagePhone(draft.personalData.whatsapp)}?text=${encodeURIComponent(current.message)}`} target="_blank" rel="noreferrer">Abrir WhatsApp con el mensaje</a>}</div>{current.secret?<button type="button" className={btn} onClick={()=>linkAction('sent',current.commandId,current.secret!).then(body=>setNotice('Envío declarado el '+new Date(body.sentAt).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}))).catch(e=>setError(e.message))}>Ya envié la propuesta</button>:<p className="text-sm">WhatsApp abre el texto preparado; el PDF se adjunta manualmente. Generar o copiar no envía ni registra aceptación. Guardá la respuesta original y su fecha en el expediente.</p>}</>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert" className="break-words text-red-800">{error}</p>}</section>;
}
