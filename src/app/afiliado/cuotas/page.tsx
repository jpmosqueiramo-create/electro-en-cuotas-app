import { AffiliateHistoricalView } from '@/components/operations/AffiliateHistoricalView';
import { AffiliateOperationsV2 } from '@/components/operations/AffiliateOperationsV2';

export const metadata = { title: 'Cuotas | Vendedor afiliado' };

export default function Page() {
  return (<>
    <AffiliateOperationsV2 />
    <AffiliateHistoricalView />
  </>);
}
