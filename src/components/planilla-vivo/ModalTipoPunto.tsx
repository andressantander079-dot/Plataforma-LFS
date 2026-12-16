"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Zap,
  Shield,
  Flame,
  Volleyball,
  AlertOctagon,
  X,
  ArrowLeft,
  Lock,
} from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import {
  METADATA_ORIGEN_PUNTO,
  type JugadorCanchaVoley,
  type LadoEquipo,
  type OrigenPuntoVoley,
} from "@/lib/core/rules/voleyRules";
import { colorContrasteTexto } from "./CanchaVoley";

interface ModalTipoPuntoProps {
  abierto: boolean;
  equipoAnotador: LadoEquipo;
  nombreAnotador: string;
  nombreRival: string;
  colorAnotador: string;
  colorRival: string;
  /** Las 6 camisetas actualmente en cancha del equipo que anota */
  canchaAnotador: JugadorCanchaVoley[];
  /** Las 6 camisetas actualmente en cancha del equipo contrario (para Error rival) */
  canchaRival: JugadorCanchaVoley[];
  /** Jugador actualmente al saque (Z1) del equipo anotador */
  sacadorAnotador: JugadorCanchaVoley | null;
  onCancelar: () => void;
  onConfirmar: (resultado: {
    origen: OrigenPuntoVoley;
    scorerPlayerId: string | null;
    errorPlayerId: string | null;
  }) => void;
}

const ICONO_ORIGEN: Record<OrigenPuntoVoley, typeof Zap> = {
  saque_ace: Zap,
  bloqueo: Shield,
  remate: Flame,
  de_juego: Volleyball,
  error_rival: AlertOctagon,
};

/**
 * MODAL INTELIGENTE DE PUNTO — PLANILLA EN VIVO FVF
 * Se abre automáticamente cada vez que se suma +1 punto:
 *  - Saque/Ace: asigna directo al jugador al saque (Z1) en 1 clic.
 *  - Bloqueo / Remate / De juego: muestra las 6 camisetas en cancha del equipo anotador.
 *  - Error rival: muestra las 6 camisetas en cancha del equipo CONTRARIO (privado para ese club).
 */
