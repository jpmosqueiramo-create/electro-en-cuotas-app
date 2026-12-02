import type { Metadata } from "next";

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
): Pick<Metadata, "alternates" | "openGraph" | "twitter"> {
  const url = new URL(path, publicSiteOrigin).href;

  return {
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: "Cuenta Hogar",
      images: [previewImage],
      locale: "es_AR",
      type: "website",
    },
    twitter: {
      card: "summary",
      title,
      description,
      images: [previewImage],
    },
  };
}

export function catalogPreview(path = "/servicio-de-compra") {
  return publicSitePreview(
    path,
    "Catálogo | Cuenta Hogar",
    "Explorá los productos del catálogo y consultá las condiciones del servicio de compra por mandato.",
  );
}
