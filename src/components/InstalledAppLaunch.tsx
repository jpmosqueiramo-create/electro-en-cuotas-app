"use client";

import { useLayoutEffect, useRef, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { CuentaHogarLogo } from "@/components/CuentaHogarLogo";
import { isStandalone } from "@/lib/standaloneDisplay";

export default function InstalledAppLaunch() {
  const { user, isAdmin, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const handled = useRef(false);
  const [opening, startTransition] = useTransition();

  // El layout persiste al navegar. Decidir una sola vez, sin interceptar enlaces
  // compartidos ni el regreso voluntario a la portada dentro de la app.
  useLayoutEffect(() => {
    if (handled.current) return;
    if (pathname !== "/" || window.location.search || window.location.hash || !isStandalone()) {
      handled.current = true;
      return;
    }
    if (loading) return;
    handled.current = true;
    if (user && isAdmin) {
      startTransition(() => router.replace("/admin"));
    }
  }, [pathname, loading, user, isAdmin, router]);

  if (pathname !== "/" || (!loading && !opening)) return null;

  return (
    <div
      role="status"
      className="fixed inset-0 z-[100] hidden flex-col items-center justify-center gap-4 bg-[#FAF9F5] text-[#111318] [@media(display-mode:standalone)]:flex"
    >
      <CuentaHogarLogo className="h-20" />
      <span className="font-heading font-bold">Abriendo Cuenta Hogar…</span>
    </div>
  );
}
