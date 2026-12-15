"use client";

import { motion } from "motion/react";
import { Shield, Sparkles } from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import type {
  HistorialCambioVoley,
  JugadorCanchaVoley,
  LadoEquipo,
  SetVoley,
  ZonaCancha,
} from "@/lib/core/rules/voleyRules";

function IconoPelotaVoley({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10" />
      <path d="M12 2a15.3 15.3 0 0 0-4 10 15.3 15.3 0 0 0 4 10" />
      <path d="M2 12h20" />
    </svg>
  );
}

export function colorContrasteTexto(hex: string): "#0F172A" | "#FFFFFF" {
  const limpio = hex.replace("#", "").trim();
  const full =
    limpio.length === 3
      ? limpio
          .split("")
          .map((c) => c + c)
          .join("")
      : limpio;
  if (full.length !== 6) return "#FFFFFF";
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return "#FFFFFF";
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance >= 0.42 ? "#0F172A" : "#FFFFFF";
}

interface CanchaVoleyProps {
  readOnly?: boolean;
  setActual: SetVoley;
  servingTeam: LadoEquipo | null;
  posHome: (JugadorCanchaVoley | null)[];
  posAway: (JugadorCanchaVoley | null)[];
  fullRosterHome: JugadorCanchaVoley[];
  fullRosterAway: JugadorCanchaVoley[];
  subHistory: HistorialCambioVoley[];
  isSidesSwapped: boolean;
  localNombre: string;
  visitanteNombre: string;
  coloresEquipo: {
    home: [string, string];
    away: [string, string];
  };
  colorLocalSecundario?: string;
  colorVisitanteSecundario?: string;
  canchaExpandida?: boolean;
  onAbrirR5: (team: LadoEquipo) => void;
  onClickJugador: (jugador: JugadorCanchaVoley, team: LadoEquipo) => void;
}

/**
 * CANCHA OFICIAL DE VOLEIBOL FVF (Zonas FIVB Z1–Z6 exactas)
 * - Lado izquierdo (red a la derecha):
 *     Fondo: Z5 (arriba), Z6 (medio), Z1 (abajo · saque)
 *     Red (3m): Z4 (arriba), Z3 (medio), Z2 (abajo)
 * - Lado derecho (red a la izquierda):
 *     Red (3m): Z2 (arriba), Z3 (medio), Z4 (abajo)
 *     Fondo: Z1 (arriba · saque), Z6 (medio), Z5 (abajo)
 * - Se expande automáticamente cuando los sidebars de planteles se minimizan.
 */
