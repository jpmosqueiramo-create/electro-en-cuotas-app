'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CalendarDays, History, LogOut, ShoppingBag, Wallet } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { CuentaHogarLogo } from '@/components/CuentaHogarLogo';
import styles from './portal.module.css';

const sections = [
  { href: '/afiliado/ventas-anteriores', label: 'Ventas anteriores', icon: History },
  { href: '/afiliado/cuotas', label: 'Cuotas', icon: CalendarDays },
  { href: '/afiliado/comisiones', label: 'Comisiones', icon: Wallet },
  { href: '/afiliado/solicitudes-datos', label: 'Solicitudes de datos', icon: CalendarDays },
  { href: '/afiliado/catalogo', label: 'Catálogo', icon: ShoppingBag },
];

export default function AffiliateLayout({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [logoutError, setLogoutError] = useState(false);
  const section = sections.find(({ href }) => href === pathname);

  useEffect(() => {
    if (!loading && !user) router.replace('/login-afiliado');
  }, [loading, user, router]);

  if (loading || !user) {
    return <main className="min-h-screen bg-background-main p-6 text-brand-primary"><p role="status">Verificando acceso…</p></main>;
  }

  return (
    <div data-testid="affiliate-portal" className={`${styles.portal} min-h-screen bg-background-main px-3 py-4 text-text-primary sm:px-6 sm:py-8`}>
      <a href="#contenido-afiliado" className="admin-skip">Saltar al contenido</a>
      <div className="mx-auto max-w-7xl space-y-4 sm:space-y-6">
        <header className="rounded-2xl border border-border-color bg-surface p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link href="/afiliado/cuotas" className="flex min-w-0 items-center gap-3">
              <CuentaHogarLogo className="h-12" priority />
              <span className="font-heading text-lg font-bold text-brand-primary">Cuenta Hogar<span className="block text-sm font-medium text-text-secondary">Vendedor afiliado</span></span>
            </Link>
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-color px-3 text-sm font-semibold text-brand-primary hover:bg-background-main"
              onClick={() => { setLogoutError(false); void logout().catch(() => setLogoutError(true)); }}
            >
              <LogOut size={17} aria-hidden="true" /> Cerrar sesión
            </button>
          </div>
          {logoutError && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-red-900">No se pudo cerrar la sesión. Reintentá.</p>}
          {!user.emailVerified && <p role="alert" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">Verificá tu correo y consultá a Administración para habilitar el acceso.</p>}
        </header>
        <nav aria-label="Panel de vendedor afiliado" className="sticky top-0 z-20 grid grid-cols-2 sm:grid-cols-5 gap-1 rounded-2xl border border-border-color bg-surface p-1.5 shadow-sm sm:gap-2 sm:p-2">
          {sections.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
              className={`flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-1 py-2 text-center text-sm font-bold sm:px-4 sm:text-base ${pathname === href ? 'bg-brand-primary text-white' : 'text-brand-primary hover:bg-background-main'}`}
            >
              <Icon className="hidden shrink-0 sm:block" size={19} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
        <main id="contenido-afiliado" tabIndex={-1} key={user.uid} className="scroll-mt-20 space-y-4">
          {section && <h1 className="font-heading text-2xl font-bold text-brand-primary sm:text-3xl">{section.label}</h1>}
          {children}
        </main>
      </div>
    </div>
  );
}
