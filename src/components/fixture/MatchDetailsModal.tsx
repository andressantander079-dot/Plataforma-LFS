"use client";

import { useEffect, useState } from "react";
import {
  Award,
  Calendar,
  CheckCircle2,
  MapPin,
  Share2,
  Shield,
  ShieldCheck,
  Star,
  X,
} from "lucide-react";
import {
  obtenerDetalleResultadoCompartibleAction,
  type DetalleResultadoCompartible,
} from "@/lib/actions/voley.actions";
import { useMatchShare } from "@/hooks/useMatchShare";
import { fechaCompletaConAnioArg } from "@/lib/core/rules/mensajeriaRules";

interface MatchDetailsModalProps {
  matchId: string;
  onClose: () => void;
}

/**
 * MODAL DE RESULTADOS Y PLACA COMPARTIBLE FVF (Designaciones Arbitrales y Portal de Clubes)
 * - Estética mobile-first glassmorphism sutil, áreas táctiles mínimas de 44px y cero desborde horizontal.
 * - Muestra escudos, marcador global, parciales por set, autoridades (1°/2° Árbitro y Planillero)
 *   y el bloque destacado con las hasta 4 tarjetas de Jugadores Destacados del encuentro.
 * - Botón Compartir genera y comparte/descarga la Placa Deportiva 600x800px (@2x).
 */
