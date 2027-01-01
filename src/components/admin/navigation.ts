import { MapPin, CalendarDays, ClipboardList, FileText, Files, Wallet, Truck, Users, Package, ChartNoAxesCombined, Settings, FlaskConical } from "lucide-react";

export const ADMIN_DESTINATIONS = [
  { id: "today", label: "Inicio", href: "/admin", icon: CalendarDays },
  { id: "budgets", label: "Presupuestos", href: "/admin/presupuestos", icon: FileText },
  { id: "requests", label: "Solicitudes", href: "/admin/solicitudes", icon: ClipboardList },
  { id: "catalog", label: "Catálogo", href: "/admin/productos", icon: Package },
  { id: "delivery-zones", label: "Zonas de entrega", href: "/admin/zonas-entrega", icon: MapPin },
  { id: "collections", label: "Cobranzas", href: "/admin/cobranzas", icon: Wallet },
  { id: "historical-sales", label: "Ventas anteriores", href: "/admin/ventas-anteriores", icon: FileText },
  { id: "sellers", label: "Vendedores afiliados", href: "/admin/comisiones", icon: Users },
  { id: "logistics", label: "Logística", href: "/admin/logistica", icon: Truck },
  { id: "dispatch-guides", label: "Guías de traslado X", href: "/admin/guias-traslado", icon: Truck },
  { id: "clients", label: "Clientes", href: "/admin/clientes", icon: Users },
  { id: "reports", label: "Reportes", href: "/admin/reportes", icon: ChartNoAxesCombined },
  { id: "documents", label: "Documentación", href: "/admin/documentacion", icon: Files },
  { id: "laboratory", label: "Laboratorio de operaciones", href: "/admin/laboratorio", icon: FlaskConical },
  { id: "settings", label: "Configuración", href: "/admin/envios", icon: Settings },
] as const;

export function activeAdminDestination(pathname: string) {
  if (pathname.startsWith("/admin/operaciones/")) return "requests";
  if (pathname === "/admin/solicitudes" || pathname.startsWith("/admin/solicitudes/")) return "requests";
  if (pathname.startsWith("/admin/clientes")) return "clients";
  if (pathname.startsWith("/admin/rendiciones")) return "sellers";
  return ADMIN_DESTINATIONS.find(item => item.href === pathname)?.id;
}
