"use client";

import { useState } from "react";
import { Eye } from "lucide-react";
import MatchDetailsModal from "@/components/fixture/MatchDetailsModal";

/**
 * Botón interactivo para el Portal de Clubes que abre el Modal de Resultados
 * con los 4 Jugadores Destacados y la Placa Deportiva Compartible FVF.
 */
export function BotonResultadoCompartibleClub({ matchId }: { matchId: string }) {
  const [abierto, setAbierto] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        title="Ver resultado oficial, 4 jugadores destacados y compartir placa deportiva"
        className="shrink-0 min-h-[32px] inline-flex items-center gap-1 text-[10px] font-bold text-[#1A2A44] bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg px-2.5 py-1 transition-colors cursor-pointer"
      >
        <Eye className="w-3.5 h-3.5 text-[#F97316]" /> Compartir
      </button>
      {abierto && (
        <MatchDetailsModal matchId={matchId} onClose={() => setAbierto(false)} />
      )}
    </>
  );
}