export default function MatchDetailsModal({ matchId, onClose }: MatchDetailsModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [match, setMatch] = useState<DetalleResultadoCompartible | null>(null);
  const { shareMatch, isSharing, feedback } = useMatchShare();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  useEffect(() => {
    let activo = true;
    void obtenerDetalleResultadoCompartibleAction(matchId).then((res) => {
      if (!activo) return;
      if (res.ok) {
        setMatch(res.data);
        setError(null);
      } else {
        setError(res.error);
      }
      setLoading(false);
    });
    return () => {
      activo = false;
    };
  }, [matchId]);

  const fechaTexto = match?.fechaProgramada
    ? `${fechaCompletaConAnioArg(match.fechaProgramada)} hs`
    : "Fecha oficial";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Detalle del resultado del partido"
      className="fixed inset-0 z-[140] bg-slate-950/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-white/10 rounded-t-3xl sm:rounded-3xl w-full max-h-[94dvh] sm:max-h-[90vh] max-w-2xl shadow-2xl overflow-hidden flex flex-col text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {loading ? (
          <div className="p-6 sm:p-8 space-y-6 animate-pulse">
            <div className="flex items-center justify-between">
              <div className="h-4 w-44 rounded bg-white/10" />
              <div className="h-10 w-10 rounded-full bg-white/10" />
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="h-20 w-20 rounded-full bg-white/10" />
              <div className="h-14 w-28 rounded-2xl bg-white/10" />
              <div className="h-20 w-20 rounded-full bg-white/10" />
            </div>
            <div className="h-24 w-full rounded-2xl bg-white/10" />
            <div className="grid grid-cols-2 gap-3">
              <div className="h-16 rounded-2xl bg-white/10" />
              <div className="h-16 rounded-2xl bg-white/10" />
            </div>
          </div>
        ) : error || !match ? (
          <div className="p-8 text-center space-y-4">
            <p className="text-sm font-bold text-rose-300">
              {error ?? "No se pudieron cargar los datos del partido."}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        ) : (
          <>
            {/* Encabezado */}
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/10 bg-slate-900/70 shrink-0">
              <div className="min-w-0">
                <p className="text-[#F97316] font-black text-[11px] sm:text-xs tracking-widest uppercase flex items-center gap-1.5 truncate">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{fechaTexto}</span>
                </p>
                <p className="text-slate-400 text-[11px] font-medium flex items-center gap-1.5 mt-1 truncate">
                  <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">
                    {match.sede} · {match.torneo} ({match.categoria} · {match.rama})
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar modal de resultado"
                className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Cuerpo scrolleable */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">
              {/* Sello de Homologación Administrativa si aplica */}
              {match.homologadoPorAdmin && (
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/25 px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-bold truncate">
                    {match.selloHomologacion ?? "Homologado oficialmente por Secretaría FVF"}
                  </span>
                </div>
              )}

              {/* Escudos y Marcador Central */}
              <div className="flex items-center justify-between gap-2 sm:gap-4">
                <div className="flex flex-col items-center flex-1 min-w-0">
                  <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-full bg-white/5 ring-1 ring-white/15 flex items-center justify-center p-2.5 shadow-lg shrink-0 overflow-hidden">
                    {match.homeEscudo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={match.homeEscudo}
                        alt={match.homeNombre}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Shield className="w-8 h-8 sm:w-11 sm:h-11 text-slate-600" />
                    )}
                  </div>
                  <h3 className="text-white font-bold text-center text-xs sm:text-base mt-2 line-clamp-2">
                    {match.homeNombre}
                  </h3>
                  {match.homeScore > match.awayScore && (
                    <span className="mt-1 text-[9px] uppercase font-black tracking-widest text-[#FB923C] bg-[#F97316]/15 px-2.5 py-0.5 rounded-full">
                      Ganador
                    </span>
                  )}
                </div>

                <div className="flex flex-col items-center shrink-0">
                  <span className="text-slate-400 font-black tracking-widest text-[9px] sm:text-[10px] uppercase mb-1">
                    {match.status === "wo" ? "W.O." : "Final"}
                  </span>
                  <div className="text-3xl sm:text-5xl font-black font-mono text-white px-4 sm:px-6 py-2 bg-black/40 rounded-2xl border border-white/10 shadow-inner">
                    {match.homeScore}{" "}
                    <span className="text-slate-500 font-light mx-0.5">-</span> {match.awayScore}
                  </div>
                </div>

                <div className="flex flex-col items-center flex-1 min-w-0">
                  <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-full bg-white/5 ring-1 ring-white/15 flex items-center justify-center p-2.5 shadow-lg shrink-0 overflow-hidden">
                    {match.awayEscudo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={match.awayEscudo}
                        alt={match.awayNombre}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Shield className="w-8 h-8 sm:w-11 sm:h-11 text-slate-600" />
                    )}
                  </div>
                  <h3 className="text-white font-bold text-center text-xs sm:text-base mt-2 line-clamp-2">
                    {match.awayNombre}
                  </h3>
                  {match.awayScore > match.homeScore && (
                    <span className="mt-1 text-[9px] uppercase font-black tracking-widest text-[#FB923C] bg-[#F97316]/15 px-2.5 py-0.5 rounded-full">
                      Ganador
                    </span>
                  )}
                </div>
              </div>

              {/* Tabla de Parciales por Set */}
              {match.setScores.length > 0 && (
                <div className="bg-black/35 rounded-2xl border border-white/10 overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm text-left">
                    <thead className="text-[9px] sm:text-[10px] uppercase font-black tracking-widest text-slate-400 bg-white/5">
                      <tr>
                        <th className="px-3.5 py-2.5 font-bold">Equipo</th>
                        {match.setScores.map((_, i) => (
                          <th
                            key={`h-${i}`}
                            className="px-2 py-2.5 text-center border-l border-white/10 font-bold"
                          >
                            Set {i + 1}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      <tr>
                        <td className="px-3.5 py-2.5 font-bold text-slate-200 truncate max-w-[160px]">
                          {match.homeNombre}
                        </td>
                        {match.setScores.map((setStr, i) => {
                          const [pts, ops] = setStr.split("-").map((n) => Number.parseInt(n, 10) || 0);
                          return (
                            <td
                              key={`sh-${i}`}
                              className={`px-2 py-2.5 text-center border-l border-white/10 font-mono ${
                                pts > ops ? "text-white font-black bg-white/[0.03]" : "text-slate-400"
                              }`}
                            >
                              {pts}
                            </td>
                          );
                        })}
                      </tr>
                      <tr>
                        <td className="px-3.5 py-2.5 font-bold text-slate-200 truncate max-w-[160px]">
                          {match.awayNombre}
                        </td>
                        {match.setScores.map((setStr, i) => {
                          const [ops, pts] = setStr.split("-").map((n) => Number.parseInt(n, 10) || 0);
                          return (
                            <td
                              key={`sa-${i}`}
                              className={`px-2 py-2.5 text-center border-l border-white/10 font-mono ${
                                pts > ops ? "text-white font-black bg-white/[0.03]" : "text-slate-400"
                              }`}
                            >
                              {pts}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* BLOQUE DE 4 JUGADORES DESTACADOS DEL ENCUENTRO */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black text-[#FB923C] uppercase tracking-widest flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5 fill-[#FB923C]" />
                    Jugadores Destacados del Encuentro
                  </span>
                  <span className="text-[10px] font-bold text-slate-400">
                    {match.destacados.length > 0 ? `${match.destacados.length} figuras` : "Sin registrar"}
                  </span>
                </div>

                {match.destacados.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {match.destacados.slice(0, 4).map((jug) => (
                      <div
                        key={jug.playerId}
                        className={`rounded-2xl border p-3 flex items-center gap-3 bg-white/[0.04] ${
                          jug.lado === "home"
                            ? "border-[#F97316]/35"
                            : "border-sky-400/35"
                        }`}
                      >
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center font-mono font-black text-sm shrink-0 overflow-hidden shadow ${
                            jug.lado === "home"
                              ? "bg-[#F97316] text-white"
                              : "bg-sky-600 text-white"
                          }`}
                        >
                          {jug.fotoUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={jug.fotoUrl}
                              alt={jug.nombre}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            `#${jug.numero}`
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-black text-white truncate">
                            {jug.nombre}
                          </p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-white/10 text-orange-300">
                              #{jug.numero}
                            </span>
                            {jug.escudoUrl && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={jug.escudoUrl}
                                alt={jug.equipoNombre}
                                className="w-3.5 h-3.5 object-contain shrink-0"
                              />
                            )}
                            <span className="text-[11px] font-semibold text-slate-300 truncate">
                              {jug.equipoNombre}
                            </span>
                          </div>
                        </div>
                        <Award className="w-4 h-4 text-[#FB923C] shrink-0" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-black/25 px-4 py-3 text-xs text-slate-400">
                    No se marcaron jugadores destacados en el cierre de esta planilla.
                  </div>
                )}
              </div>

              {/* Autoridades */}
              <div className="space-y-2">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">
                  Autoridades del Encuentro
                </span>
                <div className="bg-black/30 border border-white/10 rounded-2xl p-3.5 divide-y divide-white/10 text-xs">
                  <div className="flex justify-between items-center pb-2 gap-3">
                    <span className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">
                      1° Árbitro
                    </span>
                    <span className="text-slate-100 font-semibold truncate">
                      {match.firstRefereeName}
                    </span>
                  </div>
                  {match.secondRefereeName && (
                    <div className="flex justify-between items-center py-2 gap-3">
                      <span className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">
                        2° Árbitro
                      </span>
                      <span className="text-slate-100 font-semibold truncate">
                        {match.secondRefereeName}
                      </span>
                    </div>
                  )}
                  {match.scorerName && (
                    <div className="flex justify-between items-center pt-2 gap-3">
                      <span className="text-slate-400 uppercase tracking-wider text-[10px] font-bold">
                        Planillero/a
                      </span>
                      <span className="text-slate-100 font-semibold truncate">
                        {match.scorerName}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {feedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center gap-2 ${
                    feedback.tipo === "ok"
                      ? "bg-emerald-500/15 border border-emerald-400/30 text-emerald-200"
                      : "bg-rose-500/15 border border-rose-400/30 text-rose-200"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{feedback.texto}</span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-6 py-3.5 bg-slate-950/90 border-t border-white/10 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 border border-white/15 hover:bg-white/10 text-slate-300 hover:text-white rounded-xl text-xs font-black transition cursor-pointer"
              >
                Cerrar
              </button>

              <button
                type="button"
                disabled={isSharing}
                onClick={() => void shareMatch(match)}
                className="min-h-[44px] px-5 py-2 bg-[#F97316] hover:bg-orange-600 disabled:opacity-50 text-white rounded-xl text-xs font-black shadow-md shadow-orange-500/20 flex items-center gap-2 transition cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                {isSharing ? "Generando placa…" : "Compartir placa deportiva"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
