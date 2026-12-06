import type { ReactNode } from 'react';
import { CuentaHogarLogo } from './CuentaHogarLogo';
import '@/app/public-site.css';
import './customer-notice.css';

export default function CustomerNoticeLayout({ children }: { children: ReactNode }) {
  return <div className="public-site customer-notice">
    <header className="customer-notice-header">
      <div className="customer-notice-brand">
        <CuentaHogarLogo priority className="h-14 sm:h-16" />
        <span aria-hidden="true">Cuenta Hogar</span>
      </div>
    </header>
    <div className="customer-notice-content">{children}</div>
  </div>;
}
