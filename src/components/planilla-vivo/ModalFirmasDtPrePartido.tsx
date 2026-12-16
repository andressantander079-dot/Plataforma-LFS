"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Loader2,
  PenLine,
  RefreshCw,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import type { MapaFirmas } from "@/lib/core/rules/firmasRules";
import { guardarFirmaDtVoleyAction } from "@/lib/actions/voley.actions";
import { FirmaCanvas } from "./FirmaCanvas";

export type LadoDtVoley = "local" | "visitante";

export interface FirmaDtEstado {
  nombre: string;
  firmo: boolean;
  firmadoAt?: string | null;
  imagenUrl?: string | null;
  path?: string | null;
}

export interface FirmasDtPrePartidoEstado {
  local: FirmaDtEstado;
  visitante: FirmaDtEstado;
}

export interface PayloadGuardarFirmaDt {
  matchId: string;
  lado: LadoDtVoley;
  rol: "dt_local" | "dt_visitante";
  nombre: string;
  dataUrl: string;
}

export interface ResultadoGuardarFirmaDt {
  ok: boolean;
  error?: string;
  firmadoAt?: string | null;
  imagenUrl?: string | null;
  path?: string | null;
  firmas?: MapaFirmas;
}

export interface ModalFirmasDtPrePartidoProps {
  abierto: boolean;
  matchId: string;
  nombreLocal: string;
  nombreVisitante: string;
  dtLocalNombreInicial?: string;
  dtVisitanteNombreInicial?: string;
  /** Estado de firmas DT estructurado (opcional si se pasa `firmas: MapaFirmas`) */
  firmasDt?: FirmasDtPrePartidoEstado;
  /** Mapa de firmas completo de la planilla (alternativa directa a `firmasDt`) */
  firmas?: MapaFirmas;
  soloLectura?: boolean;
  onGuardarFirmaDt?: (
    payload: PayloadGuardarFirmaDt
  ) => Promise<ResultadoGuardarFirmaDt | void>;
  onFirmasActualizadas?: (
    firmas: FirmasDtPrePartidoEstado,
    mapaFirmas?: MapaFirmas
  ) => void;
  onCerrar: () => void;
}

interface FirmaRegistroExtendida {
  path: string | null;
  nombre: string;
  firmo: boolean;
  firmadoAt: string | null;
  dataUrl?: string | null;
}

function resolverFirmasDtIniciales(
  firmasDt: FirmasDtPrePartidoEstado | undefined,
  firmas: MapaFirmas | undefined,
  dtLocalNombreInicial: string,
  dtVisitanteNombreInicial: string
): FirmasDtPrePartidoEstado {
  if (firmasDt) return firmasDt;
  const dtL = firmas?.dt_local as FirmaRegistroExtendida | undefined;
  const dtV = firmas?.dt_visitante as FirmaRegistroExtendida | undefined;
  return {
    local: {
      nombre: dtL?.nombre?.trim() || dtLocalNombreInicial,
      firmo: Boolean(dtL?.firmo),
      firmadoAt: dtL?.firmadoAt ?? null,
      imagenUrl: dtL?.dataUrl ?? null,
      path: dtL?.path ?? null,
    },
    visitante: {
      nombre: dtV?.nombre?.trim() || dtVisitanteNombreInicial,
      firmo: Boolean(dtV?.firmo),
      firmadoAt: dtV?.firmadoAt ?? null,
      imagenUrl: dtV?.dataUrl ?? null,
      path: dtV?.path ?? null,
    },
  };
}

function formatearHoraFirmaArg(iso?: string | null): string | null {
  if (!iso) return null;
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return null;
  return new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(fecha);
}

interface ContenidoModalProps extends Omit<ModalFirmasDtPrePartidoProps, "abierto"> {
  onCerrarSeguro: () => void;
}

