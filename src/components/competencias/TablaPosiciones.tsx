import {
  calcularCocienteFederativo,
  type FilaTabla,
  type FilaTablaVoley,
} from "@/lib/core/competencias/tabla";

/**
 * TABLA DE POSICIONES OFICIAL — FEDERACIÓN DE VOLEIBOL FUEGUINA (FVF)
 * Componente compartido: detalle del torneo (admin), panel del club y /posiciones pública.
 * Sistema federativo 3-2-1-0 sin empates con cocientes de sets y tantos.
 */

export type FilaTablaFederativa = FilaTablaVoley;

export interface FilaTablaConNombre extends FilaTabla {
  nombre: string;
}

export interface TablaPosicionesProps {
  /** Filas federativas de Voleibol FVF calculadas con `calculateStandings`. */
  filasFederativas?: FilaTablaVoley[];
  /**
   * Prop retrocompatible: acepta directamente `FilaTablaVoley[]` o el formato legacy `FilaTablaConNombre[]`.
   */
  filas?: (FilaTablaVoley | FilaTablaConNombre)[];
  /** Formato de sets del torneo (3 o 5) para resaltar en la leyenda. */
  formatoSets?: 3 | 5;
  /** Muestra la leyenda del sistema 3-2-1-0 y criterios de desempate FVF (default: true). */
  mostrarLeyenda?: boolean;
  /** @deprecated Ignorado en Voleibol FVF. Se conserva solo por retrocompatibilidad de firma. */
  vallaId?: string | null;
}

function esFilaVoley(fila: FilaTablaVoley | FilaTablaConNombre): fila is FilaTablaVoley {
  return "setsFavor" in fila && "cocienteSets" in fila;
}

function normalizarFila(fila: FilaTablaVoley | FilaTablaConNombre): FilaTablaVoley {
  if (esFilaVoley(fila)) return fila;
  return {
    teamId: fila.teamId,
    nombre: fila.nombre,
    puntos: fila.puntos,
    pj: fila.pj,
    pg: fila.pg,
    pp: fila.pp,
    setsFavor: fila.gf,
    setsContra: fila.gc,
    cocienteSets: calcularCocienteFederativo(fila.gf, fila.gc),
    puntosFavor: 0,
    puntosContra: 0,
    cocienteTantos: 0,
    diferenciaPuntos: fila.dif,
  };
}

function formatearCociente(favor: number, contra: number, cociente: number): string {
  if (contra === 0) {
    return favor > 0 ? "MAX" : "—";
  }
  if (cociente >= 999999) return "MAX";
  return cociente.toFixed(3);
}

