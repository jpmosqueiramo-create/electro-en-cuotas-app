"use client";

import { useEffect, useLayoutEffect, useRef, useTransition } from "react";
import type { User } from "firebase/auth";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { CuentaHogarLogo } from "@/components/CuentaHogarLogo";
import { auth } from "@/lib/firebase";
import { isStandalone } from "@/lib/standaloneDisplay";

function isAppHome() {
  return window.location.pathname === "/" && !window.location.search && !window.location.hash && isStandalone();
}

const panelKey = (uid: string) => `cuentaHogar:ultimoPanel:${uid}`;

async function resolvePanel(user: User, signal: AbortSignal) {
  // El portal de cliente mantiene su pantalla de verificación de correo.
  if (!user.emailVerified) return "cliente";
  const token = await user.getIdToken();
  const response = await fetch("/api/panel-inicial", {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal,
  });
  if (!response.ok) return null;
  const { panel } = await response.json();
  if (panel === "cliente") return "cliente";
  if (panel !== "afiliado") return null;
  try {
    if (localStorage.getItem(panelKey(user.uid)) === "cliente") return "cliente";
  } catch {
    // Sin almacenamiento local se usa el panel verificado por el servidor.
  }
  return "afiliado";
}

export default function InstalledAppLaunch() {
  const { user, isAdmin, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const handled = useRef(false);
  const lastPath = useRef<string | null>(null);
  const [opening, startTransition] = useTransition();

  // Una cuenta puede usar ambos portales. Recordar la elección sólo al entrar,
  // nunca al cambiar de usuario mientras sigue visible la pantalla anterior.
  useEffect(() => {
    if (loading || lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (!user?.emailVerified || isAdmin || !isStandalone()) return;
    const panel = pathname === "/cliente" ? "cliente" : pathname.startsWith("/afiliado/") ? "afiliado" : null;
    if (!panel) return;
    try {
      localStorage.setItem(panelKey(user.uid), panel);
    } catch {
      // La preferencia es opcional.
    }
  }, [pathname, loading, user, isAdmin]);

  // El layout persiste al navegar. Decidir una sola vez, sin interceptar enlaces
  // compartidos ni el regreso voluntario a la portada dentro de la app.
  useLayoutEffect(() => {
    if (handled.current) return;
    if (pathname !== "/" || !isAppHome()) {
      handled.current = true;
      return;
    }
    if (loading) return;
    handled.current = true;
    if (!user) return;
    if (isAdmin) {
      startTransition(() => router.replace("/admin"));
      return;
    }

    const controller = new AbortController();
    startTransition(async () => {
      const timeout = window.setTimeout(() => controller.abort(), 10000);
      try {
        const panel = await Promise.race([
          resolvePanel(user, controller.signal),
          new Promise<null>(resolve => controller.signal.addEventListener("abort", () => resolve(null), { once: true })),
        ]);
        if (!panel || controller.signal.aborted || auth.currentUser !== user || !isAppHome()) return;
        try {
          // El portal de cliente aún consulta esta clave compartida al entrar.
          localStorage.setItem("userRole", panel);
        } catch {
          // El bloqueo del almacenamiento no impide navegar.
        }
        const target = panel === "afiliado" ? "/afiliado/cuotas" : "/cliente";
        // Un destino automático no reemplaza la elección manual si la
        // vinculación cambia (por ejemplo, al activar la cuenta de vendedor).
        lastPath.current = target;
        startTransition(() => router.replace(target));
      } catch {
        // Si no se pudo verificar la sesión, dejar disponible la portada.
      } finally {
        window.clearTimeout(timeout);
      }
    });
    return () => controller.abort();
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
