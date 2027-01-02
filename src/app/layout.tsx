import { PublicAnalytics } from "@/components/PublicAnalytics";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import InstalledAppLaunch from "@/components/InstalledAppLaunch";
import FloatingWhatsApp from "@/components/FloatingWhatsApp";
import { publicSiteOrigin, publicSitePreview } from "@/lib/publicSiteMetadata";

const manrope = localFont({
  src: "./fonts/manrope/Manrope[wght].ttf",
  variable: "--font-manrope",
  display: "swap",
  weight: "500 800",
});

const sourceSans = localFont({
  src: "./fonts/sourcesans3/SourceSans3[wght].ttf",
  variable: "--font-source-sans",
  display: "swap",
  weight: "400 700",
});

export const viewport: Viewport = { themeColor: "#111318" };

export const metadata: Metadata = {
  applicationName: "Cuenta Hogar",
  appleWebApp: { capable: true, title: "Cuenta Hogar", statusBarStyle: "default" },
  icons: {
    apple: { url: "/apple-touch-icon.png", type: "image/png", sizes: "180x180" },
  },
  metadataBase: new URL(publicSiteOrigin),
  title: {
    default: "Cuenta Hogar | Envíos Low Cost y Servicio de Compra",
    template: "%s | Cuenta Hogar"
  },
  description: "Servicio de Envíos Low Cost desde Buenos Aires hacia el interior, recepción de compras en CABA (Caracas 1101), gestión de compras en nombre y por cuenta del cliente.",
  keywords: [
    "Envíos Low Cost CABA",
    "transporte propio buenos aires",
    "compras en once envio al interior",
    "mandato de compra caba",
    "electrodomesticos en cuotas sin tarjeta",
    "mandato de compra en el interior",
    "Cuenta Hogar",
    "Loop Gestión Integral SRL"
  ],
  authors: [{ name: "LOOP GESTIÓN INTEGRAL S.R.L." }],
  creator: "LOOP GESTIÓN INTEGRAL S.R.L.",
  publisher: "LOOP GESTIÓN INTEGRAL S.R.L.",
  ...publicSitePreview(
    "/",
    "Cuenta Hogar | Envíos y servicio de compra",
    "Recepción de compras en CABA, transporte al interior y gestión de compras por mandato.",
  ),
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1
    }
  }
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  "name": "Cuenta Hogar - Loop Gestión Integral S.R.L.",
  "image": `${publicSiteOrigin}/vista-previa-cuenta-hogar.png`,
  "url": publicSiteOrigin,
  "telephone": "+5491125659686",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "Caracas 1101",
    "addressLocality": "Ciudad Autónoma de Buenos Aires",
    "addressRegion": "CABA",
    "postalCode": "C1416AOS",
    "addressCountry": "AR"
  },
  "geo": {
    "@type": "GeoCoordinates",
    "latitude": "-34.617478",
    "longitude": "-58.468205"
  },
  "openingHoursSpecification": {
    "@type": "OpeningHoursSpecification",
    "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    "opens": "08:00",
    "closes": "20:00"
  },
  "priceRange": "$$",
  "description": "Envíos Low Cost desde CABA al interior, recepción en Caracas 1101, transporte propio y gestión de compras por mandato."
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${manrope.variable} ${sourceSans.variable}`}>
      <head>
        <link rel="preconnect" href="https://firestore.googleapis.com" />
        <link rel="preconnect" href="https://firebasestorage.googleapis.com" />
        <link rel="dns-prefetch" href="https://firestore.googleapis.com" />
        <link rel="dns-prefetch" href="https://firebasestorage.googleapis.com" />
        <link rel="preload" href="/logo-cuenta-hogar-oficial.png" as="image" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body
        className="font-sans antialiased bg-[#F7F3EC] text-[#1F2928] selection:bg-[#173E3B] selection:text-white"
      >
        <AuthProvider>
          <InstalledAppLaunch />
          {children}
          <PublicAnalytics />
          <FloatingWhatsApp />
        </AuthProvider>
      </body>
    </html>
  );
}
