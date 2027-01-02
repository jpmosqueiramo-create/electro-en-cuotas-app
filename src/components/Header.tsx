"use client";
import { CuentaHogarLogo } from '@/components/CuentaHogarLogo';

import Link from "next/link";
import HomeSectionLink from "@/components/HomeSectionLink";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X, ArrowRight, UserCheck } from "lucide-react";
import PublicLocationMarquee from "@/components/PublicLocationMarquee";
import MobileAppInstall from "@/components/MobileAppInstall";

export default function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();

  const isProductsPage = pathname === "/productos" || pathname.startsWith("/productos/");
  const isCurrent = (target: string) => target === "/productos" ? isProductsPage : pathname === target;

  const getLinkStyle = (targetPath: string) => {
    const isActive = isCurrent(targetPath);
    if (isActive) {
      return "text-xs font-bold text-[#FFD21A] bg-[#1A1D26] border border-[#FFD21A]/30 rounded-xl px-3.5 py-2 flex items-center gap-1.5 transition-all";
    }
    return "text-xs font-bold text-[#9CA3AF] hover:text-[#FFD21A] hover:bg-[#1A1D26]/60 transition-all px-3 py-2 flex items-center gap-1.5 rounded-xl";
  };

  const getMobileLinkStyle = (targetPath: string) => {
    const isActive = isCurrent(targetPath);
    if (isActive) {
      return "text-sm font-bold text-[#FFD21A] bg-[#1A1D26] px-4 py-3 rounded-xl border border-[#FFD21A]/30 flex items-center gap-2";
    }
    return "text-sm font-bold text-[#D1D5DB] hover:text-[#FFD21A] transition-colors flex items-center gap-2 px-3 py-2";
  };

  return (
    <header className="sticky top-0 z-50 bg-[#111318]/95 backdrop-blur-md border-b border-[#222530] text-white">
      <PublicLocationMarquee />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-4">
        
        {/* BRANDING LOGO */}
        <Link href="/" className="flex items-center gap-3 shrink-0">
          <div className="p-1.5 bg-[#090A0D] border border-[#FFD21A]/40 rounded-xl shadow-md">
            <CuentaHogarLogo className="h-12 sm:h-14" />
          </div>
          <div className={pathname === "/" ? "hidden sm:block text-left" : "hidden sm:block lg:hidden text-left"}>
            <span className="block text-[10px] font-mono font-bold tracking-widest text-[#FFD21A] uppercase">
              GESTIÓN DE COMPRAS · LOGÍSTICA
            </span>
            <span className="block text-xs font-bold text-white tracking-tight">
              CUENTA HOGAR
            </span>
          </div>
        </Link>

        {/* MENÚ DE NAVEGACIÓN DESKTOP */}
        <nav className={`hidden lg:flex items-center gap-1 text-xs font-bold uppercase ${pathname === "/" ? "lg:max-xl:[&>a]:px-1.5" : ""}`}>
          <HomeSectionLink section="modelo" className={getLinkStyle("/#modelo")}>Cómo Funciona</HomeSectionLink>
          <HomeSectionLink section="soluciones" className={`${getLinkStyle("/#soluciones")} hidden xl:flex`}>Nuestras soluciones</HomeSectionLink>
          <Link href="/productos" className={getLinkStyle("/productos")}>Productos</Link>
          <Link href="/servicio-de-compra" className={getLinkStyle("/servicio-de-compra")}>Servicio de compra</Link>
          <Link href="/envios" className={getLinkStyle("/envios")}>Envíos Low Cost</Link>
          <Link href="/nosotros" className={getLinkStyle("/nosotros")}>Nosotros</Link>
        </nav>

        {/* ACCIONES DEL HEADER */}
        <div className={`flex items-center gap-2.5 ${pathname === "/" ? "" : "sm:shrink-0"}`}>
          <Link 
            href="/login-afiliado" 
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-bold text-[#E5E7EB] hover:text-[#FFD21A] border border-[#2D323E] hover:border-[#FFD21A]/50 px-3.5 py-2 rounded-xl transition-all"
          >
            <UserCheck className="w-4 h-4 text-[#FFD21A]" />
            <span>Afiliados</span>
          </Link>

          <Link
            href={isProductsPage ? "/productos#productos" : pathname === "/servicio-de-compra" ? "#contacto" : "/#contacto"}
            onClick={() => setMobileMenuOpen(false)}
            className="inline-flex items-center gap-1.5 bg-[#FFD21A] hover:bg-[#FFE052] text-[#111318] text-xs font-extrabold uppercase tracking-wider px-3.5 sm:px-5 py-2.5 rounded-xl transition-all shadow-md shadow-[#FFD21A]/20 transform active:scale-95"
          >
            <span>{isProductsPage ? "Ver catálogo" : "Solicitar Compra"}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          {/* MOBILE HAMBURGER BUTTON */}
          <button 
            className="lg:hidden text-[#FFD21A] bg-[#161922] hover:bg-[#1A1D26] border border-[#FFD21A]/40 p-2 rounded-xl transition-all shrink-0 shadow-sm" 
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
          >
            {mobileMenuOpen ? <X className="w-6 h-6 text-white" /> : <Menu className="w-6 h-6 text-[#FFD21A]" />}
          </button>
        </div>

      </div>

      {/* Keep the install listener mounted before the user opens the menu. */}
        <div id="mobile-navigation" className={`${mobileMenuOpen ? "flex" : "hidden"} lg:hidden max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain bg-[#161922] border-b border-[#222530] p-6 flex-col gap-3 shadow-2xl text-white`}>
          <MobileAppInstall />
          <HomeSectionLink section="modelo" onClick={() => setMobileMenuOpen(false)} className={getMobileLinkStyle("/#modelo")}>
            Cómo Funciona
          </HomeSectionLink>
          <HomeSectionLink section="soluciones" onClick={() => setMobileMenuOpen(false)} className={getMobileLinkStyle("/#soluciones")}>
            Nuestras soluciones
          </HomeSectionLink>
          <Link href="/productos" onClick={() => setMobileMenuOpen(false)} className={getMobileLinkStyle("/productos")}>
            Productos
          </Link>
          <Link href="/servicio-de-compra" onClick={() => setMobileMenuOpen(false)} className={getMobileLinkStyle("/servicio-de-compra")}>
            Servicio de compra
          </Link>
          <Link href="/envios" onClick={() => setMobileMenuOpen(false)} className={getMobileLinkStyle("/envios")}>
            Envíos Low Cost CABA
          </Link>
          <Link href="/nosotros" onClick={() => setMobileMenuOpen(false)} className={getMobileLinkStyle("/nosotros")}>
            Nosotros
          </Link>

          <div className="pt-3 border-t border-[#222530] flex flex-col gap-2.5">
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center justify-center text-sm font-bold text-white border border-[#2D323E] py-3 rounded-xl"
            >
              Ingresar a mi cuenta
            </Link>
            <Link 
              href="/login-afiliado" 
              onClick={() => setMobileMenuOpen(false)} 
              className="flex items-center justify-center gap-2 text-xs font-bold text-[#E5E7EB] border border-[#2D323E] px-4 py-3 rounded-xl"
            >
              <UserCheck className="w-4 h-4 text-[#FFD21A]" />
              <span>Acceso para vendedores afiliados</span>
            </Link>
          </div>
        </div>
    </header>
  );
}
