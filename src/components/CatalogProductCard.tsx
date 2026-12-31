import Image from "next/image";
import Link from "next/link";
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
  const selected = image || imagenUrls[0] || fallback;

  return (
    <article className="catalog-card" data-public-reference={id}>
      <div className="catalog-card-media">
        <div className="catalog-card-tools">
          {highlight === "destacado" && <span><Star size={13} fill="currentColor" aria-hidden />Destacado</span>}
          {highlight === "oportunidad" && <span><Tag size={13} aria-hidden />Oportunidad</span>}
          <CatalogWhatsAppShare productId={id} name={nombre} className="catalog-card-share" />
        </div>
        <Link href={href} prefetch={false} className="catalog-card-image" tabIndex={-1} aria-hidden="true">
          <Image width={400} height={300} unoptimized src={selected} alt={nombre}
            onError={event => {
              if (!event.currentTarget.src.endsWith(fallback)) event.currentTarget.src = fallback;
            }}
          />
        </Link>
        {imagenUrls.length > 1 && (
          <div className="catalog-card-thumbs">
            {imagenUrls.map((url, index) => (
              <button key={index} type="button" aria-label={`Imagen ${index + 1} de ${nombre}`}
                aria-pressed={url === selected} onClick={() => onImage(url)}>
                <Image width={36} height={36} unoptimized src={url} alt="" />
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