export function CanchaVoley({
  readOnly = false,
  setActual,
  servingTeam,
  posHome,
  posAway,
  fullRosterHome,
  fullRosterAway,
  subHistory,
  isSidesSwapped,
  localNombre,
  visitanteNombre,
  coloresEquipo,
  colorLocalSecundario,
  colorVisitanteSecundario,
  canchaExpandida = false,
  onAbrirR5,
  onClickJugador,
}: CanchaVoleyProps) {
  const leftTeam: LadoEquipo = isSidesSwapped ? "away" : "home";
  const rightTeam: LadoEquipo = isSidesSwapped ? "home" : "away";

  const obtenerSecundario = (team: LadoEquipo) =>
    team === "home"
      ? (colorLocalSecundario ?? coloresEquipo.home[1])
      : (colorVisitanteSecundario ?? coloresEquipo.away[1]);

  const mapByZona = (arr: (JugadorCanchaVoley | null)[]) => {
    const map = new Map<ZonaCancha, JugadorCanchaVoley>();
    for (const p of arr) {
      if (p?.zona) map.set(p.zona, p);
    }
    return map;
  };

  const leftMap = mapByZona(leftTeam === "home" ? posHome : posAway);
  const rightMap = mapByZona(rightTeam === "home" ? posHome : posAway);

  const leftEmpty = leftMap.size === 0 && setActual.home === 0 && setActual.away === 0;
  const rightEmpty = rightMap.size === 0 && setActual.home === 0 && setActual.away === 0;

  const renderCelda = (team: LadoEquipo, zona: ZonaCancha, map: Map<ZonaCancha, JugadorCanchaVoley>) => {
    const player = map.get(zona) ?? null;
    const esRed = zona === 4 || zona === 3 || zona === 2;
    const estaAlSaque = servingTeam === team && zona === 1;
    const primary = coloresEquipo[team][0];
    const secondary = obtenerSecundario(team);
    const contrast = colorContrasteTexto(primary);

    // Buscar si entró por sustitución regular para mostrar dorsal saliente
    let dorsalSaliente: number | null = null;
    if (player) {
      const cambiosReg = subHistory.filter((s) => s.team === team && !s.esAccionLibero);
      const ultimo = [...cambiosReg].reverse().find((s) => s.playerInId === player.id);
      if (ultimo) {
        const roster = team === "home" ? fullRosterHome : fullRosterAway;
        dorsalSaliente = roster.find((r) => r.id === ultimo.playerOutId)?.numero ?? null;
      }
    }

    return (
      <div
        key={`${team}-z${zona}`}
        className={`relative flex flex-col items-center justify-center p-1.5 transition-colors ${
          esRed ? "bg-orange-500/[0.04]" : ""
        }`}
      >
        {/* Marca de zona FIVB */}
        <span
          className={`pointer-events-none absolute top-1.5 left-2 text-[9px] font-black tracking-wider uppercase ${
            esRed ? "text-[#F97316]/70" : "text-slate-400/70"
          }`}
        >
          Z{zona}
          {zona === 4 ? " · Red" : zona === 1 ? " · Saque" : ""}
        </span>

        {!player ? (
          <div
            className={`${
              canchaExpandida ? "w-20 h-16" : "w-16 h-14"
            } rounded-2xl border-2 border-dashed border-slate-300/80 bg-white/60 flex items-center justify-center`}
          >
            <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
              Libre
            </span>
          </div>
        ) : (
          <TooltipFvf
            disabled={readOnly}
            texto={`#${player.numero} ${player.nombre} (Z${zona})`}
            detalle={
              player.esLibero
                ? "Líbero · Click para reemplazo o sanción (sale automático al llegar a Z4)"
                : "Click para sustituir, ingresar Líbero o aplicar tarjeta FIVB"
            }
          >
            <motion.button
              type="button"
              layout
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
              whileHover={readOnly ? undefined : { scale: 1.07, y: -2 }}
              whileTap={readOnly ? undefined : { scale: 0.95 }}
              onClick={() => !readOnly && onClickJugador(player, team)}
              className="relative flex flex-col items-center focus:outline-none group"
            >
              <div
                className={`${
                  canchaExpandida ? "w-20 h-16 text-3xl" : "w-16 h-14 text-2xl"
                } relative overflow-hidden rounded-2xl flex items-center justify-center font-black shadow-md border-2 border-b-4 transition-all ${
                  player.esLibero
                    ? "bg-gradient-to-br from-purple-600 to-fuchsia-700 text-white border-purple-900 ring-2 ring-purple-300"
                    : ""
                }`}
                style={
                  player.esLibero
                    ? undefined
                    : {
                        backgroundColor: primary,
                        color: contrast,
                        borderColor: secondary,
                        boxShadow: `0 6px 14px -4px rgba(15, 23, 42, 0.25), inset 0 0 0 1px rgba(255,255,255,0.18)`,
                      }
                }
              >
                {/* Franja/cuello superior del color secundario */}
                {!player.esLibero && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 inset-x-0 h-2 opacity-95"
                    style={{ backgroundColor: secondary }}
                  />
                )}
                <span className={!player.esLibero ? "relative z-[1] translate-y-[1px]" : undefined}>
                  {player.numero}
                </span>
              </div>

              {/* Badge Capitán */}
              {player.esCapitan && (
                <span className="absolute -bottom-1 right-0 bg-amber-400 text-[#1A2A44] text-[9px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white shadow">
                  C
                </span>
              )}

              {/* Badge Líbero */}
              {player.esLibero && (
                <span className="absolute -top-2 -left-2 bg-purple-900 text-purple-100 text-[8px] font-black px-1.5 py-0.5 rounded-full border border-white shadow uppercase">
                  L
                </span>
              )}

              {/* Badge Dorsal sustituido */}
              {dorsalSaliente !== null && !player.esLibero && (
                <span className="absolute -top-2 -left-2 bg-[#1A2A44] text-white text-[9px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white shadow">
                  {dorsalSaliente}
                </span>
              )}

              {/* Indicador animado de saque en Z1 */}
              {estaAlSaque && (
                <motion.span
                  animate={{ y: [0, -4, 0] }}
                  transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut" }}
                  className="absolute -top-3 -right-2 bg-[#F97316] text-white rounded-full p-1.5 shadow-lg border-2 border-white z-10"
                >
                  <IconoPelotaVoley size={13} />
                </motion.span>
              )}

              <span
                className={`mt-1.5 font-bold text-[#1A2A44] bg-white/95 border border-slate-200/80 px-2 py-0.5 rounded-full shadow-xs truncate ${
                  canchaExpandida ? "text-xs max-w-[110px]" : "text-[10px] max-w-[82px]"
                }`}
              >
                {player.nombre.split(" ")[0]}
              </span>
            </motion.button>
          </TooltipFvf>
        )}
      </div>
    );
  };

  return (
    <div
      className={`relative w-full rounded-3xl overflow-hidden border-[3px] border-[#1A2A44] shadow-xl bg-gradient-to-br from-amber-50/80 via-orange-50/40 to-amber-50/80 transition-all duration-300 ${
        canchaExpandida ? "aspect-[2.05/1] min-h-[380px]" : "aspect-[1.8/1] min-h-[300px]"
      } flex flex-row`}
    >
      {/* Etiquetas de equipos en la cabecera de la cancha */}
      <div className="pointer-events-none absolute top-2 left-3 z-10 flex items-center gap-1.5 bg-[#1A2A44]/90 text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shadow">
        <span
          className="w-3 h-3 rounded-full border-2 shrink-0"
          style={{
            backgroundColor: coloresEquipo[leftTeam][0],
            borderColor: obtenerSecundario(leftTeam),
          }}
        />
        <span className="truncate max-w-[140px]">
          {leftTeam === "home" ? localNombre : visitanteNombre}
        </span>
      </div>
      <div className="pointer-events-none absolute top-2 right-3 z-10 flex items-center gap-1.5 bg-[#1A2A44]/90 text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shadow">
        <span className="truncate max-w-[140px]">
          {rightTeam === "home" ? localNombre : visitanteNombre}
        </span>
        <span
          className="w-3 h-3 rounded-full border-2 shrink-0"
          style={{
            backgroundColor: coloresEquipo[rightTeam][0],
            borderColor: obtenerSecundario(rightTeam),
          }}
        />
      </div>

      {/* RED CENTRAL */}
      <div className="pointer-events-none absolute left-1/2 top-0 bottom-0 -translate-x-1/2 z-20 flex flex-col items-center justify-center">
        <div className="w-1.5 h-full bg-[#1A2A44] shadow-md relative">
          <div className="absolute inset-0 border-l-2 border-dashed border-white/60" />
        </div>
        <span className="absolute bg-[#1A2A44] text-[#F97316] text-[9px] font-black uppercase tracking-[0.2em] px-2 py-0.5 rounded-full shadow-lg border border-white/20 -rotate-90">
          RED
        </span>
      </div>

      {/* MITAD IZQUIERDA (Red a la derecha -> Col 1 Fondo Z5/Z6/Z1 · Col 2 Red Z4/Z3/Z2) */}
      <div className="relative flex-1 pt-8">
        {/* Línea de ataque 3m */}
        <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 border-l-2 border-dashed border-[#F97316]/45" />

        {leftEmpty && !readOnly && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/45 backdrop-blur-[1px]">
            <TooltipFvf
              texto={`Cargar formación inicial R5 (${leftTeam === "home" ? localNombre : visitanteNombre})`}
              detalle="Seleccioná los 6 titulares en Z1–Z6 y hasta 2 Líberos para iniciar el set"
            >
              <button
                type="button"
                onClick={() => onAbrirR5(leftTeam)}
                className="px-6 py-3.5 rounded-2xl font-black text-xs md:text-sm uppercase tracking-wider shadow-2xl border-2 hover:scale-105 active:scale-95 transition flex items-center gap-2 cursor-pointer"
                style={{
                  backgroundColor: coloresEquipo[leftTeam][0],
                  color: colorContrasteTexto(coloresEquipo[leftTeam][0]),
                  borderColor: obtenerSecundario(leftTeam),
                }}
              >
                <Sparkles className="w-4 h-4" />
                Cargar R5 {leftTeam === "home" ? "Local" : "Visita"}
              </button>
            </TooltipFvf>
          </div>
        )}

        <div className="h-full grid grid-cols-2 grid-rows-3 divide-y divide-slate-300/50">
          {/* Fila 1: Z5 (fondo arriba) | Z4 (red arriba) */}
          {renderCelda(leftTeam, 5, leftMap)}
          {renderCelda(leftTeam, 4, leftMap)}
          {/* Fila 2: Z6 (fondo centro) | Z3 (red centro) */}
          {renderCelda(leftTeam, 6, leftMap)}
          {renderCelda(leftTeam, 3, leftMap)}
          {/* Fila 3: Z1 (fondo abajo · saque) | Z2 (red abajo) */}
          {renderCelda(leftTeam, 1, leftMap)}
          {renderCelda(leftTeam, 2, leftMap)}
        </div>
      </div>

      {/* MITAD DERECHA (Red a la izquierda -> Col 1 Red Z2/Z3/Z4 · Col 2 Fondo Z1/Z6/Z5) */}
      <div className="relative flex-1 pt-8">
        {/* Línea de ataque 3m */}
        <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 border-l-2 border-dashed border-[#F97316]/45" />

        {rightEmpty && !readOnly && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/45 backdrop-blur-[1px]">
            <TooltipFvf
              texto={`Cargar formación inicial R5 (${rightTeam === "home" ? localNombre : visitanteNombre})`}
              detalle="Seleccioná los 6 titulares en Z1–Z6 y hasta 2 Líberos para iniciar el set"
            >
              <button
                type="button"
                onClick={() => onAbrirR5(rightTeam)}
                className="px-6 py-3.5 rounded-2xl font-black text-xs md:text-sm uppercase tracking-wider shadow-2xl border-2 hover:scale-105 active:scale-95 transition flex items-center gap-2 cursor-pointer"
                style={{
                  backgroundColor: coloresEquipo[rightTeam][0],
                  color: colorContrasteTexto(coloresEquipo[rightTeam][0]),
                  borderColor: obtenerSecundario(rightTeam),
                }}
              >
                <Shield className="w-4 h-4" />
                Cargar R5 {rightTeam === "home" ? "Local" : "Visita"}
              </button>
            </TooltipFvf>
          </div>
        )}

        <div className="h-full grid grid-cols-2 grid-rows-3 divide-y divide-slate-300/50">
          {/* Fila 1: Z2 (red arriba) | Z1 (fondo arriba · saque) */}
          {renderCelda(rightTeam, 2, rightMap)}
          {renderCelda(rightTeam, 1, rightMap)}
          {/* Fila 2: Z3 (red centro) | Z6 (fondo centro) */}
          {renderCelda(rightTeam, 3, rightMap)}
          {renderCelda(rightTeam, 6, rightMap)}
          {/* Fila 3: Z4 (red abajo) | Z5 (fondo abajo) */}
          {renderCelda(rightTeam, 4, rightMap)}
          {renderCelda(rightTeam, 5, rightMap)}
        </div>
      </div>
    </div>
  );
}
