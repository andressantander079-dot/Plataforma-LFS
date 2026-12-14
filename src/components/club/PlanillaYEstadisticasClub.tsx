"use client";

import { useState, type ReactNode } from "react";
import { FileBadge, BarChart3 } from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";

interface PlanillaYEstadisticasClubProps {
  vistaInicial?: "planilla" | "estadisticas";
  planillaNode: ReactNode;
  estadisticasNode: ReactNode;
}

/**
 * SWITCHER DE APARTADO PLANILLAS DEL CLUB (FVF):
 * Permite alternar con 1 clic entre:
 *  1) Planilla Oficial (la que descargan e imprimen)
 *  2) Estadísticas del Partido (tarjetas con foto + pestañas Del partido / De mi equipo / Rival)
 */
export function PlanillaYEstadisticasClub({
  vistaInicial = "planilla",
  planillaNode,
  estadisticasNode,
}: PlanillaYEstadisticasClubProps) {
  const [vista, setVista] = useState<"planilla" | "estadisticas">(vistaInicial);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-2xl p-1.5 shadow-sm w-fit print:hidden">
        <TooltipFvf
          texto="Ver y descargar la Planilla Oficial"
          detalle="Acta reglamentaria imprimible con firmas y QR de validación FVF"
        >
          <button
            type="button"
            onClick={() => setVista("planilla")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
              vista === "planilla"
                ? "bg-[#1A2A44] text-white shadow"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <FileBadge className="w-4 h-4 text-[#F97316]" />
            Planilla Oficial
          </button>
        </TooltipFvf>

        <TooltipFvf
          texto="Abrir Estadísticas del Partido"
          detalle="Tarjetas con foto de máximos anotadores, bloqueos, aces y tus errores privados"
        >
          <button
            type="button"
            onClick={() => setVista("estadisticas")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
              vista === "estadisticas"
                ? "bg-[#F97316] text-white shadow"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Estadísticas del Partido
          </button>
        </TooltipFvf>
      </div>

      {vista === "planilla" ? planillaNode : estadisticasNode}
    </div>
  );
}
