import type { Metadata } from "next";
import PublicCatalog from "@/components/PublicCatalog";
import { catalogPreview } from "@/lib/publicSiteMetadata";

export const metadata: Metadata = {
  title: { absolute: "Catálogo de productos | Cuenta Hogar" },
  description: "Consultá productos para tu hogar, precios de contado, transferencia y tres cuotas con Visa por Getnet.",
  ...catalogPreview(),
};

export default function ProductsPage() {
  return <PublicCatalog />;
}
