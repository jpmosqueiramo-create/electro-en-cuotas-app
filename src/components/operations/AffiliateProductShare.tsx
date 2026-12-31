'use client';
import {useState} from 'react';
import CatalogWhatsAppShare from '@/components/CatalogWhatsAppShare';
import {catalogShareUrl} from '@/lib/catalogShareUrl';
const button='inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-color px-3 py-2 text-sm font-semibold text-brand-primary';
export function AffiliateProductShare({id,name}:{id:string;name:string}){
 const [notice,setNotice]=useState(''),[manual,setManual]=useState(false);
 const url=catalogShareUrl(id);
 return <div className="space-y-2" aria-label={'Compartir '+name}>
  <div className="flex flex-wrap gap-2"><a className={button} href={url} target="_blank" rel="noopener noreferrer">Ver ficha para cliente</a><button type="button" className={button} onClick={()=>{void navigator.clipboard?.writeText(url).then(()=>{setManual(false);setNotice('Enlace copiado. Podés enviarlo al cliente.');}).catch(()=>{setManual(true);setNotice('Copiá el enlace desde el campo.');});if(!navigator.clipboard){setManual(true);setNotice('Copiá el enlace desde el campo.');}}}>Copiar enlace</button><CatalogWhatsAppShare productId={id} name={name} className={button}/></div>
  <p className="text-sm">El cliente puede abrir la ficha sin iniciar sesión y consultar las condiciones publicadas vigentes.</p>
  {manual&&<label className="block text-sm">Enlace para el cliente<input className="mt-1 min-h-11 w-full min-w-0 rounded-xl border border-border-color p-2" readOnly value={url} onFocus={e=>e.target.select()}/></label>}
  {notice&&<p role="status" className="text-sm">{notice}</p>}
 </div>;
}
