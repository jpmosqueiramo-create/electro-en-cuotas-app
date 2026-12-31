import "../public-site.css";
import { Metadata } from "next";
import PublicCatalog from "@/components/PublicCatalog";
import { catalogPreview } from "@/lib/publicSiteMetadata";

export const metadata: Metadata = {
  title: { absolute: "Catálogo de productos | Cuenta Hogar" },
  description: "Consultá productos para tu hogar, precios de contado, transferencia y tres cuotas con Visa por Getnet. Gestión de compra por mandato.",
  keywords: [
    "Servicio de Compra Cuenta Hogar",
    "comprar en capital desde el interior",
    "gestion por mandato de compra",
    "plan de cuotas cuenta hogar",
    "recepcion en caba y envio al interior"
  ],
  ...catalogPreview(),
};

export default function ServicioDeCompraPage() {
  return <PublicCatalog />;
}
