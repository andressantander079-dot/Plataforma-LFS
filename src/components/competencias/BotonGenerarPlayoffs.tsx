"use client";

import { useState, useTransition } from "react";
import { GitBranch, Loader2, AlertTriangle, AlertCircle } from "lucide-react";
import { generarPlayoffs } from "@/lib/actions/competencias.actions";
import { TooltipFvf } from "@/components/ui/TooltipFvf";

/**
 * Botón que genera la primera llave de Play-Offs (cuartos/semifinales/final)
 * a partir de la tabla federativa FVF de la fase regular (sistema 3-2-1-0 y
 * jerarquía oficial de desempate). Presenta aviso destacado ante Empate Absoluto.
 */
export function BotonGenerarPlayoffs({
  competitionId,
  faseRegularCompleta,
  formatoSetsPlayoff = 5,
}: {
  competitionId: string;
  faseRegularCompleta: boolean;
  formatoSetsPlayoff?: 3 | 5;
}) {
  const [error, setError] = useState<string | null>(null);
  const [empateAbsoluto, setEmpateAbsoluto] = useState(false);
  const [equiposEmpatados, setEquiposEmpatados] = useState<{ teamId: string; nombre: string }[]>([]);
  const [pendiente, startTransition] = useTransition();

  const etiquetaFormato =
    formatoSetsPlayoff === 3 ? "Al mejor de 3 sets (Bo3)" : "Al mejor de 5 sets (Bo5)";

  return (
    <div className="flex flex-col items-center gap-3 w-full max-w-xl">
      <div className="inline-flex items-center gap-2 rounded-full border border-[#F97316]/30 bg-orange-50 px-3 py-1 text-[11px] font-bold text-[#1A2A44]">
        <span className="w-2 h-2 rounded-full bg-[#F97316]" />
        Formato de Play-Offs: {etiquetaFormato}
      </div>

      <TooltipFvf
        texto="Generar llaves de Play-Offs"
        detalle={
          faseRegularCompleta
            ? `Cruza a los clasificados según la tabla federativa FVF (${etiquetaFormato}).`
            : "Se habilita cuando todos los partidos de fase regular estén confirmados."
        }
        posicion="top"
      >
        <button
          type="button"
          disabled={pendiente || !faseRegularCompleta}
          onClick={() => {
            if (
              window.confirm(
                `¿Generar las llaves de Play-Offs (${etiquetaFormato})? Se toman los clasificados de la tabla federativa FVF (3-2-1-0 y desempate oficial) y se arman los cruces. No se puede deshacer.`
              )
            ) {
              setError(null);
              setEmpateAbsoluto(false);
              setEquiposEmpatados([]);
              startTransition(async () => {
                const res = (await generarPlayoffs(competitionId)) as {
                  error?: string;
                  ok?: boolean;
                  empateAbsoluto?: boolean;
                  equiposEmpatados?: { teamId: string; nombre: string }[];
                };
                if (res.error) {
                  setError(res.error);
                  const esEmpateAbsoluto =
                    Boolean(res.empateAbsoluto) ||
                    res.error.toLowerCase().includes("empate absoluto");
                  setEmpateAbsoluto(esEmpateAbsoluto);
                  if (Array.isArray(res.equiposEmpatados)) {
                    setEquiposEmpatados(res.equiposEmpatados);
                  }
                }
              });
            }
          }}
          className="px-6 py-3 rounded-xl bg-[#1A2A44] text-white text-sm font-bold hover:bg-[#1A2A44]/90 transition disabled:opacity-40 shadow-md flex items-center gap-2"
        >
          {pendiente ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <GitBranch className="w-4 h-4 text-[#F97316]" />
          )}
          Generar llaves de Play-Offs
        </button>
      </TooltipFvf>

      {error && empateAbsoluto && (
        <div
          role="alert"
          className="w-full rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-left shadow-sm flex flex-col gap-2"
        >
          <div className="flex items-center gap-2 text-amber-900 font-black text-xs uppercase tracking-wide">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            Empate Absoluto detectado — Definición Administrativa FVF requerida
          </div>
          <p className="text-xs font-semibold text-amber-950 leading-relaxed">{error}</p>
          {equiposEmpatados.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {equiposEmpatados.map((eq) => (
                <span
                  key={eq.teamId}
                  className="text-[11px] font-bold bg-amber-200/80 text-amber-950 rounded-full px-2.5 py-0.5"
                >
                  {eq.nombre}
                </span>
              ))}
            </div>
          )}
          <p className="text-[11px] text-amber-800 leading-relaxed">
            Los equipos igualaron los 6 criterios deportivos oficiales (PTS → PG → Cociente Sets →
            Cociente Tantos → Duelo Directo → Diferencia de Tantos). Administración debe resolver
            el orden de clasificación por reglamento antes de volver a generar las llaves.
          </p>
        </div>
      )}

      {error && !empateAbsoluto && (
        <p className="text-xs font-semibold text-red-600 flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </p>
      )}

      {!faseRegularCompleta && (
        <p className="text-xs text-slate-400">
          Se habilita cuando todos los partidos de la fase regular estén confirmados.
        </p>
      )}
    </div>
  );
}
