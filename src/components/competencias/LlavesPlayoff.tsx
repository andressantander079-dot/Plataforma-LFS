import { GitBranch, Trophy } from "lucide-react";
import { NOMBRE_ETAPA, ORDEN_ETAPA, type Etapa } from "@/lib/core/competencias/playoff";

/**
 * LLAVES DE PLAY-OFFS FVF (solo lectura)
 * Muestra las rondas eliminatorias ordenadas (cuartos → semis → final),
 * con marcador en sets, parciales (si existen), formato Bo3/Bo5 y ganador resaltado.
 * Se usa en el panel admin y en la web pública.
 */

export interface ParcialSetLlave {
  numero: number;
  home: number;
  away: number;
}

export interface PartidoLlave {
  id: string;
  stage: Etapa;
  stage_order: number | null;
  homeNombre: string;
  awayNombre: string;
  home_score: number | null;
  away_score: number | null;
  result_confirmed: boolean;
  formato_sets?: 3 | 5 | null;
  parciales?: ParcialSetLlave[];
}

function ganadorDel(p: PartidoLlave): "home" | "away" | null {
  if (!p.result_confirmed || p.home_score === null || p.away_score === null) return null;
  if (p.home_score > p.away_score) return "home";
  if (p.away_score > p.home_score) return "away";
  return null;
}

export function LlavesPlayoff({
  partidos,
  formatoSetsPlayoff,
}: {
  partidos: PartidoLlave[];
  formatoSetsPlayoff?: 3 | 5;
}) {
  if (partidos.length === 0) return null;

  const porEtapa = new Map<Etapa, PartidoLlave[]>();
  for (const p of partidos) {
    if (!porEtapa.has(p.stage)) porEtapa.set(p.stage, []);
    porEtapa.get(p.stage)!.push(p);
  }
  const etapas: [Etapa, PartidoLlave[]][] = Array.from(porEtapa.entries())
    .sort((a, b) => ORDEN_ETAPA[a[0]] - ORDEN_ETAPA[b[0]])
    .map(([etapa, lista]) => [
      etapa,
      [...lista].sort((a, b) => (a.stage_order ?? 0) - (b.stage_order ?? 0)),
    ]);

  return (
    <div className="flex flex-col gap-4">
      {formatoSetsPlayoff && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
          <span className="font-semibold text-[#1A2A44]">
            Formato base de Play-Offs:{" "}
            <strong className="text-[#F97316]">
              Al mejor de {formatoSetsPlayoff} sets (Bo{formatoSetsPlayoff})
            </strong>
          </span>
          <span className="text-[11px] text-slate-500">
            Sets regulares a 25 pts (dif. 2) · Tie-break a 15 pts (dif. 2)
          </span>
        </div>
      )}

      {etapas.map(([etapa, lista]) => (
        <section
          key={etapa}
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm"
        >
          <div className="px-4 py-2.5 bg-[#1A2A44] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              {etapa === "final" ? (
                <Trophy className="w-3.5 h-3.5 text-[#F97316]" />
              ) : (
                <GitBranch className="w-3.5 h-3.5 text-[#F97316]" />
              )}
              {NOMBRE_ETAPA[etapa]}
            </span>
            {formatoSetsPlayoff && (
              <span className="text-[10px] font-bold bg-white/10 text-orange-200 rounded-full px-2 py-0.5 normal-case tracking-normal">
                Al mejor de {formatoSetsPlayoff} sets
              </span>
            )}
          </div>
          <ul className="divide-y divide-slate-100">
            {lista.map((p) => {
              const ganador = ganadorDel(p);
              const formatoPartido = p.formato_sets ?? formatoSetsPlayoff ?? null;
              return (
                <li key={p.id} className="px-4 py-3 flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 text-sm">
                    <span
                      className={`flex-1 text-right truncate ${
                        ganador === "home"
                          ? "font-black text-[#1A2A44]"
                          : ganador === "away"
                            ? "text-slate-400"
                            : "font-bold text-[#1A2A44]"
                      }`}
                    >
                      {p.homeNombre}
                      {ganador === "home" && (
                        <Trophy className="inline w-3.5 h-3.5 ml-1 text-[#F97316]" />
                      )}
                    </span>
                    {p.home_score !== null && p.away_score !== null ? (
                      <span
                        title="Marcador en sets"
                        className="shrink-0 font-black bg-slate-100 rounded-lg px-3 py-0.5 text-[#1A2A44]"
                      >
                        {p.home_score} - {p.away_score}
                      </span>
                    ) : (
                      <span className="shrink-0 text-slate-400 font-bold text-xs px-2">VS</span>
                    )}
                    <span
                      className={`flex-1 truncate ${
                        ganador === "away"
                          ? "font-black text-[#1A2A44]"
                          : ganador === "home"
                            ? "text-slate-400"
                            : "font-bold text-[#1A2A44]"
                      }`}
                    >
                      {ganador === "away" && (
                        <Trophy className="inline w-3.5 h-3.5 mr-1 text-[#F97316]" />
                      )}
                      {p.awayNombre}
                    </span>
                    {formatoPartido && (
                      <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-[#1A2A44] border border-slate-200">
                        Bo{formatoPartido}
                      </span>
                    )}
                  </div>

                  {p.parciales && p.parciales.length > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-semibold text-slate-500">
                      {p.parciales.map((s) => (
                        <span
                          key={s.numero}
                          className="bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 tabular-nums"
                        >
                          S{s.numero}: {s.home}-{s.away}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
