'use client';
import {useEffect,useState} from 'react';
export type TransportView={product:string;quantity:number;destination:string;digest:string;status:string;text?:string;at?:string};
export function TransportConfirmation(){
 const [data,setData]=useState<TransportView>(),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(action:string,digest?:string){
  const [id,version,command,secret]=location.hash.slice(1).split('/');
  const r=await fetch('/api/traslado',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,version,command,secret,action,digest})});
  const b=await r.json();if(!r.ok)throw Error(b.error);return b as TransportView;
 }
 useEffect(()=>{load('read').then(setData).catch(()=>setError('Solicitá a Logística un enlace vigente para confirmar el traslado.'));},[]);
 async function respond(action:string){setBusy(true);try{setData(await load(action,data?.digest));setError('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <section className="space-y-3 rounded-xl border p-5"><h2 className="text-xl font-bold">Confirmá el domicilio de entrega</h2>{error&&<p role="alert">{error}</p>}{data&&<><p>{data.quantity} × {data.product}</p><p>{data.destination}</p>{data.status==='PENDING'?<div className="flex flex-wrap gap-3"><button className="btn-primary" disabled={busy} onClick={()=>respond('authorize')}>Autorizo el traslado a este domicilio</button><button disabled={busy} onClick={()=>respond('correction')}>Necesito corregir el domicilio</button></div>:<p role="status">{data.status==='AUTHORIZED'?'Traslado autorizado':'Domicilio por revisar'} · {new Date(data.at!).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}</p>}</>}</section>;
}
