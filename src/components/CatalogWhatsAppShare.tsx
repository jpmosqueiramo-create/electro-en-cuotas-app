import { Share2 } from "lucide-react";
import { catalogShareUrl } from "@/lib/catalogShareUrl";

export default function CatalogWhatsAppShare({ productId, name, className = "catalog-whatsapp-share" }: { productId: string; name: string; className?: string }) {
  const productUrl = catalogShareUrl(productId);
  const message = `Mirá este producto del catálogo de Cuenta Hogar: ${name}\n${productUrl}`;

  return (
    <a
      className={className}
      href={`https://wa.me/?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener noreferrer"
      title="Compartir por WhatsApp"
      aria-label={`Compartir por WhatsApp: ${name}`}
    >
      <Share2 aria-hidden="true" size={16} className="shrink-0" />
      <span>Compartir por WhatsApp</span>
    </a>
  );
}
