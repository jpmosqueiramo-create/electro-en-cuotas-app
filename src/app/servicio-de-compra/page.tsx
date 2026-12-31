import "../public-site.css";
import type { Metadata } from "next";
import PurchaseService from "@/components/PurchaseService";
import { publicSitePreview } from "@/lib/publicSiteMetadata";

const title = "Servicio de compra | Cuenta Hogar";
const description = "Solicitá una propuesta para gestionar tu compra por mandato en Capital Federal y coordinar la entrega en tu localidad.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  ...publicSitePreview("/servicio-de-compra", title, description),
};

export default function ServicioDeCompraPage() {
  return <PurchaseService />;
}