export function TablaPosiciones({
  filasFederativas,
  filas,
  formatoSets,
  mostrarLeyenda = true,
}: TablaPosicionesProps) {
  const fuente = filasFederativas ?? filas ?? [];
  const filasVoley: FilaTablaVoley[] = fuente.map(normalizarFila);

  if (filasVoley.length === 0) {
    return (
      <p className="text-sm text-slate-400 text-center py-6">
        Todavía no hay equipos en esta tabla.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full min-w-[700px] text-xs sm:text-sm border-collapse">
          <thead>
            <tr className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <th className="text-left py-2.5 pl-3 pr-2 font-bold w-9">#</th>
              <th className="sticky left-0 z-10 bg-slate-50 text-left py-2.5 px-2.5 font-bold shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                Equipo
              </th>
              <th className="text-center py-2.5 px-2 font-bold" title="Partidos Jugados">
                PJ
              </th>
              <th className="text-center py-2.5 px-2 font-bold" title="Partidos Ganados">
                PG
              </th>
              <th className="text-center py-2.5 px-2 font-bold" title="Partidos Perdidos">
                PP
              </th>
              <th className="text-center py-2.5 px-2 font-bold" title="Sets a Favor">
                SF
              </th>
              <th className="text-center py-2.5 px-2 font-bold" title="Sets en Contra">
                SC
              </th>
              <th className="text-center py-2.5 px-2 font-bold whitespace-nowrap" title="Cociente de Sets (SF / SC)">
                Coc. Sets
              </th>
              <th className="text-center py-2.5 px-2 font-bold" title="Tantos a Favor">
                PF
              </th>
              <th className="text-center py-2.5 px-2 font-bold" title="Tantos en Contra">
                PC
              </th>
              <th className="text-center py-2.5 px-2 font-bold whitespace-nowrap" title="Cociente de Tantos (PF / PC)">
                Coc. Tantos
              </th>
              <th
                className="text-center py-2.5 pl-2 pr-3 font-black text-[#1A2A44] bg-orange-50/70"
                title="Puntos Federativos FVF (3-2-1-0)"
              >
                PTS
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filasVoley.map((fila, idx) => {
              const esLider = idx === 0 && fila.pj > 0;
              const cocSets = formatearCociente(fila.setsFavor, fila.setsContra, fila.cocienteSets);
              const cocTantos = formatearCociente(
                fila.puntosFavor,
                fila.puntosContra,
                fila.cocienteTantos
              );
              const rowBg = esLider ? "bg-[#FFF7ED]" : "bg-white hover:bg-slate-50/80";
              const stickyBg = esLider ? "bg-[#FFF7ED]" : "bg-white group-hover:bg-slate-50";

              return (
                <tr key={fila.teamId} className={`group transition-colors ${rowBg}`}>
                  <td className="py-2.5 pl-3 pr-2 font-mono font-bold text-slate-400">
                    {esLider ? (
                      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#F97316] text-white text-[11px] font-black">
                        {idx + 1}
                      </span>
                    ) : (
                      idx + 1
                    )}
                  </td>
                  <td
                    className={`sticky left-0 z-10 py-2.5 px-2.5 font-bold text-[#1A2A44] max-w-[165px] sm:max-w-[240px] truncate shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)] transition-colors ${stickyBg}`}
                    title={fila.nombre}
                  >
                    {fila.nombre}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-600">{fila.pj}</td>
                  <td className="py-2.5 px-2 text-center font-mono font-semibold text-emerald-700">
                    {fila.pg}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-500">{fila.pp}</td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                    {fila.setsFavor}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-500">
                    {fila.setsContra}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                    {cocSets === "MAX" ? (
                      <span className="inline-block text-[10px] font-black tracking-wide text-[#1A2A44] bg-slate-100 px-1.5 py-0.5 rounded">
                        MAX
                      </span>
                    ) : (
                      cocSets
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                    {fila.puntosFavor}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-500">
                    {fila.puntosContra}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                    {cocTantos === "MAX" ? (
                      <span className="inline-block text-[10px] font-black tracking-wide text-[#1A2A44] bg-slate-100 px-1.5 py-0.5 rounded">
                        MAX
                      </span>
                    ) : (
                      cocTantos
                    )}
                  </td>
                  <td className="py-2.5 pl-2 pr-3 text-center bg-orange-50/50">
                    <span className="inline-block min-w-[28px] px-2 py-0.5 rounded-lg bg-[#1A2A44] text-[#F97316] font-mono font-black text-xs sm:text-sm">
                      {fila.puntos}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {mostrarLeyenda && (
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-[11px] text-slate-600 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-black uppercase tracking-wider text-[10px] text-[#1A2A44]">
              Sistema FVF 3-2-1-0 (sin empates):
            </span>
            {formatoSets === 3 ? (
              <span>
                <strong className="text-[#1A2A44]">2-0</strong> = 3 pts / 0 pts ·{" "}
                <strong className="text-[#1A2A44]">2-1</strong> = 2 pts ganador / 1 pt perdedor.
              </span>
            ) : formatoSets === 5 ? (
              <span>
                <strong className="text-[#1A2A44]">3-0 / 3-1</strong> = 3 pts / 0 pts ·{" "}
                <strong className="text-[#1A2A44]">3-2</strong> = 2 pts ganador / 1 pt perdedor.
              </span>
            ) : (
              <span>
                <strong className="text-[#1A2A44]">3-0 / 3-1 o 2-0</strong> = 3 pts ganador / 0 pts
                perdedor · <strong className="text-[#1A2A44]">3-2 o 2-1</strong> = 2 pts ganador /
                1 pt perdedor.
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500">
            <span className="font-bold uppercase tracking-wider text-[#1A2A44]">
              Desempate oficial:
            </span>
            <span>
              PTS → PG → Cociente Sets (SF/SC) → Cociente Tantos (PF/PC) → Duelo Directo → Dif.
              Tantos (PF-PC).
            </span>
            <span className="text-slate-400">
              · MAX indica cociente perfecto sin sets/tantos en contra.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
