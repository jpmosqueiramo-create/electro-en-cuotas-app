import type {Metadata} from 'next';
import {HistoricalSalesFollowUp} from '@/components/HistoricalSalesFollowUp';
export const metadata:Metadata={title:'Seguimiento de ventas | Cuenta Hogar',robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function Page({params}:{params:Promise<{shareId:string}>}){
 const {shareId}=await params;
 return <HistoricalSalesFollowUp shareId={shareId}/>;
}
