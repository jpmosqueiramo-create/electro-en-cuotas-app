import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import {HistoricalSalesFollowUp} from '@/components/HistoricalSalesFollowUp';
export const metadata:Metadata={title:'Seguimiento de ventas | Cuenta Hogar',robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function Page({params,searchParams}:{params:Promise<{shareId:string}>;searchParams:Promise<{acceso?:string}>}){
 const [{shareId},query]=await Promise.all([params,searchParams]);
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(shareId))notFound();
 return <HistoricalSalesFollowUp shareId={shareId} guestMode={query.acceso==='enlace'}/>;
}
