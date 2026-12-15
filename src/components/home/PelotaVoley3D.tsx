"use client";

import dynamic from "next/dynamic";

const PelotaVoley3DScene = dynamic(() => import("./PelotaVoley3DScene"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center">
      <div className="relative w-48 h-48 rounded-full bg-gradient-to-br from-[#F97316]/25 via-[#1A2A44] to-slate-900 border border-white/15 flex items-center justify-center shadow-2xl">
        <div className="absolute inset-0 rounded-full border-2 border-[#F97316]/40 animate-ping opacity-25" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo-fvf.png"
          alt="FVF"
          className="w-24 h-24 object-contain opacity-90"
        />
      </div>
    </div>
  ),
});

/**
 * Wrapper lazy sin SSR de la pelota de vóley 3D interactiva del Hero FVF.
 * Permite arrastrar y girar la pelota con el mouse o el dedo.
 */
export function PelotaVoley3D() {
  return (
    <div className="relative w-full max-w-[300px] sm:max-w-none mx-auto h-[230px] sm:h-[340px] lg:h-[420px] select-none touch-pan-y">
      {/* Halo atmosférico detrás de la escena WebGL */}
      <div className="pointer-events-none absolute inset-6 rounded-full bg-radial from-[#F97316]/25 via-[#1A2A44]/20 to-transparent blur-3xl" />
      <PelotaVoley3DScene />
      <div className="pointer-events-none hidden sm:block absolute bottom-2 left-1/2 -translate-x-1/2 bg-white/10 backdrop-blur-md border border-white/15 text-[10px] font-bold uppercase tracking-widest text-slate-200 px-3 py-1 rounded-full whitespace-nowrap">
        Arrastrá para girar en 3D
      </div>
    </div>
  );
}
