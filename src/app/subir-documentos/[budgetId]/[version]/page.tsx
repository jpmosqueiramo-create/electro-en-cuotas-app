import {ClientUploads} from './uploads';
export const metadata={title:'Subir documentación | Cuenta Hogar',robots:{index:false,follow:false},referrer:'no-referrer' as const};
export default async function Page({params}:{params:Promise<{budgetId:string;version:string}>}){
  const {budgetId,version}=await params;
  return <ClientUploads id={budgetId} version={version}/>;
}