function ContenidoModalFirmasDt({
  matchId,
  nombreLocal,
  nombreVisitante,
  dtLocalNombreInicial = "",
  dtVisitanteNombreInicial = "",
  firmasDt,
  firmas,
  soloLectura = false,
  onGuardarFirmaDt,
  onFirmasActualizadas,
  onCerrarSeguro,
}: ContenidoModalProps) {
  const firmasBase = resolverFirmasDtIniciales(
    firmasDt,
    firmas,
    dtLocalNombreInicial,
    dtVisitanteNombreInicial
  );

  const [nombreLocalInput, setNombreLocalInput] = useState<string>(
    firmasBase.local.nombre || dtLocalNombreInicial
  );
  const [nombreVisitanteInput, setNombreVisitanteInput] = useState<string>(
    firmasBase.visitante.nombre || dtVisitanteNombreInicial
  );

  // Overrides locales inmediatos tras guardar cada firma sin perder sincronía con props
  const [overrideLocal, setOverrideLocal] = useState<FirmaDtEstado | null>(null);
  const [overrideVisitante, setOverrideVisitante] = useState<FirmaDtEstado | null>(null);

  const [firmandoLado, setFirmandoLado] = useState<LadoDtVoley | null>(null);
  const [guardandoLado, setGuardandoLado] = useState<LadoDtVoley | null>(null);
  const [errorCampo, setErrorCampo] = useState<{ lado: LadoDtVoley; mensaje: string } | null>(
    null
  );
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [mensajeOk, setMensajeOk] = useState<string | null>(null);

  const estadoLocal: FirmaDtEstado = overrideLocal ?? firmasBase.local;
  const estadoVisitante: FirmaDtEstado = overrideVisitante ?? firmasBase.visitante;

  const dtLocalFirmo = Boolean(estadoLocal.firmo);
  const dtVisitanteFirmo = Boolean(estadoVisitante.firmo);
  const cantidadFirmadas = (dtLocalFirmo ? 1 : 0) + (dtVisitanteFirmo ? 1 : 0);
  const ambasCompletas = dtLocalFirmo && dtVisitanteFirmo;
  const estaGuardando = guardandoLado !== null;

  useEffect(() => {
    const manejarTecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !estaGuardando) {
        if (firmandoLado) {
          setFirmandoLado(null);
        } else {
          onCerrarSeguro();
        }
      }
    };
    window.addEventListener("keydown", manejarTecla);
    return () => window.removeEventListener("keydown", manejarTecla);
  }, [estaGuardando, firmandoLado, onCerrarSeguro]);

  const abrirCanvasPara = (lado: LadoDtVoley) => {
    if (soloLectura || estaGuardando) return;
    setErrorGeneral(null);
    setMensajeOk(null);

    const nombreActual = (lado === "local" ? nombreLocalInput : nombreVisitanteInput).trim();
    if (nombreActual.length < 2) {
      setErrorCampo({
        lado,
        mensaje: `Ingresá el nombre y apellido completo del DT ${
          lado === "local" ? "Local" : "Visitante"
        } antes de firmar.`,
      });
      return;
    }

    setErrorCampo(null);
    setFirmandoLado(lado);
  };

  const handleConfirmarFirma = async (lado: LadoDtVoley, dataUrl: string) => {
    const nombreLimpio = (lado === "local" ? nombreLocalInput : nombreVisitanteInput).trim();
    if (nombreLimpio.length < 2) {
      setErrorCampo({
        lado,
        mensaje: "Ingresá el nombre y apellido completo del Director Técnico.",
      });
      return;
    }

    setErrorCampo(null);
    setErrorGeneral(null);
    setMensajeOk(null);
    setGuardandoLado(lado);

    const rol: "dt_local" | "dt_visitante" = lado === "local" ? "dt_local" : "dt_visitante";

    try {
      let resultado: ResultadoGuardarFirmaDt = { ok: true };

      if (onGuardarFirmaDt) {
        const res = await onGuardarFirmaDt({
          matchId,
          lado,
          rol,
          nombre: nombreLimpio,
          dataUrl,
        });
        if (res && typeof res === "object") {
          resultado = res;
        }
      } else {
        const res = await guardarFirmaDtVoleyAction({
          matchId,
          rol,
          nombre: nombreLimpio,
          dataUrl,
        });
        if (!res.ok) {
          resultado = { ok: false, error: res.error };
        } else {
          resultado = {
            ok: true,
            firmadoAt: res.firma.firmadoAt,
            imagenUrl: res.firma.dataUrl ?? dataUrl,
            path: res.firma.path,
            firmas: res.firmas,
          };
        }
      }

      if (!resultado.ok) {
        setGuardandoLado(null);
        setErrorGeneral(
          resultado.error || "No se pudo registrar la firma del Director Técnico. Intentá nuevamente."
        );
        return;
      }

      const nuevaFirma: FirmaDtEstado = {
        nombre: nombreLimpio,
        firmo: true,
        firmadoAt: resultado.firmadoAt ?? new Date().toISOString(),
        imagenUrl: resultado.imagenUrl ?? dataUrl,
        path: resultado.path ?? null,
      };

      const nextEstado: FirmasDtPrePartidoEstado =
        lado === "local"
          ? { local: nuevaFirma, visitante: estadoVisitante }
          : { local: estadoLocal, visitante: nuevaFirma };

      if (lado === "local") {
        setOverrideLocal(nuevaFirma);
      } else {
        setOverrideVisitante(nuevaFirma);
      }

      onFirmasActualizadas?.(nextEstado, resultado.firmas);
      setFirmandoLado(null);
      setGuardandoLado(null);

      const nombreClub = lado === "local" ? nombreLocal : nombreVisitante;
      setMensajeOk(
        `Firma del DT ${lado === "local" ? "Local" : "Visitante"} (${nombreClub}) registrada correctamente.`
      );
    } catch {
      setGuardandoLado(null);
      setErrorGeneral("Ocurrió un error inesperado al guardar la firma. Verificá tu conexión.");
    }
  };

  const textoPendientes = !dtLocalFirmo && !dtVisitanteFirmo
    ? `Faltan las firmas del DT Local (${nombreLocal}) y del DT Visitante (${nombreVisitante}).`
    : !dtLocalFirmo
      ? `Falta la firma del DT Local (${nombreLocal}).`
      : `Falta la firma del DT Visitante (${nombreVisitante}).`;

  const renderTarjetaDt = (lado: LadoDtVoley) => {
    const esLocal = lado === "local";
    const nombreClub = esLocal ? nombreLocal : nombreVisitante;
    const estado = esLocal ? estadoLocal : estadoVisitante;
    const nombreInput = esLocal ? nombreLocalInput : nombreVisitanteInput;
    const setNombreInput = esLocal ? setNombreLocalInput : setNombreVisitanteInput;
    const estaFirmandoEste = firmandoLado === lado;
    const errorDeEste = errorCampo?.lado === lado ? errorCampo.mensaje : null;
    const horaFirma = formatearHoraFirmaArg(estado.firmadoAt);

    return (
      <div
        className={`rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition-all ${
          estaFirmandoEste
            ? "border-[#F97316] bg-orange-50/35 ring-2 ring-orange-200/70"
            : estado.firmo
              ? "border-emerald-200 bg-emerald-50/45"
              : "border-amber-200/90 bg-amber-50/35"
        }`}
      >
        <div className="flex flex-col gap-3">
          {/* Cabecera de la tarjeta DT */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                  esLocal
                    ? "bg-[#1A2A44] text-white"
                    : "bg-[#F97316]/15 text-[#EA580C] border border-[#F97316]/30"
                }`}
              >
                {esLocal ? "DT Local" : "DT Visitante"}
              </span>
              <h3 className="font-serif text-sm sm:text-base font-black text-[#1A2A44] leading-tight mt-1.5 truncate">
                {nombreClub}
              </h3>
            </div>

            {estado.firmo ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-800 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Firmado
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300/80 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-900 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F97316] animate-pulse" />
                Pendiente
              </span>
            )}
          </div>

          {/* Nombre completo del DT */}
          <div>
            <label
              htmlFor={`dt-nombre-${lado}`}
              className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5"
            >
              Nombre y apellido del DT
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                id={`dt-nombre-${lado}`}
                type="text"
                value={nombreInput}
                disabled={soloLectura || estaGuardando}
                onChange={(e) => {
                  setNombreInput(e.target.value);
                  if (errorCampo?.lado === lado) setErrorCampo(null);
                }}
                placeholder={`Ej. Nombre del DT de ${nombreClub}`}
                autoComplete="off"
                className={`w-full min-h-[44px] rounded-xl border bg-white pl-9 pr-3 py-2 text-sm font-semibold text-[#1A2A44] placeholder:text-slate-400 focus:outline-none focus:ring-2 transition disabled:opacity-60 ${
                  errorDeEste
                    ? "border-rose-400 focus:border-rose-500 focus:ring-rose-200"
                    : "border-slate-300 focus:border-[#F97316] focus:ring-[#F97316]/20"
                }`}
              />
            </div>
            {errorDeEste && (
              <p className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-rose-600">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorDeEste}</span>
              </p>
            )}
          </div>

          {/* Vista de firma registrada */}
          {estado.firmo && (
            <div className="rounded-xl border border-emerald-200/90 bg-white p-3 flex flex-col gap-2">
              {estado.imagenUrl ? (
                <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 flex items-center justify-center min-h-[76px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={estado.imagenUrl}
                    alt={`Firma digital de ${estado.nombre || `DT ${esLocal ? "Local" : "Visitante"}`}`}
                    className="max-h-20 w-full object-contain"
                  />
                </div>
              ) : (
                <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2.5 flex items-center gap-2 text-xs font-bold text-emerald-800">
                  <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Firma digital certificada en servidor</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-[#1A2A44] truncate">
                  {estado.nombre || nombreInput || `DT ${esLocal ? "Local" : "Visitante"}`}
                </span>
                {horaFirma && (
                  <span className="font-mono text-[10px] font-bold text-emerald-700 shrink-0">
                    {horaFirma} hs
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Botón de acción para dibujar o actualizar firma */}
        {!soloLectura && (
          <div className="pt-1">
            <TooltipFvf
              texto={
                estado.firmo
                  ? `Volver a dibujar firma del DT ${esLocal ? "Local" : "Visitante"}`
                  : `Abrir lienzo táctil para firma del DT ${esLocal ? "Local" : "Visitante"}`
              }
              detalle="Se guarda automáticamente en el acta digital oficial FVF"
              className="w-full"
            >
              <button
                type="button"
                disabled={estaGuardando}
                onClick={() => abrirCanvasPara(lado)}
                className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 ${
                  estaFirmandoEste
                    ? "bg-[#F97316] text-white shadow-md shadow-orange-500/25"
                    : estado.firmo
                      ? "border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800"
                      : "bg-gradient-to-r from-[#1A2A44] to-[#243B61] hover:from-[#F97316] hover:to-[#EA580C] text-white shadow-sm"
                }`}
              >
                {guardandoLado === lado ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Guardando firma…
                  </>
                ) : estado.firmo ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    {estaFirmandoEste ? "Editando firma…" : "Volver a firmar"}
                  </>
                ) : (
                  <>
                    <PenLine className="w-4 h-4" />
                    {estaFirmandoEste ? "Firmando abajo…" : "Dibujar firma digital"}
                  </>
                )}
              </button>
            </TooltipFvf>
          </div>
        )}
      </div>
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94, y: 16 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: 12 }}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-3xl bg-white shadow-2xl border border-slate-200/90 overflow-hidden"
    >
      {/* Cabecera cinematográfica FVF */}
      <div className="relative bg-gradient-to-br from-[#1A2A44] via-[#22385C] to-[#132036] px-5 sm:px-6 py-5 text-white shrink-0 overflow-hidden">
        <div className="pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full bg-[#F97316]/20 blur-2xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-lg ring-1 ${
                ambasCompletas
                  ? "bg-emerald-500/20 ring-emerald-300/40 text-emerald-300"
                  : "bg-white/10 ring-white/20 text-[#F97316]"
              }`}
            >
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#F97316]">
                  Protocolo Pre-Partido FVF
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider border ${
                    ambasCompletas
                      ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                      : "bg-amber-500/20 border-amber-400/40 text-amber-200"
                  }`}
                >
                  {cantidadFirmadas}/2 {ambasCompletas ? "Firmas completas" : "Firmas registradas"}
                </span>
              </div>
              <h2
                id="modal-firmas-dt-titulo"
                className="font-serif text-lg sm:text-xl font-black leading-tight mt-1"
              >
                Firmas de Directores Técnicos (DT)
              </h2>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Ambos Directores Técnicos deben registrar su firma digital antes de pasar el
                partido a estado <strong className="text-white">EN VIVO</strong>.
              </p>
            </div>
          </div>

          <TooltipFvf texto="Cerrar ventana de firmas" posicion="left">
            <button
              type="button"
              onClick={onCerrarSeguro}
              disabled={estaGuardando}
              aria-label="Cerrar modal de firmas de Directores Técnicos"
              className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer shrink-0 disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>
          </TooltipFvf>
        </div>
      </div>

      {/* Cuerpo con scroll interno */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-4">
        {/* Banner de estado */}
        <div
          className={`rounded-2xl border px-4 py-3 flex items-start gap-2.5 text-xs font-bold ${
            ambasCompletas
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-amber-50 border-amber-300/90 text-amber-950"
          }`}
        >
          {ambasCompletas ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          )}
          <span className="leading-snug">
            {ambasCompletas
              ? "Ambas firmas de Directores Técnicos están registradas. El requisito de firmas DT ya está verificado."
              : textoPendientes}
          </span>
        </div>

        {/* Avisos de éxito o error */}
        <AnimatePresence initial={false}>
          {errorGeneral && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorGeneral}</span>
            </motion.div>
          )}
          {mensajeOk && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{mensajeOk}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Tarjetas individuales DT Local y DT Visitante */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {renderTarjetaDt("local")}
          {renderTarjetaDt("visitante")}
        </div>

        {/* Panel activo de FirmaCanvas */}
        <AnimatePresence initial={false}>
          {firmandoLado && !soloLectura && (
            <motion.div
              key={firmandoLado}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="rounded-2xl border-2 border-[#1A2A44]/20 bg-slate-50 p-4 shadow-inner space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-[#F97316]">
                    Lienzo de firma digital
                  </p>
                  <p className="text-sm font-black text-[#1A2A44]">
                    {firmandoLado === "local" ? `DT Local · ${nombreLocal}` : `DT Visitante · ${nombreVisitante}`}
                    {" — "}
                    <span className="font-semibold text-slate-600">
                      {(firmandoLado === "local" ? nombreLocalInput : nombreVisitanteInput).trim()}
                    </span>
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-slate-500">
                  Dibujá con el dedo o el mouse
                </span>
              </div>

              <FirmaCanvas
                key={`${firmandoLado}-${matchId}`}
                etiqueta={`Firma digital de ${
                  firmandoLado === "local"
                    ? `DT Local (${nombreLocal})`
                    : `DT Visitante (${nombreVisitante})`
                }`}
                confirmando={guardandoLado === firmandoLado}
                onCancelar={() => {
                  if (!estaGuardando) setFirmandoLado(null);
                }}
                onConfirmar={(dataUrl) => void handleConfirmarFirma(firmandoLado, dataUrl)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Pie del modal */}
      <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
        <p className="text-xs font-bold text-slate-600 text-center sm:text-left">
          {ambasCompletas ? (
            <span className="text-emerald-700">
              2/2 DTs firmaron · Listo para iniciar el partido EN VIVO
            </span>
          ) : (
            <span className="text-amber-800">
              {cantidadFirmadas}/2 firmas · Se requieren ambos DTs para iniciar EN VIVO
            </span>
          )}
        </p>

        <button
          type="button"
          onClick={onCerrarSeguro}
          disabled={estaGuardando}
          className={`w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 ${
            ambasCompletas
              ? "bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-700 hover:to-emerald-600 text-white shadow-md shadow-emerald-600/20"
              : "border border-slate-300 bg-white hover:bg-slate-100 text-[#1A2A44]"
          }`}
        >
          {ambasCompletas ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              Listo, volver a la planilla
            </>
          ) : (
            "Cerrar"
          )}
        </button>
      </div>
    </motion.div>
  );
}

/**
 * MODAL DE FIRMAS DE DIRECTORES TÉCNICOS PRE-PARTIDO — FVF VOLEIBOL
 * Permite confirmar nombre y dibujar la firma digital del DT Local y del DT Visitante
 * reutilizando `FirmaCanvas`, con verificación individual y guardado en servidor.
 */
export function ModalFirmasDtPrePartido({
  abierto,
  onCerrar,
  ...rest
}: ModalFirmasDtPrePartidoProps) {
  return (
    <AnimatePresence>
      {abierto && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-firmas-dt-titulo"
          className="fixed inset-0 z-[135] bg-[#1A2A44]/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
          onClick={onCerrar}
        >
          <ContenidoModalFirmasDt {...rest} onCerrar={onCerrar} onCerrarSeguro={onCerrar} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
