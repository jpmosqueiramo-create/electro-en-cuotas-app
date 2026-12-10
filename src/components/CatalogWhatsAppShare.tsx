import { Share2 } from "lucide-react";
import { publicSiteOrigin } from "@/lib/publicSiteMetadata";

export default function CatalogWhatsAppShare({ productId, name }: { productId: string; name: string }) {
  const productUrl = new URL(`/servicio-de-compra/${encodeURIComponent(productId)}`, publicSiteOrigin);
  const message = `Mirá este producto del catálogo de Cuenta Hogar: ${name}\n${productUrl.href}`;

  return (
    <a
      className="catalog-whatsapp-share"
      href={`https://wa.me/?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Compartir por WhatsApp: ${name}`}
    >
      <Share2 aria-hidden="true" size={16} className="shrink-0" />
      <span>Compartir por WhatsApp</span>
    </a>
  );
}
