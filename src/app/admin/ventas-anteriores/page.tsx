import {HistoricalSalesWorkspace} from '@/components/admin/HistoricalSalesWorkspace';
export default async function HistoricalSalesPage({searchParams}:{searchParams:Promise<{saleId?:string|string[]}>}){
 const {saleId}=await searchParams;
 const initialSaleId=typeof saleId==='string'&&/^[-a-zA-Z0-9_]{1,100}$/.test(saleId)?saleId:undefined;
 return <HistoricalSalesWorkspace initialSaleId={initialSaleId}/>;
}
