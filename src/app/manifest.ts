import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Cuenta Hogar",
    short_name: "Cuenta Hogar",
    description: "Consultá el catálogo, gestioná tus compras y coordiná tus envíos con Cuenta Hogar.",
    lang: "es-AR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#FAF9F5",
    theme_color: "#111318",
    icons: [
      { src: "/icono-cuenta-hogar.png", sizes: "192x192", type: "image/png" },
      { src: "/icono-cuenta-hogar-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icono-cuenta-hogar-adaptable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
