"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Lock,
  PenLine,
  Play,
  Radio,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import type { MapaFirmas } from "@/lib/core/rules/firmasRules";
import {
  ModalFirmasDtPrePartido,
  type FirmaDtEstado,
  type FirmasDtPrePartidoEstado,
  type PayloadGuardarFirmaDt,
  type ResultadoGuardarFirmaDt,
} from "./ModalFirmasDtPrePartido";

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
  /** Estado explícito de firmas de Directores Técnicos (Local y Visitante) */
  firmasDt?: FirmasDtPrePartidoEstado;
  /** Mapa de firmas completo de la planilla (alternativa directa a `firmasDt`) */
  firmas?: MapaFirmas;
  nombreLocal?: string;
  nombreVisitante?: string;
  dtLocalNombreInicial?: string;
  dtVisitanteNombreInicial?: string;
  /** Handler externo para abrir el modal de firmas DT si el padre lo controla */
  onAbrirFirmasDt?: () => void;
  /** Si se provee `matchId` sin `onAbrirFirmasDt`, el checklist abre `ModalFirmasDtPrePartido` internamente */
  matchId?: string;
  onGuardarFirmaDt?: (
    payload: PayloadGuardarFirmaDt
  ) => Promise<ResultadoGuardarFirmaDt | void>;
  onFirmasDtActualizadas?: (
    firmas: FirmasDtPrePartidoEstado,
    mapaFirmas?: MapaFirmas
  ) => void;
  /** Indica si ambos equipos tienen cargados sus 6 titulares R5 en cancha */
  r5Completo?: boolean;
  /** Confirmaciones explícitas de clubes desde Supabase/Realtime */
  convocatoriaConfirmadaLocal?: boolean;
  convocatoriaConfirmadaVisitante?: boolean;
  /** Estado de carga mientras se inicia el partido en vivo */
  iniciandoPartido?: boolean;
}

interface FirmaConDataUrlOpcional {
  path: string | null;
  nombre: string;
  firmo: boolean;
  firmadoAt: string | null;
  dataUrl?: string | null;
}

function firmaDesdeMapa(
  mapa: MapaFirmas | undefined,
  rol: "dt_local" | "dt_visitante",
  nombreFallback: string
): FirmaDtEstado {
  const reg = mapa?.[rol] as FirmaConDataUrlOpcional | undefined;
  return {
    nombre: reg?.nombre?.trim() || nombreFallback,
    firmo: Boolean(reg?.firmo),
    firmadoAt: reg?.firmadoAt ?? null,
    imagenUrl: reg?.dataUrl ?? null,
    path: reg?.path ?? null,
  };
}

/**
 * CHECKLIST PRE-PARTIDO ULTRA PREMIUM — FVF VOLEIBOL
 * - Incluye tarjeta obligatoria de Firmas de Directores Técnicos (DT Local y Visitante).
 * - Bloquea estrictamente (`disabled`) el botón "Iniciar Partido En Vivo" hasta que
 *   ambos DTs firmen y todos los requisitos pre-partido estén verificados.
 * - Normaliza "Convocatorias confirmadas" a VERIFICADO automáticamente si ambos clubes
 *   confirmaron, si el partido ya inició/finalizó, o si ambos equipos ya tienen 6 titulares R5.
 */
