"use client";
import {useState} from 'react';
import {useAuth} from '@/components/AuthProvider';
import type {NumberedBudgetClientV2} from '@/lib/budgetSharingV2';
import {BudgetWhatsappPreview} from './BudgetWhatsappPreview';

export function QuoteReply({id,version}:{id:string;version:number}){
  const {user}=useAuth();
  const [reply,setReply]=useState<{budget:NumberedBudgetClientV2;link:string}|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function prepare(){
    if(!user||busy)return;
    setBusy(true);setError('');
    try{
      const response=await fetch(`/api/admin/presupuestos-v2/${encodeURIComponent(id)}/versions/${version}/sharing?intake=1`,{
        method:'POST',cache:'no-store',headers:{Authorization:`Bearer ${await user.getIdToken()}`},
      });
      if(!response.ok)throw Error();
      const {budget,intake}=await response.json();
      setReply({budget,link:`${location.origin}/completar-datos/${intake.requestId}#${intake.secret}`});
    }catch{setError('No se pudo preparar la respuesta. Actualizá el estado de la solicitud y reintentá.');}
    finally{setBusy(false);}
  }
  if(reply)return <BudgetWhatsappPreview budget={reply.budget} dataLink={reply.link}/>;
  return <div className="space-y-2"><button className="btn-primary admin-control" disabled={!user||busy} onClick={()=>void prepare()}>{busy?'Preparando respuesta…':'Responder por WhatsApp con cotización y formulario'}</button><p className="text-sm">Genera un enlace personal válido por siete días y reemplaza el anterior de esta cotización.</p>{error&&<p role="alert">{error}</p>}</div>;
}
