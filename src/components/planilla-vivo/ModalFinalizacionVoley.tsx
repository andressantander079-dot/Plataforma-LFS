"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileBadge,
  Loader2,
  Lock,
  PenLine,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trophy,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { FirmaCanvas } from "./FirmaCanvas";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import {
  MAX_DESTACADOS_PARTIDO,
  setsGanadosPorLado,
  validarNombrePlanillero,
  type FormatoSets,
  type JugadorDestacadoPartido,
  type LadoEquipo,
  type SetVoley,
} from "@/lib/core/rules/voleyRules";

export interface FirmaCapturadaVoley {
  nombre: string;
  dataUrl: string;
}

export interface PayloadFinalizacionVoley {
  observaciones: string;
  modoCierre: "normal" | "wo" | "suspendido";
  destacados: JugadorDestacadoPartido[];
  capitanLocal: FirmaCapturadaVoley;
  capitanVisitante: FirmaCapturadaVoley;
  primerArbitro: FirmaCapturadaVoley;
  segundoArbitro?: FirmaCapturadaVoley | null;
  planillero: FirmaCapturadaVoley;
}

export interface PayloadHomologacionAdminVoley {
  passwordInput: string;
  adminNotes: string;
  adminSignature: string | null;
  observaciones: string;
  modoCierre: "normal" | "wo" | "suspendido";
  destacados: JugadorDestacadoPartido[];
  firmasParciales: {
    capitanLocal?: FirmaCapturadaVoley | null;
    capitanVisitante?: FirmaCapturadaVoley | null;
    primerArbitro?: FirmaCapturadaVoley | null;
    segundoArbitro?: FirmaCapturadaVoley | null;
    planillero?: FirmaCapturadaVoley | null;
  };
}

export interface ModalFinalizacionVoleyProps {
  abierto: boolean;
  matchId: string;
  localNombre: string;
  visitanteNombre: string;
  torneo: string;
  categoria: string;
  sets: SetVoley[];
  formatoSets: FormatoSets;
  ganador: LadoEquipo | null;
  modoCierre?: "normal" | "wo" | "suspendido";
  isAdminOverride?: boolean;
  jugadoresDisponibles?: JugadorDestacadoPartido[];
  destacadosIniciales?: JugadorDestacadoPartido[];
  observacionesIniciales?: string;
  capitanLocalNombreInicial: string;
  capitanVisitanteNombreInicial: string;
  primerArbitroNombreInicial: string;
  tieneSegundoArbitro: boolean;
  segundoArbitroNombreInicial?: string | null;
  planilleroNombreSesion: string;
  firmasPrevias?: {
    capitanLocal?: string | null;
    capitanVisitante?: string | null;
    primerArbitro?: string | null;
    segundoArbitro?: string | null;
    planillero?: string | null;
  };
  onConfirmarCierre: (
    payload: PayloadFinalizacionVoley
  ) => Promise<{ ok: boolean; error?: string }>;
  onHomologarAdmin?: (
    payload: PayloadHomologacionAdminVoley
  ) => Promise<{ ok: boolean; error?: string }>;
  onCerrar: () => void;
}

type PasoModal = 1 | 2 | 3 | 4;
type RolActivoCanvas =
  | "capitanLocal"
  | "capitanVisitante"
  | "primerArbitro"
  | "segundoArbitro"
  | "planillero"
  | null;

const PASOS_DEFINICION: Array<{
  numero: PasoModal;
  tituloCorto: string;
  titulo: string;
  icono: typeof Trophy;
}> = [
  { numero: 1, tituloCorto: "Resumen", titulo: "Resumen del partido", icono: Trophy },
  { numero: 2, tituloCorto: "Capitanes", titulo: "Firmas de Capitanes", icono: Users },
  { numero: 3, tituloCorto: "Árbitros", titulo: "Firmas Arbitrales", icono: UserCheck },
  {
    numero: 4,
    tituloCorto: "Planillero",
    titulo: "Planillero y Cierre Oficial",
    icono: ClipboardCheck,
  },
];

interface BloqueFirmaRolProps {
  idCampo: string;
  rolEtiqueta: string;
  subtitulo: string;
  badgeTexto?: string;
  nombre: string;
  onCambiarNombre: (valor: string) => void;
  firmaDataUrl: string | null;
  onGuardarFirma: (dataUrl: string) => void;
  canvasActivo: boolean;
  onAbrirCanvas: () => void;
  onCerrarCanvas: () => void;
  deshabilitado?: boolean;
  etiquetaPrecargada?: string;
}

