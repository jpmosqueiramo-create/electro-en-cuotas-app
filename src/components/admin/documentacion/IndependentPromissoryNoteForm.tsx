'use client';
import {useEffect,useRef,useState} from 'react';
import {IndependentNoteIntakes} from './IndependentNoteIntakes';
import {intakeAddress} from '@/lib/independentNoteIntake';
import {IndependentNoteHistory} from './IndependentNoteHistory';
import {useAuth} from '@/components/AuthProvider';
import type {IndependentNoteInput} from '@/lib/independentPromissoryNote';
const control='min-h-11 w-full min-w-0 rounded-xl border border-border-color bg-surface p-3';
const button='min-h-11 rounded-xl bg-brand-primary px-4 py-3 font-semibold text-white disabled:opacity-50';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const initial=():IndependentNoteInput=>({name:'',dni:'',address:'',amount:'',issueDate:today(),issuePlace:'',dueDate:'',paymentPlace:''});
const fields:[keyof IndependentNoteInput,string,number][]=[['name','Nombre y apellido',120],['dni','DNI (sin puntos)',8],['address','Domicilio real',200],['amount','Importe en pesos (sin separadores de miles)',12],['issueDate','Fecha de firma',10],['issuePlace','Lugar de firma (localidad y provincia)',160],['dueDate','Vencimiento único',10],['paymentPlace','Lugar de pago completo',200]];
export function IndependentPromissoryNoteForm(){const {user}=useAuth();return <NoteForm key={user?.uid??'anonymous'}/>;}
function NoteForm(){
 const {user}=useAuth(),[open,setOpen]=useState(false),[data,setData]=useState(initial),[url,setUrl]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[savedId,setSavedId]=useState(''),pending=useRef<{body:string;id:string}|null>(null),flight=useRef(false),generation=useRef(0);
 useEffect(()=>()=>{generation.current++;},[]);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 function change(key:keyof IndependentNoteInput,value:string){generation.current++;setUrl('');setSavedId('');setError('');setData(previous=>({...previous,[key]:value}));}
 async function prepare(e:React.FormEvent){e.preventDefault();if(!user||flight.current)return;flight.current=true;setBusy(true);setError('');setUrl('');const current=++generation.current;
  try{
   let id=savedId;
   if(!id){const body=JSON.stringify(data);if(pending.current?.body!==body)pending.current={body,id:crypto.randomUUID()};
    const saved=await fetch('/api/admin/documentacion/pagares-independientes',{method:'POST',headers:{Authorization:`Bearer ${await user.getIdToken()}`,'Content-Type':'application/json'},body:JSON.stringify({action:'SAVE',commandId:pending.current.id,input:data,confirmed:true}),cache:'no-store'});
    const result=await saved.json();if(!saved.ok)throw Error(result.error||'No se confirmó el guardado. Reintentá sin cambiar los datos.');id=result.item.id;if(current===generation.current)setSavedId(id);
   }
   const response=await fetch(`/api/admin/documentacion/pagares-independientes/${id}/pdf`,{headers:{Authorization:`Bearer ${await user.getIdToken()}`},cache:'no-store'});
   if(!response.ok){const result=await response.json();throw Error(result.error||'El pagaré está guardado, pero no se pudo recuperar el PDF. Buscalo en el historial.');}
   if(!response.headers.get('Content-Type')?.startsWith('application/pdf'))throw Error('No se recibió un PDF válido.');
   const blob=await response.blob();if(current===generation.current)setUrl(URL.createObjectURL(blob));
  }catch(err){if(current===generation.current)setError(err instanceof Error?err.message:'No se pudo preparar el PDF. Los datos siguen en el formulario.');}
  finally{flight.current=false;if(current===generation.current)setBusy(false);}
 }
 return <section data-testid="independent-note-form" className="space-y-4 rounded-xl border border-border-color bg-background-main p-4">
  <button type="button" className={button} aria-expanded={open} disabled={!user||busy} onClick={()=>setOpen(!open)}>{open?'Ocultar formulario':'Completar pagaré independiente'}</button>
  {open&&<><h3 className="text-lg font-semibold">Completar e imprimir pagaré independiente</h3><p className="text-sm">A favor de LOOP GESTIÓN INTEGRAL S.R.L., sin protesto y sin vinculación a contratos. Al confirmar se guarda una copia fija en el historial privado, sin crear expedientes ni asignar número CH. La firma se realiza a mano después de imprimir.</p>
   <form onSubmit={prepare} className="space-y-4"><fieldset disabled={busy||!user} className="grid gap-3 md:grid-cols-2">{fields.map(([key,label,max])=><label className={`min-w-0 space-y-1 ${key==='address'||key==='paymentPlace'?'md:col-span-2':''}`} key={key}><span>{label}</span><input className={control} name={key} required maxLength={max} type={key==='issueDate'||key==='dueDate'?'date':'text'} min={key==='dueDate'?data.issueDate:key==='issueDate'?'1900-01-01':undefined} inputMode={key==='amount'?'decimal':key==='dni'?'numeric':undefined} pattern={key==='dni'?'[0-9]{7,8}':key==='amount'?'[0-9]{1,9}([.,][0-9]{1,2})?':undefined} placeholder={key==='amount'?'Ej.: 448199,50':undefined} value={data[key]} onChange={e=>change(key,e.target.value)}/></label>)}</fieldset>
   <p className="text-sm">Revisá los datos y el importe antes de imprimir. Cambiar un dato requiere un nuevo guardado; las copias anteriores del historial permanecen intactas.</p>
   <button className={button} disabled={busy||!user}>{busy?'Procesando…':savedId?'Volver a abrir PDF guardado':'Guardar pagaré y preparar PDF'}</button>
   </form>
   {savedId&&<p role="status">Pagaré guardado en el historial. Guardarlo no acredita firma ni pago.</p>}
   {error&&<p role="alert" className="text-red-800">{error}</p>}
   {url&&<div role="status" className="space-y-3"><p>PDF guardado. Revisalo antes de imprimir y firmar.</p><div className="flex flex-wrap gap-3"><a className={button} href={url} target="_blank" rel="noopener noreferrer">Abrir e imprimir PDF</a><a className={button} href={url} download="Pagare-independiente-ARS.pdf">Descargar PDF completado</a></div></div>}
   <button type="button" className={button} disabled={busy} onClick={()=>{generation.current++;pending.current=null;setSavedId('');setUrl('');setError('');setData(initial());}}>Nuevo pagaré</button>
  </>}
  <IndependentNoteIntakes disabled={busy} onUse={personal=>{generation.current++;pending.current=null;setSavedId('');setUrl('');setError('');setData({...initial(),name:personal.name,dni:personal.dni,address:intakeAddress(personal)});setOpen(true);}}/>
  <IndependentNoteHistory refreshKey={savedId}/>
 </section>;
}
