import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Las server actions reciben fotos y documentos (inscripción de jugadores,
  // firmas de pases): 1 MB por defecto no alcanza → 30 MB.
  experimental: {
    serverActions: {
      bodySizeLimit: "30mb",
    },
    // Tree-shaking automático en dev y build para librerías grandes con muchos exports
    optimizePackageImports: [
      "lucide-react",
      "motion",
      "three",
      "@react-three/fiber",
      "@react-three/drei",
      "qrcode.react",
    ],
    // Caché persistente en disco de Turbopack entre reinicios de dev/build
    turbopackFileSystemCacheForDev: true,
    turbopackFileSystemCacheForBuild: true,
    // En desarrollo, compila imports dinámicos (Three.js, Excel, modales) solo cuando se abren
    turbopackLazyDynamicImports: true,
  },
};

export default nextConfig;
