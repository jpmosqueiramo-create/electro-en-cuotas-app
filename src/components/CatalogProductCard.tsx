import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ChevronDown, Star, Tag } from "lucide-react";
import type { PublicOfferReference } from "@/lib/catalogOfferProjection";
import CatalogWhatsAppShare from "./CatalogWhatsAppShare";
import { StoreOffer } from "./StoreOffer";

type Props = {
  product: PublicOfferReference;
  query: string;
  highlight: string;
  image?: string;
  onImage: (url: string) => void;
};

const fallback = "/logo-cuenta-hogar-oficial.png";

export default function CatalogProductCard({ product, query, highlight, image, onImage }: Props) {
  const { referenciaId: id, nombre, imagenUrls, descripcion, storePrices } = product;
  const href = `/productos/${encodeURIComponent(id)}${query ? "?" + query : ""}`;
  const [failed, setFailed] = useState<string[]>([]);
  const available = imagenUrls.filter(url => url && !failed.includes(url));
  const selected = image && available.includes(image) ? image : available[0] || fallback;
  const discard = (url: string) => {
    if (url !== fallback) setFailed(previous => previous.includes(url) ? previous : [...previous, url]);
  };

  return (
    <article className="catalog-card" data-public-reference={id}>
      <div className="catalog-card-media">
        <div className="catalog-card-tools">
          {highlight === "destacado" && <span><Star size={13} fill="currentColor" aria-hidden />Destacado</span>}
          {highlight === "oportunidad" && <span><Tag size={13} aria-hidden />Oportunidad</span>}
          <CatalogWhatsAppShare productId={id} name={nombre} className="catalog-card-share" />
        </div>
        <Link href={href} prefetch={false} className="catalog-card-image" tabIndex={-1} aria-hidden="true">
          <Image width={400} height={300} unoptimized src={selected} alt={nombre} onError={() => discard(selected)} />
        </Link>
        {available.length > 1 && (
          <div className="catalog-card-thumbs">
            {available.map((url, index) => (
              <button key={index} type="button" aria-label={`Imagen ${index + 1} de ${nombre}`}
                aria-pressed={url === selected} onClick={() => onImage(url)}>
                <Image width={36} height={36} unoptimized src={url} alt="" onError={() => discard(url)} />
              </button>
            ))}
          </div>
        )}
      </div>
      <h3><Link href={href}>{nombre}</Link></h3>
      <StoreOffer name={nombre} id={id} prices={storePrices} />
      {descripcion && (
        <details className="public-details">
          <summary>Características<ChevronDown size={17} aria-hidden /></summary>
          <p>{descripcion}</p>
        </details>
      )}
    </article>
  );
}
