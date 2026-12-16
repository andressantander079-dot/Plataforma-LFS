"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { X, ExternalLink, Share2, Check, Loader2, Medal } from "lucide-react";
import { obtenerResultadoPublicoConTarjetas } from "@/lib/actions/home.actions";
import { EstadisticasPartidoVoley } from "@/components/estadisticas/EstadisticasPartidoVoley";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import type { EstadisticasPartidoCompletas, SetVoley } from "@/lib/core/rules/voleyRules";

interface DrawerResultadoPartidoProps {
  matchId: string | null;
  onClose: () => void;
}

type DatosResultado = {
  partido: {
    matchId: string;
    torneo: string;
    categoria: string;
    localNombre: string;
    visitanteNombre: string;
    homeTeamId: string;
    awayTeamId: string;
    setsLocal: number;
    setsVisitante: number;
    sets: SetVoley[];
  };
  estadisticas: EstadisticasPartidoCompletas;
};

/**
 * PANEL DESLIZANTE DE RESULTADOS Y TARJETAS PÓSTER CON FOTO (PÚBLICO FVF)
 * - En celulares (< md): Bottom Sheet nativo (92dvh, bordes redondeados arriba, manija táctil).
 * - En tablet/desktop (md+): Panel lateral deslizante derecho.
 * - Bloquea el scroll del fondo, usa overscroll-contain y respeta safe-area-inset-bottom.
 */
const suscribirMovil = (cb: () => void) => {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(max-width: 767px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const snapshotMovil = () =>
  typeof window !== "undefined" ? window.matchMedia("(max-width: 767px)").matches : false;

export function DrawerResultadoPartido({ matchId, onClose }: DrawerResultadoPartidoProps) {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [datos, setDatos] = useState<DatosResultado | null>(null);
  const [copiado, setCopiado] = useState(false);
  const esMovil = useSyncExternalStore(suscribirMovil, snapshotMovil, () => false);

  // Bloquear scroll del documento detrás del drawer/sheet mientras está abierto
  useEffect(() => {
    if (!matchId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [matchId]);

  useEffect(() => {
    if (!matchId) return;

    let activo = true;
    const cargar = async () => {
      setCargando(true);
      setError(null);
      try {
        const res = await obtenerResultadoPublicoConTarjetas(matchId);
        if (!activo) return;
        if (res.ok && res.partido && res.estadisticas) {
          setDatos({ partido: res.partido, estadisticas: res.estadisticas });
        } else {
          setError(res.error ?? "No se pudieron cargar las estadísticas de este partido.");
        }
      } catch {
        if (activo) setError("Ocurrió un error al consultar el resultado.");
      } finally {
        if (activo) setCargando(false);
      }
    };

    void cargar();
    return () => {
      activo = false;
    };
  }, [matchId]);

  const datosVisibles = matchId && datos?.partido.matchId === matchId ? datos : null;
  const errorVisible = matchId ? error : null;

  useEffect(() => {
    if (!matchId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [matchId, onClose]);

  const copiarLink = async () => {
    if (!matchId) return;
    try {
      const url = `${window.location.origin}/resultados/${matchId}`;
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2200);
    } catch {
      // ignorar
    }
  };

  return (
    <AnimatePresence>
      {matchId && (
        <div
          className="fixed inset-0 z-[70] flex items-end md:items-stretch md:justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Estadísticas y figuras del partido"
        >
          {/* Backdrop con desenfoque */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0A1324]/75 backdrop-blur-sm"
          />

          {/* Bottom Sheet en móvil / Panel lateral en desktop */}
          <motion.aside
            initial={esMovil ? { y: "100%" } : { x: "100%" }}
            animate={esMovil ? { y: 0 } : { x: 0 }}
            exit={esMovil ? { y: "100%" } : { x: "100%" }}
            transition={{ type: "spring", stiffness: 330, damping: 34 }}
            className="relative z-10 w-full md:max-w-5xl bg-slate-50 h-[92dvh] md:h-full rounded-t-3xl md:rounded-none overflow-hidden shadow-2xl border-t md:border-t-0 md:border-l border-white/15 flex flex-col"
          >
            {/* Cabecera fija */}
            <div className="shrink-0 bg-[#1A2A44]/98 backdrop-blur-md text-white px-4 sm:px-5 pt-2.5 pb-3.5 md:py-4 border-b border-white/10">
              {/* Manija visual solo móvil */}
              <div className="md:hidden w-12 h-1.5 rounded-full bg-white/25 mx-auto mb-3" />

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-[#F97316] flex items-center justify-center shadow shrink-0">
                    <Medal className="w-4 h-4 text-white" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-widest text-[#F97316] truncate">
                      Figuras y Estadísticas FVF
                    </p>
                    <p className="text-xs sm:text-sm font-black truncate">
                      {datosVisibles
                        ? `${datosVisibles.partido.localNombre} vs ${datosVisibles.partido.visitanteNombre}`
                        : "Cargando partido..."}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <TooltipFvf
                    texto="Copiar enlace del partido"
                    detalle="Copia el link público para compartir en WhatsApp o Instagram"
                    posicion="bottom"
                  >
                    <button
                      type="button"
                      onClick={copiarLink}
                      aria-label="Copiar enlace para compartir"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition cursor-pointer"
                    >
                      {copiado ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-400" />
                          <span className="hidden sm:inline">Copiado</span>
                        </>
                      ) : (
                        <>
                          <Share2 className="w-4 h-4" />
                          <span className="hidden sm:inline">Compartir</span>
                        </>
                      )}
                    </button>
                  </TooltipFvf>

                  <TooltipFvf
                    texto="Abrir página completa"
                    detalle="Abre el resultado en su propia página pública compartible"
                    posicion="bottom"
                  >
                    <Link
                      href={`/resultados/${matchId}`}
                      onClick={onClose}
                      aria-label="Abrir página completa del resultado"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-[#F97316] hover:bg-orange-500 text-xs font-black text-white transition shadow"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span className="hidden sm:inline">Ver página</span>
                    </Link>
                  </TooltipFvf>

                  <TooltipFvf
                    texto="Cerrar panel"
                    detalle="Volver a la pantalla anterior"
                    posicion="left"
                  >
                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex items-center justify-center size-11 rounded-xl bg-white/10 hover:bg-red-500/80 text-white transition cursor-pointer"
                      aria-label="Cerrar panel de estadísticas"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </TooltipFvf>
                </div>
              </div>
            </div>

            {/* Cuerpo scrolleable con overscroll-contain y safe-area */}
            <div
              className="p-4 sm:p-6 flex-1 overflow-y-auto overscroll-contain"
              style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}
            >
              {cargando ? (
                <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
                  <Loader2 className="w-8 h-8 animate-spin text-[#F97316]" />
                  <p className="text-xs font-bold uppercase tracking-wider text-center">
                    Cargando tarjetas y estadísticas del partido...
                  </p>
                </div>
              ) : errorVisible ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                  {errorVisible}
                </div>
              ) : datosVisibles ? (
                <EstadisticasPartidoVoley
                  partido={datosVisibles.partido}
                  estadisticas={datosVisibles.estadisticas}
                  miLado={null}
                  esAdmin={false}
                />
              ) : null}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