export function ModalTipoPunto({
  abierto,
  nombreAnotador,
  nombreRival,
  colorAnotador,
  colorRival,
  canchaAnotador,
  canchaRival,
  sacadorAnotador,
  onCancelar,
  onConfirmar,
}: ModalTipoPuntoProps) {
  const [origenElegido, setOrigenElegido] = useState<OrigenPuntoVoley | null>(null);

  const cerrarLimpio = () => {
    setOrigenElegido(null);
    onCancelar();
  };

  const elegirOrigen = (origen: OrigenPuntoVoley) => {
    if (origen === "saque_ace") {
      // Asigna automáticamente el punto a quien está sacando (Z1)
      setOrigenElegido(null);
      onConfirmar({
        origen: "saque_ace",
        scorerPlayerId: sacadorAnotador?.id ?? null,
        errorPlayerId: null,
      });
      return;
    }
    setOrigenElegido(origen);
  };

  const esErrorRival = origenElegido === "error_rival";
  const camisetasMostrar = esErrorRival ? canchaRival : canchaAnotador;
  const colorCamisetas = esErrorRival ? colorRival : colorAnotador;
  const contrasteCamisetas = colorContrasteTexto(colorCamisetas);

  return (
    <AnimatePresence>
      {abierto && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[110] bg-[#1A2A44]/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={cerrarLimpio}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
          >
            {/* Encabezado */}
            <div className="bg-gradient-to-r from-[#1A2A44] to-[#243B61] px-6 py-4 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#F97316]">
                  +1 Punto · {nombreAnotador}
                </p>
                <h3 className="font-serif text-lg font-black leading-tight mt-0.5">
                  {!origenElegido
                    ? "¿Cómo se convirtió el punto?"
                    : esErrorRival
                      ? `¿Quién cometió el error en ${nombreRival}?`
                      : `¿Quién realizó el ${METADATA_ORIGEN_PUNTO[origenElegido].etiqueta.toLowerCase()}?`}
                </h3>
              </div>
              <TooltipFvf texto="Cancelar sin sumar el punto" posicion="left">
                <button
                  type="button"
                  onClick={cerrarLimpio}
                  className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </TooltipFvf>
            </div>

            {/* PASO 1: 5 OPCIONES DE ORIGEN DEL PUNTO */}
            {!origenElegido ? (
              <div className="p-5 flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(["saque_ace", "bloqueo", "remate", "de_juego", "error_rival"] as OrigenPuntoVoley[]).map(
                    (clave, idx) => {
                      const cfg = METADATA_ORIGEN_PUNTO[clave];
                      const Icono = ICONO_ORIGEN[clave];
                      const anchoCompleto = idx === 4;
                      return (
                        <TooltipFvf
                          key={clave}
                          texto={cfg.etiqueta}
                          detalle={cfg.descripcion}
                          className={anchoCompleto ? "sm:col-span-2 w-full" : "w-full"}
                        >
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.97 }}
                            onClick={() => elegirOrigen(clave)}
                            className={`w-full rounded-2xl bg-gradient-to-r ${cfg.colorBoton} p-4 text-left shadow-md hover:brightness-105 transition flex items-center gap-3 cursor-pointer`}
                          >
                            <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                              <Icono className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="block font-black text-sm uppercase tracking-wide">
                                {cfg.etiqueta}
                              </span>
                              <span className="block text-[11px] opacity-90 leading-snug mt-0.5">
                                {clave === "saque_ace"
                                  ? sacadorAnotador
                                    ? `Auto-asigna a #${sacadorAnotador.numero} ${sacadorAnotador.nombre.split(" ")[0]} (Z1)`
                                    : "Auto-asigna al jugador al saque (Z1)"
                                  : clave === "error_rival"
                                    ? `Elegir camiseta de ${nombreRival}`
                                    : `Elegir camiseta de ${nombreAnotador}`}
                              </span>
                            </div>
                          </motion.button>
                        </TooltipFvf>
                      );
                    }
                  )}
                </div>
              </div>
            ) : (
              /* PASO 2: SELECCIÓN DE LAS 6 CAMISETAS EN CANCHA */
              <div className="p-5 flex flex-col gap-4">
                {esErrorRival && (
                  <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
                    <Lock className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Dato privado del club:</strong> este error solo será visible en la
                      pestaña <em>&ldquo;De mi equipo&rdquo;</em> de {nombreRival} (el rival nunca lo ve).
                    </span>
                  </div>
                )}

                {camisetasMostrar.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                    No hay camisetas cargadas en cancha todavía. Podés registrar el punto sin jugador asignado.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3">
                    {camisetasMostrar
                      .slice()
                      .sort((a, b) => (a.zona ?? 9) - (b.zona ?? 9))
                      .map((j) => (
                        <TooltipFvf
                          key={j.id}
                          texto={`Seleccionar a #${j.numero} ${j.nombre}`}
                          detalle={
                            esErrorRival
                              ? "Registrar error propio en la estadística privada de este jugador"
                              : `Sumar punto de ${METADATA_ORIGEN_PUNTO[origenElegido].etiqueta} a este jugador`
                          }
                          className="w-full"
                        >
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.05, y: -2 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => {
                              const elegido = origenElegido;
                              setOrigenElegido(null);
                              onConfirmar({
                                origen: elegido,
                                scorerPlayerId: esErrorRival ? null : j.id,
                                errorPlayerId: esErrorRival ? j.id : null,
                              });
                            }}
                            className="w-full rounded-2xl border-2 border-slate-200 hover:border-[#F97316] bg-white p-3 flex flex-col items-center gap-1.5 shadow-sm hover:shadow-md transition cursor-pointer"
                          >
                            <div className="relative">
                              <div
                                className={`w-14 h-12 rounded-xl flex items-center justify-center font-black text-2xl shadow-sm border-b-4 ${
                                  j.esLibero
                                    ? "bg-purple-600 text-white border-purple-900"
                                    : "border-black/20"
                                }`}
                                style={
                                  j.esLibero
                                    ? undefined
                                    : {
                                        backgroundColor: colorCamisetas,
                                        color: contrasteCamisetas,
                                      }
                                }
                              >
                                {j.numero}
                              </div>
                              {j.zona && (
                                <span className="absolute -top-2 -right-2 bg-[#1A2A44] text-white text-[9px] font-black px-1.5 py-0.5 rounded-full border border-white">
                                  Z{j.zona}
                                </span>
                              )}
                            </div>
                            <span className="text-xs font-bold text-[#1A2A44] truncate max-w-full">
                              {j.nombre.split(" ")[0]}
                            </span>
                          </motion.button>
                        </TooltipFvf>
                      ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setOrigenElegido(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Cambiar tipo
                  </button>
                  <TooltipFvf
                    texto="Sumar el punto sin asignar jugador"
                    detalle="Útil si no se alcanzó a identificar el dorsal en una jugada rápida"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const elegido = origenElegido;
                        setOrigenElegido(null);
                        onConfirmar({
                          origen: elegido,
                          scorerPlayerId: null,
                          errorPlayerId: null,
                        });
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition cursor-pointer"
                    >
                      Sumar sin dorsal
                    </button>
                  </TooltipFvf>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
