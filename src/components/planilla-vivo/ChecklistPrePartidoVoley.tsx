"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Lock,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
  Trophy,
} from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";

export interface ItemChecklistPrePartido {
  clave: string;
  titulo: string;
  detalle: string;
  ok: boolean;
  accionTexto?: string;
  onAccion?: () => void;
}

export interface ChecklistPrePartidoVoleyProps {
  items: ItemChecklistPrePartido[];
  partidoIniciado: boolean;
  partidoFinalizado: boolean;
  puedeCargar: boolean;
  onIniciarPartido: () => void;
}

/**
 * CHECKLIST PRE-PARTIDO ULTRA PREMIUM — FVF VOLEIBOL
 * Panel compacto y moderno con barra de progreso animada, estado EN VIVO / FINALIZADO,
 * botón destacado para iniciar y tarjetas interactivas con tooltips TooltipFvf.
 */
export function ChecklistPrePartidoVoley({
  items,
  partidoIniciado,
  partidoFinalizado,
  puedeCargar,
  onIniciarPartido,
}: ChecklistPrePartidoVoleyProps) {
  const total = items.length;
  const completados = items.filter((item) => item.ok).length;
  const faltantes = total - completados;
  const porcentaje = total > 0 ? Math.round((completados / total) * 100) : 100;
  const todoListo = total > 0 && completados === total;

  // Si el partido ya inició y todo está completo, permite compactar las tarjetas en 1 clic
  const [expandidoEnVivo, setExpandidoEnVivo] = useState(false);
  const mostrarTarjetas = !partidoIniciado || !todoListo || expandidoEnVivo;

  return (
    <section
      aria-label="Checklist Pre-Partido FVF"
      className="relative bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden"
    >
      {/* Franja superior sutil de acento FVF */}
      <div
        className={`h-1 w-full transition-colors duration-300 ${
          partidoFinalizado
            ? "bg-[#1A2A44]"
            : todoListo
              ? "bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-500"
              : "bg-gradient-to-r from-[#1A2A44] via-[#F97316] to-amber-400"
        }`}
      />

      <div className="p-4 sm:p-5 flex flex-col gap-4">
        {/* Cabecera: Escudo + Título + Progreso animado + CTA / Badge */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-sm transition-colors ${
                todoListo
                  ? "bg-emerald-600 text-white"
                  : "bg-[#1A2A44] text-[#F97316]"
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-serif text-sm sm:text-base font-black text-[#1A2A44] leading-tight">
                  Checklist Pre-Partido FVF
                </h3>

                {/* Badge de progreso numérico */}
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black tracking-wide ${
                    todoListo
                      ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                      : "bg-amber-100 text-amber-900 border border-amber-200"
                  }`}
                >
                  {todoListo ? (
                    <>
                      <Sparkles className="w-3 h-3 text-emerald-600" />
                      {completados}/{total} ¡Listo para iniciar!
                    </>
                  ) : (
                    <>
                      {completados}/{total} listos
                    </>
                  )}
                </span>
              </div>

              {/* Barra de progreso visual animada */}
              <div className="mt-2 flex items-center gap-2.5 max-w-md">
                <div
                  role="progressbar"
                  aria-valuenow={completados}
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-label="Progreso del checklist pre-partido"
                  className="h-2 flex-1 rounded-full bg-slate-100 overflow-hidden ring-1 ring-slate-200/80"
                >
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${porcentaje}%` }}
                    transition={{ type: "spring", stiffness: 260, damping: 28 }}
                    className={`h-full rounded-full ${
                      todoListo
                        ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                        : "bg-gradient-to-r from-[#1A2A44] via-[#F97316] to-amber-500"
                    }`}
                  />
                </div>
                <span className="text-[11px] font-black tabular-nums text-slate-500 shrink-0">
                  {porcentaje}%
                </span>
              </div>
            </div>
          </div>

          {/* Zona derecha: Botón INICIAR PARTIDO EN VIVO o Badge EN VIVO / FINALIZADO */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {partidoIniciado && todoListo && (
              <TooltipFvf
                texto={expandidoEnVivo ? "Ocultar tarjetas del checklist" : "Ver detalle del checklist"}
                posicion="left"
              >
                <button
                  type="button"
                  onClick={() => setExpandidoEnVivo((v) => !v)}
                  className="min-h-[44px] px-3.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#1A2A44] text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <span>{expandidoEnVivo ? "Ocultar" : "Ver ítems"}</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${expandidoEnVivo ? "rotate-180" : ""}`}
                  />
                </button>
              </TooltipFvf>
            )}

            {partidoFinalizado ? (
              <TooltipFvf
                texto="Encuentro finalizado"
                detalle="El partido ya cerró su tanteador oficial"
                posicion="left"
              >
                <span className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#1A2A44] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 shadow-sm">
                  <Trophy className="w-4 h-4 text-[#F97316]" />
                  Finalizado
                </span>
              </TooltipFvf>
            ) : partidoIniciado ? (
              <TooltipFvf
                texto="Partido en curso"
                detalle="La transmisión y la planilla oficial están activas en tiempo real"
                posicion="left"
              >
                <span className="min-h-[44px] px-4 py-2 rounded-2xl bg-red-600 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 shadow-md shadow-red-600/20">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
                  </span>
                  <Radio className="w-3.5 h-3.5" />
                  En Vivo
                </span>
              </TooltipFvf>
            ) : puedeCargar ? (
              <TooltipFvf
                texto={
                  todoListo
                    ? "Iniciar partido en vivo"
                    : `Iniciar partido (${faltantes} ${faltantes === 1 ? "punto pendiente" : "puntos pendientes"})`
                }
                detalle="Activa la transmisión pública y habilita el marcador oficial de puntos"
                posicion="left"
                className="w-full sm:w-auto"
              >
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={onIniciarPartido}
                  className={`w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg transition cursor-pointer ${
                    todoListo
                      ? "bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 hover:to-emerald-600 text-white shadow-emerald-600/25"
                      : "bg-gradient-to-r from-[#F97316] to-[#EA580C] hover:from-[#EA580C] hover:to-[#C2410C] text-white shadow-orange-500/25"
                  }`}
                >
                  <Play className="w-4 h-4 fill-current" />
                  Iniciar Partido En Vivo
                </motion.button>
              </TooltipFvf>
            ) : (
              <span className="min-h-[44px] px-4 py-2 rounded-2xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                Solo lectura
              </span>
            )}
          </div>
        </div>

        {/* Grilla de tarjetas visuales interactivas */}
        <AnimatePresence initial={false}>
          {mostrarTarjetas && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2.5 pt-0.5">
                {items.map((item) => {
                  const esAccionable = Boolean(item.onAccion) && puedeCargar && !partidoFinalizado;
                  const textoAccion = item.accionTexto?.trim() || "Completar";

                  const contenidoTarjeta = (
                    <div className="flex flex-col justify-between gap-2 w-full h-full text-left">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          {item.ok ? (
                            <span className="mt-0.5 w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                              <CheckCircle2 className="w-4 h-4" />
                            </span>
                          ) : (
                            <span className="mt-0.5 relative w-6 h-6 rounded-full bg-amber-200/80 text-amber-800 flex items-center justify-center shrink-0">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-35" />
                              <AlertTriangle className="w-3.5 h-3.5 relative" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-black leading-snug line-clamp-2">
                              {item.titulo}
                            </p>
                            <p
                              className={`text-[11px] leading-snug mt-0.5 line-clamp-2 ${
                                item.ok ? "text-emerald-800/80" : "text-amber-900/80"
                              }`}
                            >
                              {item.detalle}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Pie de estado o acción rápida */}
                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-black/[0.06]">
                        {item.ok ? (
                          <>
                            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                              Verificado
                            </span>
                            {esAccionable && (
                              <span className="text-[10px] font-bold text-emerald-700/80 group-hover:text-emerald-900 inline-flex items-center gap-0.5">
                                {item.accionTexto?.trim() || "Revisar"}
                                <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-amber-800">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#F97316] animate-pulse" />
                              Pendiente
                            </span>
                            {esAccionable && (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-[#1A2A44] group-hover:bg-[#F97316] px-2 py-0.5 text-[10px] font-black text-white transition-colors">
                                {textoAccion}
                                <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );

                  const clasesBase = item.ok
                    ? "bg-emerald-50/85 border-emerald-200/90 text-emerald-950 hover:border-emerald-300"
                    : "bg-amber-50/90 border-amber-300/90 text-amber-950 hover:border-[#F97316] hover:bg-orange-50/70 shadow-2xs";

                  return (
                    <TooltipFvf
                      key={item.clave}
                      texto={item.titulo}
                      detalle={
                        !item.ok && esAccionable
                          ? `${item.detalle} · Clic para ${textoAccion.toLowerCase()}`
                          : item.detalle
                      }
                      className="w-full h-full"
                    >
                      {esAccionable ? (
                        <motion.button
                          type="button"
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={item.onAccion}
                          className={`group w-full h-full min-h-[44px] rounded-2xl border p-3 transition cursor-pointer ${clasesBase}`}
                        >
                          {contenidoTarjeta}
                        </motion.button>
                      ) : (
                        <div
                          className={`w-full h-full min-h-[44px] rounded-2xl border p-3 transition ${clasesBase}`}
                        >
                          {contenidoTarjeta}
                        </div>
                      )}
                    </TooltipFvf>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
