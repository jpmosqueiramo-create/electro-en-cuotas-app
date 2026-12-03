import "./public-site.css";
import { Metadata } from "next";
import HomeTechCatalog from "@/components/HomeTechCatalog";

const title = "Cuenta Hogar | Gestión de compras, logística y soluciones para tu hogar";
const description = "Cuenta Hogar te acompaña en tus compras y envíos desde Capital Federal hacia el interior. Gestión de compras por mandato, Envíos Low Cost y atención cercana. Tu hogar cuenta con nosotros.";
const url = "https://www.cuentahogar.com.ar/";
const image = `${url}logo-cuenta-hogar-oficial.png`;

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: url },
  openGraph: {
    title,
    description,
    url,
    siteName: "Cuenta Hogar",
    images: [{ url: image, alt: "Logo de Cuenta Hogar" }],
    locale: "es_AR",
    type: "website",
  },
  twitter: { card: "summary_large_image", title, description, images: [image] },
};

export default function HomePage() {
  return <HomeTechCatalog />;
}
