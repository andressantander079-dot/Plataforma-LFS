"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X, Check, Shield } from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import type { JugadorCanchaVoley, LadoEquipo, ZonaCancha } from "@/lib/core/rules/voleyRules";
import { colorContrasteTexto } from "./CanchaVoley";

interface ModalR5VoleyProps {
  abierto: boolean;
  team: LadoEquipo;
  teamNombre: string;
  setNumero: number;
  colorPrimario: string;
  plantelDisponible: JugadorCanchaVoley[];
  onCerrar: () => void;
  onConfirmar: (titularesEnCancha: JugadorCanchaVoley[], liberosIds: string[]) => void;
}

const ORDEN_ZONA_VISUAL: { zona: ZonaCancha; romano: string; detalle: string }[] = [
  { zona: 4, romano: "Z4 (IV)", detalle: "Delantero izquierdo · Red" },
  { zona: 3, romano: "Z3 (III)", detalle: "Delantero centro · Red" },
  { zona: 2, romano: "Z2 (II)", detalle: "Delantero derecho · Red" },
  { zona: 5, romano: "Z5 (V)", detalle: "Zaguero izquierdo" },
  { zona: 6, romano: "Z6 (VI)", detalle: "Zaguero centro" },
  { zona: 1, romano: "Z1 (I)", detalle: "Zaguero derecho · Al saque" },
];

const SECUENCIA_CARGA: ZonaCancha[] = [1, 2, 3, 4, 5, 6];

/**
 * MODAL R5 DIGITAL — Formación Inicial del Set (FVF)
 * Carga 6 titulares con sus zonas oficiales Z1–Z6 + hasta 2 Líberos reglamentarios.
 */