function BloqueFirmaRol({
  idCampo,
  rolEtiqueta,
  subtitulo,
  badgeTexto = "Obligatorio",
  nombre,
  onCambiarNombre,
  firmaDataUrl,
  onGuardarFirma,
  canvasActivo,
  onAbrirCanvas,
  onCerrarCanvas,
  deshabilitado = false,
  etiquetaPrecargada,
}: BloqueFirmaRolProps) {
  const nombreValido = nombre.trim().length > 0;
  const completo = nombreValido && Boolean(firmaDataUrl);

  return (
    <div
      className={`rounded-2xl border p-4 transition-all ${
        completo
          ? "border-emerald-300 bg-emerald-50/45"
          : canvasActivo
            ? "border-[#F97316] bg-orange-50/25 ring-2 ring-orange-100"
            : "border-slate-200 bg-slate-50/70"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-black text-[#1A2A44]">{rolEtiqueta}</h4>
            {completo ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-800">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                Firmado
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-900">
                {badgeTexto}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">{subtitulo}</p>
        </div>

        {etiquetaPrecargada && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#1A2A44]/8 px-2.5 py-0.5 text-[10px] font-bold text-[#1A2A44] shrink-0">
            <ShieldCheck className="w-3 h-3 text-[#F97316]" />
            {etiquetaPrecargada}
          </span>
        )}
      </div>

      {/* Nombre completo del firmante */}
      <div className="mb-3">
        <label
          htmlFor={idCampo}
          className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1"
        >
          Nombre y apellido
        </label>
        <input
          id={idCampo}
          type="text"
          value={nombre}
          disabled={deshabilitado}
          onChange={(e) => onCambiarNombre(e.target.value)}
          placeholder={`Ingresá el nombre completo de ${rolEtiqueta.toLowerCase()}...`}
          maxLength={120}
          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-[#1A2A44] placeholder:text-slate-400 focus:border-[#F97316] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20 disabled:opacity-60"
        />
      </div>

      {/* Área de firma: Canvas activo, vista previa o botón para firmar */}
      {canvasActivo ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-3 shadow-xs">
          <FirmaCanvas
            etiqueta={`Firma digital · ${rolEtiqueta}${nombre.trim() ? ` (${nombre.trim()})` : ""}`}
            confirmando={deshabilitado}
            onCancelar={onCerrarCanvas}
            onConfirmar={(dataUrl) => {
              onGuardarFirma(dataUrl);
              onCerrarCanvas();
            }}
          />
        </div>
      ) : firmaDataUrl ? (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-xl bg-white border border-emerald-200 px-3.5 py-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-14 w-36 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={firmaDataUrl}
                alt={`Firma de ${rolEtiqueta}`}
                className="max-h-full max-w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black text-emerald-800">Firma registrada</p>
              <p className="text-[11px] text-slate-500 truncate">
                {nombre.trim() || "Completá el nombre arriba"}
              </p>
            </div>
          </div>
          <TooltipFvf texto={`Rehacer firma de ${rolEtiqueta}`} posicion="left">
            <button
              type="button"
              disabled={deshabilitado}
              onClick={onAbrirCanvas}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Volver a firmar
            </button>
          </TooltipFvf>
        </div>
      ) : (
        <TooltipFvf
          texto={`Abrir panel de firma para ${rolEtiqueta}`}
          detalle="Se puede firmar con el dedo en pantalla táctil o con el mouse"
          className="w-full"
        >
          <button
            type="button"
            disabled={deshabilitado}
            onClick={onAbrirCanvas}
            className="w-full min-h-[46px] rounded-xl border-2 border-dashed border-[#1A2A44]/30 hover:border-[#F97316] bg-white hover:bg-orange-50/50 text-[#1A2A44] font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
          >
            <PenLine className="w-4 h-4 text-[#F97316]" />
            Firmar en pantalla ({rolEtiqueta})
          </button>
        </TooltipFvf>
      )}
    </div>
  );
}

/**
 * MODAL SECUENCIAL DE FINALIZACIÓN DE PARTIDO — VOLEIBOL FVF (4 PASOS OBLIGATORIOS)
 * ---------------------------------------------------------------------------------
 * Paso 1: Resumen del partido, sets ganados, parciales, total de puntos y observaciones.
 * Paso 2: Firmas digitales + nombres precargados de Capitán Local y Capitán Visitante.
 * Paso 3: Firma del 1.º Árbitro + bloque dinámico del 2.º Árbitro SOLO si existe.
 * Paso 4: Firma del Planillero con nombre completo precargado desde sesión y Cierre Oficial.
 */
export function ModalFinalizacionVoley({
  abierto,
  matchId,
  localNombre,
  visitanteNombre,
  torneo,
  categoria,
  sets,
  formatoSets,
  ganador,
  modoCierre = "normal",
  isAdminOverride = false,
  jugadoresDisponibles = [],
  destacadosIniciales = [],
  observacionesIniciales = "",
  capitanLocalNombreInicial,
  capitanVisitanteNombreInicial,
  primerArbitroNombreInicial,
  tieneSegundoArbitro,
  segundoArbitroNombreInicial = "",
  planilleroNombreSesion,
  firmasPrevias,
  onConfirmarCierre,
  onHomologarAdmin,
  onCerrar,
}: ModalFinalizacionVoleyProps) {
  const [paso, setPaso] = useState<PasoModal>(1);
  const [observaciones, setObservaciones] = useState(observacionesIniciales);
  const [destacadosIds, setDestacadosIds] = useState<string[]>(() =>
    destacadosIniciales.slice(0, MAX_DESTACADOS_PARTIDO).map((d) => d.playerId)
  );
  const [modoHomologacionAbierto, setModoHomologacionAbierto] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [adminNotes, setAdminNotes] = useState(
    "Homologación oficial FVF · Resolución de Secretaría"
  );
  const [adminFirma, setAdminFirma] = useState<string | null>(null);
  const [canvasAdminAbierto, setCanvasAdminAbierto] = useState(false);

  const [capLocalNombre, setCapLocalNombre] = useState(capitanLocalNombreInicial);
  const [capLocalFirma, setCapLocalFirma] = useState<string | null>(
    firmasPrevias?.capitanLocal ?? null
  );

  const [capVisitNombre, setCapVisitNombre] = useState(capitanVisitanteNombreInicial);
  const [capVisitFirma, setCapVisitFirma] = useState<string | null>(
    firmasPrevias?.capitanVisitante ?? null
  );

  const [arb1Nombre, setArb1Nombre] = useState(primerArbitroNombreInicial);
  const [arb1Firma, setArb1Firma] = useState<string | null>(firmasPrevias?.primerArbitro ?? null);

  const [arb2Nombre, setArb2Nombre] = useState(segundoArbitroNombreInicial ?? "");
  const [arb2Firma, setArb2Firma] = useState<string | null>(firmasPrevias?.segundoArbitro ?? null);

  const [planilleroNombre, setPlanilleroNombre] = useState(planilleroNombreSesion);
  const [planilleroFirma, setPlanilleroFirma] = useState<string | null>(
    firmasPrevias?.planillero ?? null
  );

  const [canvasActivo, setCanvasActivo] = useState<RolActivoCanvas>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cierreExitoso, setCierreExitoso] = useState(false);

  // Cerrar con Escape si no está guardando
  useEffect(() => {
    if (!abierto || guardando) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [abierto, guardando, onCerrar]);

  // Cálculos del resumen del partido
  const setsGanados = useMemo(() => setsGanadosPorLado(sets), [sets]);

  const totalesPuntos = useMemo(() => {
    let home = 0;
    let away = 0;
    for (const s of sets) {
      home += s.home;
      away += s.away;
    }
    return { home, away };
  }, [sets]);

  const ganadorResuelto: LadoEquipo | null = useMemo(() => {
    if (ganador) return ganador;
    if (setsGanados.home > setsGanados.away) return "home";
    if (setsGanados.away > setsGanados.home) return "away";
    return null;
  }, [ganador, setsGanados]);

  const nombreGanador =
    ganadorResuelto === "home"
      ? localNombre
      : ganadorResuelto === "away"
        ? visitanteNombre
        : "Empate / Sin definir";

  // Validaciones estrictas por paso
  const paso2Valido =
    capLocalNombre.trim().length > 0 &&
    Boolean(capLocalFirma) &&
    capVisitNombre.trim().length > 0 &&
    Boolean(capVisitFirma);

  const paso3Valido =
    arb1Nombre.trim().length > 0 &&
    Boolean(arb1Firma) &&
    (!tieneSegundoArbitro || (arb2Nombre.trim().length > 0 && Boolean(arb2Firma)));

  const validacionPlanillero = useMemo(
    () => validarNombrePlanillero(planilleroNombre),
    [planilleroNombre]
  );

  const paso4Valido = validacionPlanillero.ok && Boolean(planilleroFirma);

  const destacadosSeleccionados = useMemo(
    () =>
      destacadosIds
        .map((id) => jugadoresDisponibles.find((j) => j.playerId === id))
        .filter((j): j is JugadorDestacadoPartido => Boolean(j))
        .slice(0, MAX_DESTACADOS_PARTIDO),
    [destacadosIds, jugadoresDisponibles]
  );

  const toggleDestacado = (playerId: string) => {
    setDestacadosIds((prev) => {
      if (prev.includes(playerId)) return prev.filter((id) => id !== playerId);
      if (prev.length >= MAX_DESTACADOS_PARTIDO) return prev;
      return [...prev, playerId];
    });
  };

  const faltantesPaso2 = useMemo(() => {
    const lista: string[] = [];
    if (!capLocalNombre.trim()) lista.push("nombre del Capitán Local");
    if (!capLocalFirma) lista.push("firma del Capitán Local");
    if (!capVisitNombre.trim()) lista.push("nombre del Capitán Visitante");
    if (!capVisitFirma) lista.push("firma del Capitán Visitante");
    return lista;
  }, [capLocalNombre, capLocalFirma, capVisitNombre, capVisitFirma]);

  const faltantesPaso3 = useMemo(() => {
    const lista: string[] = [];
    if (!arb1Nombre.trim()) lista.push("nombre del 1.º Árbitro");
    if (!arb1Firma) lista.push("firma del 1.º Árbitro");
    if (tieneSegundoArbitro) {
      if (!arb2Nombre.trim()) lista.push("nombre del 2.º Árbitro");
      if (!arb2Firma) lista.push("firma del 2.º Árbitro");
    }
    return lista;
  }, [arb1Nombre, arb1Firma, tieneSegundoArbitro, arb2Nombre, arb2Firma]);

  const faltantesPaso4 = useMemo(() => {
    const lista: string[] = [];
    if (!validacionPlanillero.ok) {
      lista.push(validacionPlanillero.error ?? "nombre válido del Planillero (solo letras)");
    }
    if (!planilleroFirma) lista.push("firma del Planillero");
    return lista;
  }, [validacionPlanillero, planilleroFirma]);

  const avanzarPaso = () => {
    setError(null);
    setCanvasActivo(null);
    if (paso === 1) {
      setPaso(2);
      return;
    }
    if (paso === 2) {
      if (!paso2Valido) {
        setError(`Falta completar: ${faltantesPaso2.join(", ")}.`);
        return;
      }
      setPaso(3);
      return;
    }
    if (paso === 3) {
      if (!paso3Valido) {
        setError(`Falta completar: ${faltantesPaso3.join(", ")}.`);
        return;
      }
      setPaso(4);
    }
  };

  const retrocederPaso = () => {
    setError(null);
    setCanvasActivo(null);
    if (paso > 1) {
      setPaso((p) => (p - 1) as PasoModal);
    }
  };

  const confirmarYGenerarActa = async () => {
    setError(null);
    if (!paso2Valido) {
      setPaso(2);
      setError(`Completá las firmas de ambos capitanes: ${faltantesPaso2.join(", ")}.`);
      return;
    }
    if (!paso3Valido) {
      setPaso(3);
      setError(`Completá las firmas arbitrales: ${faltantesPaso3.join(", ")}.`);
      return;
    }
    if (!paso4Valido || !capLocalFirma || !capVisitFirma || !arb1Firma || !planilleroFirma) {
      setError(`Falta completar: ${faltantesPaso4.join(", ")}.`);
      return;
    }
    if (tieneSegundoArbitro && !arb2Firma) {
      setPaso(3);
      setError("Falta la firma del 2.º Árbitro asignado.");
      return;
    }

    setGuardando(true);
    try {
      const res = await onConfirmarCierre({
        observaciones: observaciones.trim(),
        modoCierre,
        destacados: destacadosSeleccionados,
        capitanLocal: { nombre: capLocalNombre.trim(), dataUrl: capLocalFirma },
        capitanVisitante: { nombre: capVisitNombre.trim(), dataUrl: capVisitFirma },
        primerArbitro: { nombre: arb1Nombre.trim(), dataUrl: arb1Firma },
        segundoArbitro:
          tieneSegundoArbitro && arb2Firma
            ? { nombre: arb2Nombre.trim(), dataUrl: arb2Firma }
            : null,
        planillero: { nombre: planilleroNombre.trim(), dataUrl: planilleroFirma },
      });

      if (!res.ok) {
        setError(res.error || "No se pudo cerrar la planilla oficial. Intentá nuevamente.");
        return;
      }

      setCierreExitoso(true);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Ocurrió un error inesperado al finalizar el partido."
      );
    } finally {
      setGuardando(false);
    }
  };

  const ejecutarHomologacionAdmin = async () => {
    if (!onHomologarAdmin) return;
    setError(null);
    if (!adminPassword.trim()) {
      setError("Ingresá tu contraseña de Administrador para confirmar la homologación.");
      return;
    }

    setGuardando(true);
    try {
      const res = await onHomologarAdmin({
        passwordInput: adminPassword,
        adminNotes: adminNotes.trim(),
        adminSignature: adminFirma,
        observaciones: observaciones.trim(),
        modoCierre,
        destacados: destacadosSeleccionados,
        firmasParciales: {
          capitanLocal: capLocalFirma
            ? { nombre: capLocalNombre.trim(), dataUrl: capLocalFirma }
            : null,
          capitanVisitante: capVisitFirma
            ? { nombre: capVisitNombre.trim(), dataUrl: capVisitFirma }
            : null,
          primerArbitro: arb1Firma ? { nombre: arb1Nombre.trim(), dataUrl: arb1Firma } : null,
          segundoArbitro: arb2Firma ? { nombre: arb2Nombre.trim(), dataUrl: arb2Firma } : null,
          planillero: planilleroFirma
            ? { nombre: planilleroNombre.trim(), dataUrl: planilleroFirma }
            : null,
        },
      });
      if (!res.ok) {
        setError(res.error || "No se pudo completar la homologación administrativa.");
        return;
      }
      setModoHomologacionAbierto(false);
      setCierreExitoso(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Error inesperado al ejecutar la homologación."
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <AnimatePresence>
      {abierto && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-finalizacion-voley-titulo"
          className="fixed inset-0 z-[135] bg-[#1A2A44]/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 360, damping: 30 }}
            className="w-full sm:max-w-2xl max-h-[94dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200/90 overflow-hidden"
          >
            {/* CABECERA INSTITUCIONAL FVF + STEPPER DE 4 PASOS */}
            <div className="relative bg-gradient-to-br from-[#1A2A44] via-[#213659] to-[#132036] px-5 sm:px-6 pt-5 pb-4 text-white shrink-0 overflow-hidden">
              <div className="pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full bg-[#F97316]/20 blur-2xl" />
              <div className="relative flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-white/10 ring-1 ring-white/20 flex items-center justify-center shrink-0">
                    <FileBadge className="w-5 h-5 text-[#F97316]" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#F97316]">
                      Cierre Oficial de Partido · FVF Voleibol
                    </span>
                    <h2
                      id="modal-finalizacion-voley-titulo"
                      className="font-serif text-lg sm:text-xl font-black leading-tight mt-0.5 truncate"
                    >
                      {cierreExitoso
                        ? "Planilla Oficial A4 Generada"
                        : `${localNombre} vs ${visitanteNombre}`}
                    </h2>
                    <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                      {torneo} · {categoria} · Formato Bo{formatoSets}
                    </p>
                  </div>
                </div>

                {!guardando && (
                  <TooltipFvf
                    texto={cierreExitoso ? "Cerrar ventana" : "Cerrar y volver al marcador"}
                    posicion="left"
                  >
                    <button
                      type="button"
                      onClick={onCerrar}
                      aria-label="Cerrar modal de finalización"
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </TooltipFvf>
                )}
              </div>

              {/* Stepper visual de los 4 pasos obligatorios */}
              {!cierreExitoso && (
                <nav
                  aria-label="Pasos de finalización del partido"
                  className="relative mt-4 grid grid-cols-4 gap-1.5"
                >
                  {PASOS_DEFINICION.map((p) => {
                    const Icono = p.icono;
                    const activo = paso === p.numero;
                    const completado =
                      (p.numero === 1 && paso > 1) ||
                      (p.numero === 2 && paso2Valido && paso > 2) ||
                      (p.numero === 3 && paso3Valido && paso > 3);
                    const navegable = p.numero < paso;

                    return (
                      <button
                        key={p.numero}
                        type="button"
                        disabled={!navegable || guardando}
                        onClick={() => {
                          if (navegable) {
                            setError(null);
                            setCanvasActivo(null);
                            setPaso(p.numero);
                          }
                        }}
                        className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[11px] font-black transition ${
                          activo
                            ? "bg-[#F97316] text-white shadow-md shadow-orange-500/25"
                            : completado
                              ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 hover:bg-emerald-500/30 cursor-pointer"
                              : "bg-white/8 text-slate-300/70 border border-white/10 cursor-default"
                        }`}
                      >
                        {completado ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        ) : (
                          <Icono className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="hidden sm:inline truncate">
                          {p.numero}. {p.tituloCorto}
                        </span>
                        <span className="sm:hidden">{p.numero}</span>
                      </button>
                    );
                  })}
                </nav>
              )}
            </div>

            {/* CUERPO CON SCROLL */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-bold text-rose-800"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {cierreExitoso ? (
                <div className="py-6 flex flex-col items-center text-center gap-4">
                  <div className="w-16 h-16 rounded-3xl bg-emerald-100 text-emerald-600 flex items-center justify-center shadow-inner">
                    <Award className="w-9 h-9" />
                  </div>
                  <div className="space-y-1 max-w-md">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Acta Oficial Validada
                    </span>
                    <h3 className="font-serif text-2xl font-black text-[#1A2A44]">
                      ¡Partido cerrado oficialmente!
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      Todas las firmas digitales y parciales quedaron registrados. Ganador oficial:{" "}
                      <strong className="text-[#1A2A44]">{nombreGanador}</strong> (
                      {setsGanados.home} - {setsGanados.away} en sets).
                    </p>
                  </div>

                  {/* Resumen compacto de parciales */}
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {sets.map((s) => (
                      <span
                        key={s.numero}
                        className="rounded-xl bg-slate-100 border border-slate-200 px-3 py-1.5 font-mono text-xs font-black text-[#1A2A44]"
                      >
                        Set {s.numero}: {s.home} - {s.away}
                      </span>
                    ))}
                  </div>

                  <div className="w-full max-w-md flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-2">
                    <Link
                      href={`/planilla-oficial/${matchId}`}
                      target="_blank"
                      className="flex-1 min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-r from-[#1A2A44] to-[#243B61] hover:from-[#F97316] hover:to-[#EA580C] text-white font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg transition"
                    >
                      <Printer className="w-4 h-4" />
                      Abrir Planilla Oficial A4
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={onCerrar}
                      className="min-h-[48px] px-5 py-3 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs uppercase tracking-wider transition cursor-pointer"
                    >
                      Volver a la planilla
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* PASO 1: RESUMEN DEL PARTIDO */}
                  {paso === 1 && (
                    <div className="space-y-4">
                      {/* Tarjeta de ganador y resultado global */}
                      <div className="rounded-3xl bg-gradient-to-br from-[#1A2A44] to-[#243C63] text-white p-5 shadow-lg">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-2xl bg-[#F97316] text-white flex items-center justify-center shadow-lg shadow-orange-500/30 shrink-0">
                              <Trophy className="w-6 h-6" />
                            </div>
                            <div>
                              <span className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-300">
                                Equipo Ganador Oficial
                              </span>
                              <h3 className="font-serif text-xl sm:text-2xl font-black leading-tight">
                                {nombreGanador}
                              </h3>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 rounded-2xl bg-white/10 border border-white/15 px-4 py-2.5 self-start sm:self-center">
                            <div className="text-center">
                              <span className="block text-[9px] font-black uppercase text-slate-300 truncate max-w-[80px]">
                                {localNombre}
                              </span>
                              <span className="font-mono text-3xl font-black">
                                {setsGanados.home}
                              </span>
                            </div>
                            <span className="text-xs font-black text-[#F97316]">—</span>
                            <div className="text-center">
                              <span className="block text-[9px] font-black uppercase text-slate-300 truncate max-w-[80px]">
                                {visitanteNombre}
                              </span>
                              <span className="font-mono text-3xl font-black">
                                {setsGanados.away}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Tabla de parciales por set + Total de puntos */}
                      <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
                        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                          <span className="text-[11px] font-black uppercase tracking-wider text-[#1A2A44]">
                            Parciales por set
                          </span>
                          <span className="text-[11px] font-bold text-slate-500">
                            {sets.length} {sets.length === 1 ? "set jugado" : "sets jugados"}
                          </span>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-slate-100 text-[10px] font-black uppercase tracking-wider text-slate-400">
                                <th className="py-2.5 px-4 text-left">Set</th>
                                <th className="py-2.5 px-3 text-center">{localNombre}</th>
                                <th className="py-2.5 px-3 text-center">{visitanteNombre}</th>
                                <th className="py-2.5 px-3 text-center">Duración</th>
                                <th className="py-2.5 px-4 text-right">Ganador</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {sets.map((s) => {
                                const gSet =
                                  s.home > s.away
                                    ? localNombre
                                    : s.away > s.home
                                      ? visitanteNombre
                                      : "—";
                                return (
                                  <tr key={s.numero} className="hover:bg-slate-50/70">
                                    <td className="py-2.5 px-4 font-black text-[#1A2A44]">
                                      Set {s.numero}
                                    </td>
                                    <td
                                      className={`py-2.5 px-3 text-center font-mono text-sm font-black ${
                                        s.home > s.away ? "text-emerald-700" : "text-slate-600"
                                      }`}
                                    >
                                      {s.home}
                                    </td>
                                    <td
                                      className={`py-2.5 px-3 text-center font-mono text-sm font-black ${
                                        s.away > s.home ? "text-emerald-700" : "text-slate-600"
                                      }`}
                                    >
                                      {s.away}
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-mono text-xs font-bold text-slate-500">
                                      {typeof s.duracionMin === "number" ? `${s.duracionMin} min` : "—"}
                                    </td>
                                    <td className="py-2.5 px-4 text-right font-bold text-slate-600 truncate max-w-[160px]">
                                      {gSet}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot>
                              <tr className="bg-[#1A2A44]/[0.04] border-t border-slate-200 font-black text-[#1A2A44]">
                                <td className="py-2.5 px-4 uppercase text-[11px]">Total puntos</td>
                                <td className="py-2.5 px-3 text-center font-mono text-sm">
                                  {totalesPuntos.home}
                                </td>
                                <td className="py-2.5 px-3 text-center font-mono text-sm">
                                  {totalesPuntos.away}
                                </td>
                                <td className="py-2.5 px-3 text-center font-mono text-xs text-slate-500">
                                  —
                                </td>
                                <td className="py-2.5 px-4 text-right text-[11px] text-[#F97316]">
                                  Sets {setsGanados.home} - {setsGanados.away}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>

                      {/* Selector de 4 Jugadores Destacados del Encuentro (para Placa Deportiva Compartible) */}
                      {jugadoresDisponibles.length > 0 && (
                        <div className="rounded-2xl border border-orange-200/80 bg-orange-50/40 p-4 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Star className="w-4 h-4 text-[#F97316] fill-[#F97316]" />
                              <span className="text-xs font-black text-[#1A2A44]">
                                4 Jugadores Destacados del Encuentro
                              </span>
                            </div>
                            <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white border border-orange-200 text-[#EA580C]">
                              {destacadosIds.length}/{MAX_DESTACADOS_PARTIDO} seleccionados
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            Se mostrarán en las tarjetas oficiales del Modal de Resultados y en la
                            Placa Deportiva Compartible para Designaciones y Clubes.
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-1">
                            {jugadoresDisponibles.map((j) => {
                              const activo = destacadosIds.includes(j.playerId);
                              const limiteAlcanzado =
                                !activo && destacadosIds.length >= MAX_DESTACADOS_PARTIDO;
                              return (
                                <button
                                  key={j.playerId}
                                  type="button"
                                  disabled={limiteAlcanzado}
                                  onClick={() => toggleDestacado(j.playerId)}
                                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center gap-2 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                                    activo
                                      ? "border-[#F97316] bg-white ring-2 ring-[#F97316]/25 shadow-xs"
                                      : "border-slate-200 bg-white/80 hover:border-slate-300"
                                  }`}
                                >
                                  <span
                                    className={`w-7 h-7 rounded-lg font-mono font-black text-[11px] flex items-center justify-center shrink-0 ${
                                      j.lado === "home"
                                        ? "bg-[#1A2A44] text-white"
                                        : "bg-[#F97316] text-white"
                                    }`}
                                  >
                                    #{j.numero}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-[#1A2A44] truncate">
                                      {j.nombre}
                                    </p>
                                    <p className="text-[10px] text-slate-500 truncate">
                                      {j.equipoNombre}
                                    </p>
                                  </div>
                                  {activo && (
                                    <CheckCircle2 className="w-4 h-4 text-[#F97316] shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Observaciones opcionales */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="obs-finalizacion-voley"
                            className="text-xs font-black text-[#1A2A44]"
                          >
                            Observaciones del encuentro (opcional)
                          </label>
                          <span className="text-[10px] font-bold text-slate-400">
                            {observaciones.length}/2000
                          </span>
                        </div>
                        <textarea
                          id="obs-finalizacion-voley"
                          value={observaciones}
                          onChange={(e) => setObservaciones(e.target.value)}
                          rows={3}
                          maxLength={2000}
                          placeholder="Incidentes, protestas, novedades de cancha o comentarios para el acta oficial..."
                          className="w-full rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#1A2A44] placeholder:text-slate-400 focus:border-[#F97316] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20 resize-none"
                        />
                      </div>
                    </div>
                  )}

                  {/* PASO 2: FIRMAS DE CAPITANES */}
                  {paso === 2 && (
                    <div className="space-y-3.5">
                      <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-600">
                        <strong className="text-[#1A2A44]">Paso 2 de 4 · Capitanes en cancha:</strong>{" "}
                        verificá el nombre precargado y solicitá la firma digital de ambos capitanes
                        para conformar el resultado oficial.
                      </div>

                      <BloqueFirmaRol
                        idCampo="firma-capitan-local"
                        rolEtiqueta={`Capitán Local · ${localNombre}`}
                        subtitulo="Representante oficial del equipo local en el acta A4"
                        nombre={capLocalNombre}
                        onCambiarNombre={setCapLocalNombre}
                        firmaDataUrl={capLocalFirma}
                        onGuardarFirma={setCapLocalFirma}
                        canvasActivo={canvasActivo === "capitanLocal"}
                        onAbrirCanvas={() => setCanvasActivo("capitanLocal")}
                        onCerrarCanvas={() => setCanvasActivo(null)}
                        deshabilitado={guardando}
                        etiquetaPrecargada={
                          capitanLocalNombreInicial ? "Capitán designado" : undefined
                        }
                      />

                      <BloqueFirmaRol
                        idCampo="firma-capitan-visitante"
                        rolEtiqueta={`Capitán Visitante · ${visitanteNombre}`}
                        subtitulo="Representante oficial del equipo visitante en el acta A4"
                        nombre={capVisitNombre}
                        onCambiarNombre={setCapVisitNombre}
                        firmaDataUrl={capVisitFirma}
                        onGuardarFirma={setCapVisitFirma}
                        canvasActivo={canvasActivo === "capitanVisitante"}
                        onAbrirCanvas={() => setCanvasActivo("capitanVisitante")}
                        onCerrarCanvas={() => setCanvasActivo(null)}
                        deshabilitado={guardando}
                        etiquetaPrecargada={
                          capitanVisitanteNombreInicial ? "Capitán designado" : undefined
                        }
                      />
                    </div>
                  )}

                  {/* PASO 3: FIRMAS ARBITRALES (1.º ÁRBITRO + 2.º ÁRBITRO CONDICIONAL) */}
                  {paso === 3 && (
                    <div className="space-y-3.5">
                      <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-600">
                        <strong className="text-[#1A2A44]">Paso 3 de 4 · Cuerpo Arbitral:</strong>{" "}
                        {tieneSegundoArbitro
                          ? "este partido tiene 1.º y 2.º Árbitro asignados; ambos deben firmar el acta."
                          : "se requiere la firma digital del 1.º Árbitro principal del encuentro."}
                      </div>

                      <BloqueFirmaRol
                        idCampo="firma-primer-arbitro"
                        rolEtiqueta="1.º Árbitro (Principal)"
                        subtitulo="Autoridad máxima del encuentro · validación obligatoria FVF"
                        nombre={arb1Nombre}
                        onCambiarNombre={setArb1Nombre}
                        firmaDataUrl={arb1Firma}
                        onGuardarFirma={setArb1Firma}
                        canvasActivo={canvasActivo === "primerArbitro"}
                        onAbrirCanvas={() => setCanvasActivo("primerArbitro")}
                        onCerrarCanvas={() => setCanvasActivo(null)}
                        deshabilitado={guardando}
                        etiquetaPrecargada={
                          primerArbitroNombreInicial ? "Terna confirmada" : undefined
                        }
                      />

                      {tieneSegundoArbitro ? (
                        <BloqueFirmaRol
                          idCampo="firma-segundo-arbitro"
                          rolEtiqueta="2.º Árbitro"
                          subtitulo="Asistente arbitral asignado al partido · firma habilitada dinámicamente"
                          badgeTexto="Obligatorio (Asignado)"
                          nombre={arb2Nombre}
                          onCambiarNombre={setArb2Nombre}
                          firmaDataUrl={arb2Firma}
                          onGuardarFirma={setArb2Firma}
                          canvasActivo={canvasActivo === "segundoArbitro"}
                          onAbrirCanvas={() => setCanvasActivo("segundoArbitro")}
                          onCerrarCanvas={() => setCanvasActivo(null)}
                          deshabilitado={guardando}
                          etiquetaPrecargada="2.º Árbitro asignado"
                        />
                      ) : (
                        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-3 text-xs text-slate-500 flex items-center gap-2.5">
                          <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>
                            Este encuentro no tiene un <strong>2.º Árbitro</strong> asignado, por lo
                            que solo se solicita la firma del 1.º Árbitro.
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* PASO 4: FIRMA DEL PLANILLERO Y CIERRE OFICIAL */}
                  {paso === 4 && (
                    <div className="space-y-4">
                      <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-600">
                        <strong className="text-[#1A2A44]">
                          Paso 4 de 4 · Planillero y Cierre Definitivo:
                        </strong>{" "}
                        tu nombre fue precargado automáticamente desde la sesión activa. Firmá para
                        sellar el partido y habilitar la Planilla Oficial A4.
                      </div>

                      <BloqueFirmaRol
                        idCampo="firma-planillero-oficial"
                        rolEtiqueta="Planillero / Oficial de Mesa"
                        subtitulo="Responsable de la planilla digital oficial"
                        nombre={planilleroNombre}
                        onCambiarNombre={setPlanilleroNombre}
                        firmaDataUrl={planilleroFirma}
                        onGuardarFirma={setPlanilleroFirma}
                        canvasActivo={canvasActivo === "planillero"}
                        onAbrirCanvas={() => setCanvasActivo("planillero")}
                        onCerrarCanvas={() => setCanvasActivo(null)}
                        deshabilitado={guardando}
                        etiquetaPrecargada="Precargado desde tu sesión"
                      />

                      {/* Checklist visual de validación final antes de sellar */}
                      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                          Resumen de validación del acta oficial
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div className="flex items-center gap-2 text-emerald-800 font-bold">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="truncate">Cap. Local: {capLocalNombre.trim()}</span>
                          </div>
                          <div className="flex items-center gap-2 text-emerald-800 font-bold">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="truncate">Cap. Visita: {capVisitNombre.trim()}</span>
                          </div>
                          <div className="flex items-center gap-2 text-emerald-800 font-bold">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="truncate">1.º Árbitro: {arb1Nombre.trim()}</span>
                          </div>
                          {tieneSegundoArbitro && (
                            <div className="flex items-center gap-2 text-emerald-800 font-bold">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span className="truncate">2.º Árbitro: {arb2Nombre.trim()}</span>
                            </div>
                          )}
                          <div
                            className={`flex items-center gap-2 font-bold ${
                              paso4Valido ? "text-emerald-800" : "text-amber-700"
                            }`}
                          >
                            {paso4Valido ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                            )}
                            <span className="truncate">
                              Planillero: {planilleroNombre.trim() || "Pendiente"}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Bloque exclusivo Modo Secretaría / Homologación Administrativa */}
                      {isAdminOverride && onHomologarAdmin && (
                        <div className="rounded-2xl border-2 border-[#1A2A44]/25 bg-slate-900 text-white p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <ShieldAlert className="w-4 h-4 text-[#F97316]" />
                              <span className="text-xs font-black uppercase tracking-wider">
                                Homologación Administrativa (Modo Secretaría)
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setModoHomologacionAbierto((v) => !v)}
                              className="min-h-[36px] px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-bold transition cursor-pointer"
                            >
                              {modoHomologacionAbierto ? "Ocultar" : "Abrir Sello Admin"}
                            </button>
                          </div>

                          {modoHomologacionAbierto && (
                            <div className="space-y-3 pt-2 border-t border-white/10">
                              <p className="text-[11px] text-slate-300">
                                Inyecta el sello forense oficial <code>closed_by</code>, avala el
                                cierre incluso ante firmas pendientes y recalcula posiciones al
                                instante. Requiere contraseña de Administrador.
                              </p>
                              <div>
                                <label
                                  htmlFor="homologate-admin-pass"
                                  className="block text-[10px] font-black uppercase tracking-wider text-slate-300 mb-1"
                                >
                                  Contraseña de Administrador (obligatoria)
                                </label>
                                <div className="relative">
                                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                  <input
                                    id="homologate-admin-pass"
                                    type="password"
                                    value={adminPassword}
                                    onChange={(e) => setAdminPassword(e.target.value)}
                                    placeholder="••••••••"
                                    className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-white/15 pl-9 pr-3 py-2 text-sm text-white focus:border-[#F97316] focus:outline-none"
                                  />
                                </div>
                              </div>
                              <div>
                                <label
                                  htmlFor="homologate-admin-notes"
                                  className="block text-[10px] font-black uppercase tracking-wider text-slate-300 mb-1"
                                >
                                  Resolución / Motivo administrativo
                                </label>
                                <input
                                  id="homologate-admin-notes"
                                  type="text"
                                  value={adminNotes}
                                  onChange={(e) => setAdminNotes(e.target.value)}
                                  className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-white/15 px-3 py-2 text-xs text-white focus:border-[#F97316] focus:outline-none"
                                />
                              </div>

                              {canvasAdminAbierto ? (
                                <div className="rounded-xl bg-white p-2 text-slate-900">
                                  <FirmaCanvas
                                    etiqueta="Firma administrativa (opcional)"
                                    confirmando={guardando}
                                    onCancelar={() => setCanvasAdminAbierto(false)}
                                    onConfirmar={(d) => {
                                      setAdminFirma(d);
                                      setCanvasAdminAbierto(false);
                                    }}
                                  />
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setCanvasAdminAbierto(true)}
                                  className="w-full min-h-[44px] rounded-xl border border-dashed border-white/30 hover:border-[#F97316] text-xs font-bold text-slate-200 flex items-center justify-center gap-2 transition cursor-pointer"
                                >
                                  <PenLine className="w-4 h-4 text-[#F97316]" />
                                  {adminFirma
                                    ? "Firma administrativa cargada (rehacer)"
                                    : "Agregar firma administrativa (opcional)"}
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={guardando || !adminPassword.trim()}
                                onClick={() => void ejecutarHomologacionAdmin()}
                                className="w-full min-h-[46px] rounded-xl bg-[#F97316] hover:bg-orange-600 disabled:opacity-45 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
                              >
                                {guardando ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <ShieldCheck className="w-4 h-4" />
                                )}
                                Homologar y Cerrar Acta Oficial (Override)
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* PIE CON NAVEGACIÓN SECUENCIAL ESTRICTA */}
            {!cierreExitoso && (
              <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shrink-0">
                {paso === 1 ? (
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={onCerrar}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-black uppercase tracking-wider transition cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={guardando}
                    onClick={retrocederPaso}
                    className="min-h-[44px] px-4 py-2.5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Anterior
                  </button>
                )}

                {paso < 4 ? (
                  <TooltipFvf
                    texto={
                      paso === 2 && !paso2Valido
                        ? `Falta: ${faltantesPaso2.join(", ")}`
                        : paso === 3 && !paso3Valido
                          ? `Falta: ${faltantesPaso3.join(", ")}`
                          : "Continuar al siguiente paso"
                    }
                    className="w-full sm:w-auto"
                  >
                    <button
                      type="button"
                      disabled={
                        guardando ||
                        (paso === 2 && !paso2Valido) ||
                        (paso === 3 && !paso3Valido)
                      }
                      onClick={avanzarPaso}
                      className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-2xl bg-[#1A2A44] hover:bg-[#243B61] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-md disabled:shadow-none transition cursor-pointer disabled:cursor-not-allowed"
                    >
                      Siguiente
                      <ArrowRight className="w-4 h-4 text-[#F97316]" />
                    </button>
                  </TooltipFvf>
                ) : (
                  <TooltipFvf
                    texto={
                      paso4Valido
                        ? "Guardar todas las firmas y emitir la Planilla Oficial A4"
                        : `Falta: ${faltantesPaso4.join(", ")}`
                    }
                    className="w-full sm:w-auto"
                  >
                    <button
                      type="button"
                      disabled={guardando || !paso4Valido}
                      onClick={() => void confirmarYGenerarActa()}
                      className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 disabled:shadow-none transition cursor-pointer disabled:cursor-not-allowed"
                    >
                      {guardando ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Sellando Planilla Oficial…
                        </>
                      ) : (
                        <>
                          <FileBadge className="w-4 h-4" />
                          Confirmar y generar Planilla Oficial A4
                        </>
                      )}
                    </button>
                  </TooltipFvf>
                )}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
