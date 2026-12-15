"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { BarChart3 } from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";

const DrawerResultadoPartido = dynamic(
  () =>
    import("./DrawerResultadoPartido").then((m) => m.DrawerResultadoPartido),
  { ssr: false }
);

interface BotonVerResultadoPublicoProps {
  matchId: string;
  etiqueta?: string;
}

/**
 * Trigger cliente liviano para abrir el panel deslizante de tarjetas con foto
 * desde páginas servidor como el Fixture público o En Vivo.
 */
export function BotonVerResultadoPublico({
  matchId,
  etiqueta = "Ver figuras y estadísticas",
}: BotonVerResultadoPublicoProps) {
  const [abierto, setAbierto] = useState(false);

  return (
    <>
      <TooltipFvf
        texto="Ver tarjetas con foto del partido"
        detalle="Abre el panel deslizante con Máximo Anotador, Bloqueo, Saque y Remate"
      >
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="inline-flex items-center gap-1.5 text-[11px] font-black text-[#F97316] bg-orange-50 hover:bg-[#F97316] hover:text-white border border-orange-200 hover:border-[#F97316] rounded-xl px-3 py-1 transition cursor-pointer shadow-xs"
        >
          <BarChart3 className="w-3.5 h-3.5" />
          {etiqueta}
        </button>
      </TooltipFvf>

      {abierto && (
        <DrawerResultadoPartido
          matchId={matchId}
          onClose={() => setAbierto(false)}
        />
      )}
    </>
  );
}
