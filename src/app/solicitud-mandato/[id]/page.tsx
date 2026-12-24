import type {Metadata} from 'next';
import {intakeTitle} from '@/lib/independentNoteIntake';
import {NoteIntakeForm} from './public-form';
export const metadata:Metadata={title:{absolute:intakeTitle},description:'Completá tus datos y documentación para su revisión por Cuenta Hogar.',openGraph:{title:intakeTitle,description:'Completá tus datos y documentación para revisión administrativa.',siteName:'Cuenta Hogar',url:'https://www.cuentahogar.com.ar',type:'website'},twitter:{title:intakeTitle,description:'Completá tus datos y documentación para revisión administrativa.'},robots:{index:false,follow:false,noarchive:true},referrer:'no-referrer'};
export default async function Page({params}:{params:Promise<{id:string}>}){const {id}=await params;return <NoteIntakeForm key={id} id={id}/>;}