export function ModalR5Voley({
  abierto,
  teamNombre,
  setNumero,
  colorPrimario,
  plantelDisponible,
  onCerrar,
  onConfirmar,
}: ModalR5VoleyProps) {
  const [asignados, setAsignados] = useState<Partial<Record<ZonaCancha, JugadorCanchaVoley>>>({});
  const [libero1, setLibero1] = useState<JugadorCanchaVoley | null>(null);
  const [libero2, setLibero2] = useState<JugadorCanchaVoley | null>(null);
  const [casillaActiva, setCasillaActiva] = useState<ZonaCancha | "lib1" | "lib2">(1);
  const [aviso, setAviso] = useState<string | null>(null);

  const contraste = colorContrasteTexto(colorPrimario);

  const idsUsados = new Set<string>([
    ...Object.values(asignados)
      .filter((p): p is JugadorCanchaVoley => Boolean(p))
      .map((p) => p.id),
    ...(libero1 ? [libero1.id] : []),
    ...(libero2 ? [libero2.id] : []),
  ]);

  const libres = plantelDisponible.filter((p) => !idsUsados.has(p.id));
  const completos = SECUENCIA_CARGA.every((z) => Boolean(asignados[z]));

  const elegirJugador = (p: JugadorCanchaVoley) => {
    setAviso(null);
    if (casillaActiva === "lib1") {
      setLibero1(p);
      setCasillaActiva("lib2");
      return;
    }
    if (casillaActiva === "lib2") {
      setLibero2(p);
      return;
    }

    const siguientes = { ...asignados, [casillaActiva]: { ...p, zona: casillaActiva, esLibero: false } };
    setAsignados(siguientes);

    const proximaLibre = SECUENCIA_CARGA.find((z) => !siguientes[z]);
    if (proximaLibre) setCasillaActiva(proximaLibre);
    else setCasillaActiva("lib1");
  };

  const confirmar = () => {
    if (!completos) {
      setAviso("Completá las 6 zonas (Z1 a Z6) antes de confirmar la formación.");
      return;
    }
    const titulares = SECUENCIA_CARGA.map((z) => ({ ...asignados[z]!, zona: z, esLibero: false }));
    const liberosIds = [libero1?.id, libero2?.id].filter((id): id is string => Boolean(id));

    const dorsales = [...titulares, ...(libero1 ? [libero1] : []), ...(libero2 ? [libero2] : [])].map(
      (j) => j.numero
    );
    const repetido = dorsales.find((n, idx) => dorsales.indexOf(n) !== idx);
    if (repetido !== undefined) {
      setAviso(`El dorsal #${repetido} está repetido en la formación.`);
      return;
    }

    onConfirmar(titulares, liberosIds);
    setAsignados({});
    setLibero1(null);
    setLibero2(null);
    setCasillaActiva(1);
    onCerrar();
  };

  return (
    <AnimatePresence>
      {abierto && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[105] bg-[#1A2A44]/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-6"
          onClick={onCerrar}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200"
          >
            {/* Header */}
            <div
              className="px-6 py-4 flex items-center justify-between gap-3 shrink-0"
              style={{ backgroundColor: colorPrimario, color: contraste }}
            >
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.2em] opacity-85">
                  R5 Digital · Set {setNumero}
                </p>
                <h3 className="font-serif text-xl font-black leading-tight">{teamNombre}</h3>
              </div>
              <TooltipFvf texto="Cerrar sin guardar R5" posicion="left">
                <button
                  type="button"
                  onClick={onCerrar}
                  className="p-2 rounded-full bg-white/20 hover:bg-white/30 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </TooltipFvf>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 bg-slate-50">
              {/* Lista disponible */}
              <div className="md:col-span-5 bg-white border-b md:border-b-0 md:border-r border-slate-200 p-4 flex flex-col gap-2.5 max-h-[340px] md:max-h-none overflow-y-auto">
                <p className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Plantel disponible ({libres.length})
                </p>
                {libres.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-6 text-center">
                    Todos los jugadores convocados ya fueron asignados.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {libres.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => elegirJugador(p)}
                        className="w-full flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 hover:border-[#F97316] hover:bg-orange-50/40 transition text-left cursor-pointer"
                      >
                        <span
                          className="w-9 h-9 rounded-lg flex items-center justify-center font-black text-sm shrink-0"
                          style={{ backgroundColor: `${colorPrimario}1A`, color: colorPrimario }}
                        >
                          #{p.numero}
                        </span>
                        <span className="text-xs font-bold text-[#1A2A44] flex-1 truncate">
                          {p.nombre}
                        </span>
                        {p.esLibero && (
                          <span className="text-[9px] font-black uppercase bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded">
                            Líbero
                          </span>
                        )}
                        {p.esCapitan && (
                          <span className="text-[9px] font-black uppercase bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                            Cap
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Hoja R5 */}
              <div className="md:col-span-7 p-5 flex flex-col gap-4 items-center justify-center">
                <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-4 relative">
                  <div className="w-full flex items-center justify-center mb-3">
                    <span className="text-[10px] font-black uppercase tracking-[0.2em] bg-red-50 text-red-600 border border-red-200 px-4 py-0.5 rounded-full">
                      ─── RED (Zona delantera) ───
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    {ORDEN_ZONA_VISUAL.map(({ zona, romano, detalle }) => {
                      const jug = asignados[zona];
                      const activa = casillaActiva === zona;
                      return (
                        <TooltipFvf key={zona} texto={romano} detalle={detalle} className="w-full">
                          <div
                            onClick={() => setCasillaActiva(zona)}
                            className={`w-full aspect-[4/3] rounded-xl border-2 p-2 flex flex-col items-center justify-center relative cursor-pointer transition ${
                              activa
                                ? "border-[#F97316] bg-orange-50/50 ring-2 ring-[#F97316]/30"
                                : jug
                                  ? "border-slate-300 bg-slate-50"
                                  : "border-dashed border-slate-300 bg-white hover:border-slate-400"
                            }`}
                          >
                            {jug && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAsignados((prev) => {
                                    const copy = { ...prev };
                                    delete copy[zona];
                                    return copy;
                                  });
                                  setCasillaActiva(zona);
                                }}
                                className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center shadow"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                            <span className="text-[9px] font-black text-slate-400 uppercase">
                              {romano}
                            </span>
                            {jug ? (
                              <>
                                <span
                                  className="font-black text-lg leading-tight"
                                  style={{ color: colorPrimario }}
                                >
                                  #{jug.numero}
                                </span>
                                <span className="text-[10px] font-bold text-slate-600 truncate max-w-full">
                                  {jug.nombre.split(" ")[0]}
                                </span>
                              </>
                            ) : (
                              <span className="text-[10px] text-slate-300 font-bold mt-1">
                                Elegir…
                              </span>
                            )}
                          </div>
                        </TooltipFvf>
                      );
                    })}
                  </div>

                  {/* Casillas de Líberos */}
                  <div className="mt-4 pt-3 border-t border-slate-100">
                    <p className="text-[10px] font-black uppercase tracking-wider text-purple-700 mb-2 flex items-center gap-1">
                      <Shield className="w-3.5 h-3.5" /> Líberos designados (opcional · máx. 2 · nunca en red)
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {(["lib1", "lib2"] as const).map((slot, idx) => {
                        const lib = slot === "lib1" ? libero1 : libero2;
                        const activa = casillaActiva === slot;
                        return (
                          <div
                            key={slot}
                            onClick={() => setCasillaActiva(slot)}
                            className={`rounded-xl border-2 px-3 py-2 flex items-center justify-between cursor-pointer transition ${
                              activa
                                ? "border-purple-500 bg-purple-50 ring-2 ring-purple-200"
                                : "border-purple-200/70 bg-purple-50/30"
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="block text-[9px] font-black uppercase text-purple-500">
                                Líbero {idx + 1}
                              </span>
                              <span className="text-xs font-bold text-purple-950 truncate block">
                                {lib ? `#${lib.numero} ${lib.nombre.split(" ")[0]}` : "Seleccionar…"}
                              </span>
                            </div>
                            {lib && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (slot === "lib1") setLibero1(null);
                                  else setLibero2(null);
                                }}
                                className="p-1 text-purple-400 hover:text-red-500"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {aviso && (
                  <p className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 px-3 py-2 rounded-xl w-full max-w-md text-center">
                    {aviso}
                  </p>
                )}

                <div className="flex items-center gap-2 w-full max-w-md justify-end">
                  <button
                    type="button"
                    onClick={onCerrar}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <TooltipFvf
                    texto="Confirmar formación R5 en la cancha"
                    detalle="Posiciona las 6 camisetas en Z1–Z6 y registra los líberos en el banco"
                  >
                    <button
                      type="button"
                      disabled={!completos}
                      onClick={confirmar}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#F97316] to-[#EA580C] text-white text-xs font-black uppercase tracking-wider shadow-md hover:brightness-105 disabled:opacity-40 transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" /> Confirmar R5
                    </button>
                  </TooltipFvf>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
