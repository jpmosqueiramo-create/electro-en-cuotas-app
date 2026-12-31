import type { Metadata } from "next";
import type { CatalogReferencePublic } from "./catalogReference";
import { catalogPhotoSize, embeddedCatalogPhoto } from "./embeddedCatalogPhoto";

export const publicSiteOrigin = "https://www.cuentahogar.com.ar";

const previewImage = {
  url: `${publicSiteOrigin}/vista-previa-cuenta-hogar.png`,
  width: 800,
  height: 800,
  alt: "Logo circular de Cuenta Hogar",
};

export function publicSitePreview(
  path: string,
  title: string,
  description: string,
  image: { url: string; alt: string } = previewImage,
): Pick<Metadata, "alternates" | "openGraph" | "twitter"> {
  const url = new URL(path, publicSiteOrigin).href;

  return {
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: "Cuenta Hogar",
      images: [image],
      locale: "es_AR",
      type: "website",
    },
    twitter: {
      card: "summary",
      title,
      description,
      images: [image],
    },
  };
}

type PreviewProduct = Pick<CatalogReferencePublic, "referenciaId" | "nombre" | "imagenUrls">;

function productImage(product: PreviewProduct) {
  if (embeddedCatalogPhoto(product.imagenUrls[0])) {
    return {
      url: `${publicSiteOrigin}/api/catalogo/${encodeURIComponent(product.referenciaId)}/vista-previa.jpg`,
      alt: product.nombre,
      width: catalogPhotoSize,
      height: catalogPhotoSize,
    };
  }
  for (const source of product.imagenUrls) {
    const value = source.trim();
    if (!/^(https?:\/\/|\/(?!\/))/i.test(value) || value.includes("\\")) continue;
    try {
      const url = new URL(value, publicSiteOrigin);
      if (!url.username && !url.password) return { url: url.href, alt: product.nombre };
    } catch {
      // Una URL mal formada no debe impedir que se comparta la ficha.
    }
  }
}

export function catalogPreview(product?: PreviewProduct) {
  return publicSitePreview(
    product ? `/productos/${encodeURIComponent(product.referenciaId)}` : "/productos",
    product ? product.nombre + " | Cuenta Hogar" : "Catálogo de productos | Cuenta Hogar",
    "Explorá productos para tu hogar y consultá precios y opciones de pago.",
    product && productImage(product),
  );
}