export function ChecklistPrePartidoVoley({
  items,
  partidoIniciado,
  partidoFinalizado,
  puedeCargar,
  onIniciarPartido,
  firmasDt,
  firmas,
  nombreLocal = "Local",
  nombreVisitante = "Visitante",
  dtLocalNombreInicial = "",
  dtVisitanteNombreInicial = "",
  onAbrirFirmasDt,
  matchId,
  onGuardarFirmaDt,
  onFirmasDtActualizadas,
  r5Completo,
  convocatoriaConfirmadaLocal,
  convocatoriaConfirmadaVisitante,
  iniciandoPartido = false,
}: ChecklistPrePartidoVoleyProps) {
  const [expandidoEnVivo, setExpandidoEnVivo] = useState(false);
  const [modalDtInternoAbierto, setModalDtInternoAbierto] = useState(false);
  const [firmasDtInternas, setFirmasDtInternas] = useState<FirmasDtPrePartidoEstado | null>(null);

  const itemDtOriginal = useMemo(
    () => items.find((it) => it.clave === "dt" || it.clave === "firmas_dt") ?? null,
    [items]
  );

  // Resolver estado efectivo de firmas DT (prioriza override interno -> prop firmasDt -> prop firmas)
  const tieneFuenteFirmasDt = Boolean(firmasDtInternas || firmasDt || firmas);
  const firmasDtEfectivas = useMemo<FirmasDtPrePartidoEstado>(() => {
    if (firmasDtInternas) return firmasDtInternas;
    if (firmasDt) return firmasDt;
    if (firmas) {
      return {
        local: firmaDesdeMapa(firmas, "dt_local", dtLocalNombreInicial),
        visitante: firmaDesdeMapa(firmas, "dt_visitante", dtVisitanteNombreInicial),
      };
    }
    const okDesdeItem = Boolean(itemDtOriginal?.ok);
    return {
      local: { nombre: dtLocalNombreInicial, firmo: okDesdeItem },
      visitante: { nombre: dtVisitanteNombreInicial, firmo: okDesdeItem },
    };
  }, [
    firmasDtInternas,
    firmasDt,
    firmas,
    dtLocalNombreInicial,
    dtVisitanteNombreInicial,
    itemDtOriginal,
  ]);

  const dtLocalFirmo = Boolean(firmasDtEfectivas.local.firmo);
  const dtVisitanteFirmo = Boolean(firmasDtEfectivas.visitante.firmo);
  const ambosDtFirmaron = tieneFuenteFirmasDt
    ? dtLocalFirmo && dtVisitanteFirmo
    : Boolean(itemDtOriginal?.ok);

  const dtsFaltantes = useMemo(() => {
    const lista: string[] = [];
    if (!dtLocalFirmo) {
      lista.push(nombreLocal && nombreLocal !== "Local" ? `DT Local (${nombreLocal})` : "DT Local");
    }
    if (!dtVisitanteFirmo) {
      lista.push(
        nombreVisitante && nombreVisitante !== "Visitante"
          ? `DT Visitante (${nombreVisitante})`
          : "DT Visitante"
      );
    }
    return lista;
  }, [dtLocalFirmo, dtVisitanteFirmo, nombreLocal, nombreVisitante]);

  const abrirModalFirmasDt = useMemo(() => {
    if (onAbrirFirmasDt) return onAbrirFirmasDt;
    if (itemDtOriginal?.onAccion) return itemDtOriginal.onAccion;
    if (matchId) return () => setModalDtInternoAbierto(true);
    return undefined;
  }, [onAbrirFirmasDt, itemDtOriginal, matchId]);

  // Normalizar ítems:
  // 1) Corrige "Convocatorias confirmadas" para que pase a VERIFICADO cuando corresponde
  // 2) Garantiza siempre la presencia del ítem obligatorio "Firmas de Directores Técnicos (DT)"
  const itemsNormalizados = useMemo<ItemChecklistPrePartido[]>(() => {
    const r5ItemOk = items.some((it) => it.clave === "r5" && it.ok);
    const ambosEquiposConTitulares = Boolean(r5Completo) || r5ItemOk;
    const partidoAvanzado = partidoIniciado || partidoFinalizado;

    const detalleDt = ambosDtFirmaron
      ? firmasDtEfectivas.local.nombre && firmasDtEfectivas.visitante.nombre
        ? `L: ${firmasDtEfectivas.local.nombre} · V: ${firmasDtEfectivas.visitante.nombre}`
        : "DT Local y DT Visitante firmaron la planilla"
      : dtsFaltantes.length === 2
        ? `Faltan firmas: ${dtsFaltantes.join(" y ")}`
        : dtsFaltantes.length === 1
          ? `Falta firma: ${dtsFaltantes[0]}`
          : "Requiere firma digital de ambos Directores Técnicos";

    const tieneItemDt = items.some((it) => it.clave === "dt" || it.clave === "firmas_dt");

    const mapeados = items.map((item) => {
      if (item.clave === "conv") {
        const confirmadaClubes =
          item.ok ||
          (Boolean(convocatoriaConfirmadaLocal) && Boolean(convocatoriaConfirmadaVisitante));
        const okEfectivo = confirmadaClubes || partidoAvanzado || ambosEquiposConTitulares;

        if (!okEfectivo) return item;

        const detalleOriginalPendiente = item.detalle.toLowerCase().includes("pendiente");
        let detalleVerificado = item.detalle;
        if (!confirmadaClubes || detalleOriginalPendiente) {
          if (confirmadaClubes) {
            detalleVerificado = "Ambos clubes confirmaron su lista oficial";
          } else if (partidoFinalizado) {
            detalleVerificado = "Convocatorias validadas en planilla oficial";
          } else if (partidoIniciado) {
            detalleVerificado = "Convocatorias validadas en mesa (partido en curso)";
          } else {
            detalleVerificado = "Resuelto en mesa · 6 titulares R5 cargados en ambos equipos";
          }
        }

        return {
          ...item,
          ok: true,
          detalle: detalleVerificado,
        };
      }

      if (item.clave === "dt" || item.clave === "firmas_dt") {
        return {
          ...item,
          titulo: item.titulo || "Firmas de Directores Técnicos (DT)",
          detalle: tieneFuenteFirmasDt ? detalleDt : item.detalle,
          ok: ambosDtFirmaron,
          accionTexto: item.accionTexto || (ambosDtFirmaron ? "Ver firmas" : "Firmar DTs"),
          onAccion: abrirModalFirmasDt ?? item.onAccion,
        };
      }

      return item;
    });

    if (!tieneItemDt) {
      mapeados.push({
        clave: "dt",
        titulo: "Firmas de Directores Técnicos (DT)",
        detalle: detalleDt,
        ok: ambosDtFirmaron,
        accionTexto: ambosDtFirmaron ? "Ver firmas" : "Firmar DTs",
        onAccion: abrirModalFirmasDt,
      });
    }

    return mapeados;
  }, [
    items,
    r5Completo,
    partidoIniciado,
    partidoFinalizado,
    convocatoriaConfirmadaLocal,
    convocatoriaConfirmadaVisitante,
    ambosDtFirmaron,
    tieneFuenteFirmasDt,
    firmasDtEfectivas,
    dtsFaltantes,
    abrirModalFirmasDt,
  ]);

  const total = itemsNormalizados.length;
  const completados = itemsNormalizados.filter((item) => item.ok).length;
  const faltantes = total - completados;
  const porcentaje = total > 0 ? Math.round((completados / total) * 100) : 100;
  const todoListo = total > 0 && completados === total;
  const puedeIniciarEnVivo = todoListo && ambosDtFirmaron && !iniciandoPartido;

  const otrosPendientes = useMemo(
    () =>
      itemsNormalizados.filter(
        (it) => !it.ok && it.clave !== "dt" && it.clave !== "firmas_dt"
      ),
    [itemsNormalizados]
  );

  // Si el partido ya inició y todo está completo, permite compactar las tarjetas en 1 clic
  const mostrarTarjetas = !partidoIniciado || !todoListo || expandidoEnVivo;

  const tooltipTituloIniciar = iniciandoPartido
    ? "Iniciando partido en vivo…"
    : puedeIniciarEnVivo
      ? "Iniciar partido en vivo"
      : !ambosDtFirmaron
        ? "Bloqueado: faltan firmas de Directores Técnicos"
        : `Bloqueado: ${faltantes === 1 ? "falta 1 requisito" : `faltan ${faltantes} requisitos`}`;

  const tooltipDetalleIniciar = iniciandoPartido
    ? "Activando transmisión pública y planilla oficial"
    : puedeIniciarEnVivo
      ? "Activa la transmisión pública y habilita el marcador oficial de puntos"
      : !ambosDtFirmaron
        ? `Debe firmar ${dtsFaltantes.join(" y ")} antes de iniciar el partido EN VIVO.`
        : `Completá: ${otrosPendientes.map((p) => p.titulo).join(", ")}.`;

  const gridColsClass =
    itemsNormalizados.length >= 6
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
      : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-5";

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
            : todoListo && ambosDtFirmaron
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
                todoListo && ambosDtFirmaron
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
                    todoListo && ambosDtFirmaron
                      ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                      : "bg-amber-100 text-amber-900 border border-amber-200"
                  }`}
                >
                  {todoListo && ambosDtFirmaron ? (
                    <>
                      <BadgeCheck className="w-3 h-3 text-emerald-600" />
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
                      todoListo && ambosDtFirmaron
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

          {/* Zona derecha: Botón INICIAR PARTIDO EN VIVO (bloqueado hasta firmas DT + requisitos) o Badge EN VIVO / FINALIZADO */}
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
                texto={tooltipTituloIniciar}
                detalle={tooltipDetalleIniciar}
                posicion="left"
                className="w-full sm:w-auto"
              >
                <motion.button
                  type="button"
                  disabled={!puedeIniciarEnVivo}
                  aria-disabled={!puedeIniciarEnVivo}
                  whileHover={puedeIniciarEnVivo ? { scale: 1.02 } : undefined}
                  whileTap={puedeIniciarEnVivo ? { scale: 0.97 } : undefined}
                  onClick={() => {
                    if (!puedeIniciarEnVivo) return;
                    onIniciarPartido();
                  }}
                  className={`w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition ${
                    puedeIniciarEnVivo
                      ? "bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 hover:to-emerald-600 text-white shadow-lg shadow-emerald-600/25 cursor-pointer"
                      : "bg-slate-200/90 text-slate-500 border border-slate-300 shadow-none cursor-not-allowed"
                  }`}
                >
                  {iniciandoPartido ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Iniciando…
                    </>
                  ) : puedeIniciarEnVivo ? (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      Iniciar Partido En Vivo
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      Iniciar Partido En Vivo
                    </>
                  )}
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

        {/* Aviso claro de bloqueo cuando faltan firmas DT u otros requisitos antes de EN VIVO */}
        {!partidoIniciado && !partidoFinalizado && puedeCargar && !puedeIniciarEnVivo && (
          <div
            role="status"
            className="rounded-2xl border border-amber-300/90 bg-amber-50/90 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-start sm:items-center gap-2.5 text-xs text-amber-950 min-w-0">
              <span className="w-7 h-7 rounded-xl bg-amber-200/80 text-amber-900 flex items-center justify-center shrink-0">
                <Lock className="w-3.5 h-3.5" />
              </span>
              <p className="font-bold leading-snug">
                {!ambosDtFirmaron ? (
                  <>
                    Inicio EN VIVO bloqueado:{" "}
                    <span className="text-[#1A2A44]">
                      {dtsFaltantes.length === 2
                        ? `faltan las firmas de ${dtsFaltantes.join(" y ")}`
                        : `falta la firma de ${dtsFaltantes[0]}`}
                    </span>
                    {otrosPendientes.length > 0 && (
                      <span className="text-amber-800/90">
                        {" "}
                        · Además {otrosPendientes.length === 1 ? "falta" : "faltan"}{" "}
                        {otrosPendientes.map((p) => p.titulo).join(", ")}.
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    Inicio EN VIVO bloqueado:{" "}
                    <span className="text-[#1A2A44]">
                      completá {otrosPendientes.map((p) => p.titulo).join(" y ")}
                    </span>{" "}
                    para habilitar el encuentro.
                  </>
                )}
              </p>
            </div>

            {!ambosDtFirmaron && abrirModalFirmasDt && (
              <button
                type="button"
                onClick={abrirModalFirmasDt}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1A2A44] hover:bg-[#F97316] text-white text-[11px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <PenLine className="w-3.5 h-3.5" />
                Firmar DTs
              </button>
            )}
          </div>
        )}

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
              <div className={`grid ${gridColsClass} gap-2.5 pt-0.5`}>
                {itemsNormalizados.map((item) => {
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

      {/* Modal interno opcional cuando el padre no controla el modal externamente */}
      {!onAbrirFirmasDt && matchId && (
        <ModalFirmasDtPrePartido
          abierto={modalDtInternoAbierto}
          matchId={matchId}
          nombreLocal={nombreLocal}
          nombreVisitante={nombreVisitante}
          dtLocalNombreInicial={dtLocalNombreInicial}
          dtVisitanteNombreInicial={dtVisitanteNombreInicial}
          firmasDt={firmasDtEfectivas}
          soloLectura={!puedeCargar || partidoFinalizado}
          onGuardarFirmaDt={onGuardarFirmaDt}
          onFirmasActualizadas={(nuevasFirmas, mapaActualizado) => {
            setFirmasDtInternas(nuevasFirmas);
            onFirmasDtActualizadas?.(nuevasFirmas, mapaActualizado);
          }}
          onCerrar={() => setModalDtInternoAbierto(false)}
        />
      )}
    </section>
  );
}
