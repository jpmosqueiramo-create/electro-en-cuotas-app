import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingIncludes: {
    "/api/admin/documentacion/modelos-contingencia": ["./src/assets/contract-contingency/*.pdf"],
  },
  // Conservar fichas y filtros de los enlaces compartidos antes de separar Productos.
  async redirects() {
    return [
      { source: "/servicio-de-compra/:id", destination: "/productos/:id", permanent: true },
      ...["q", "tipo", "marca", "orden", "seleccion"].map(key => ({
        source: "/servicio-de-compra",
        has: [{ type: "query" as const, key }],
        destination: "/productos",
        permanent: true,
      })),
    ];
  },
  async headers() {
    return ['/completar-datos/:path*','/aceptacion-final'].map(source => ({ source, headers: [
      {key:'Cache-Control',value:'no-store'}, {key:'Referrer-Policy',value:'no-referrer'},
      {key:'X-Content-Type-Options',value:'nosniff'}, {key:'X-Robots-Tag',value:'noindex, nofollow, noarchive'},
    ] }));
  },
  images: {
    unoptimized: true
  }
};

export default nextConfig;
