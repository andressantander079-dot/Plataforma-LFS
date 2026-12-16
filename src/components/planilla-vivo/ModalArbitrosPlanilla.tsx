"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ClipboardList,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
  PenLine,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";

export interface ArbitroDisponibleOption {
  id: string;
  nombre: string;
  rol: string;
}

export interface DatosCuerpoArbitralPlanilla {
  arbitroPrincipalId: string | null;
  arbitroPrincipalNombre: string;
  segundoArbitroNombre: string;
  planilleroNombre: string;
}

export interface ModalArbitrosPlanillaProps {
  abierto: boolean;
  obligatorio?: boolean;
  arbitrosDisponibles: ArbitroDisponibleOption[];
  inicial: {
    arbitroPrincipalId?: string | null;
    arbitroPrincipalNombre?: string;
    segundoArbitroNombre?: string;
    planilleroNombre?: string;
  };
  guardando?: boolean;
  onConfirmar: (datos: DatosCuerpoArbitralPlanilla) => void;
  onCerrar?: () => void;
}

type CampoActivo = "principal" | "segundo" | "planillero" | null;

function normalizarTexto(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function etiquetaRolArbitro(rol: string): string {
  const limpio = rol.trim().toLowerCase();
  if (limpio === "arbitro" || limpio === "referee") return "Árbitro FVF";
  if (limpio === "arbitro_asistente") return "Árbitro Asistente";
  if (limpio === "admin") return "Admin / Oficial";
  if (limpio === "planillero") return "Planillero";
  return rol ? rol.charAt(0).toUpperCase() + rol.slice(1) : "Oficial FVF";
}

interface SelectorArbitroCampoProps {
  idCampo: Exclude<CampoActivo, null>;
  etiqueta: string;
  subtitulo: string;
  obligatorioCampo?: boolean;
  placeholder: string;
  valorNombre: string;
  vinculadoId?: string | null;
  icono: typeof UserCheck;
  abiertoLista: boolean;
  arbitrosDisponibles: ArbitroDisponibleOption[];
  errorTexto?: string | null;
  deshabilitado?: boolean;
  onCambiarTexto: (nuevoTexto: string) => void;
  onSeleccionarArbitro: (arbitro: ArbitroDisponibleOption) => void;
  onLimpiar: () => void;
  onAlternarLista: () => void;
  onEnfocar: () => void;
}

function SelectorArbitroCampo({
  idCampo,
  etiqueta,
  subtitulo,
  obligatorioCampo = false,
  placeholder,
  valorNombre,
  vinculadoId,
  icono: Icono,
  abiertoLista,
  arbitrosDisponibles,
  errorTexto,
  deshabilitado = false,
  onCambiarTexto,
  onSeleccionarArbitro,
  onLimpiar,
  onAlternarLista,
  onEnfocar,
}: SelectorArbitroCampoProps) {
  const filtrados = useMemo(() => {
    const q = normalizarTexto(valorNombre);
    if (!q) return arbitrosDisponibles;
    return arbitrosDisponibles.filter(
      (a) => normalizarTexto(a.nombre).includes(q) || normalizarTexto(a.rol).includes(q)
    );
  }, [arbitrosDisponibles, valorNombre]);

  const tieneValor = valorNombre.trim().length > 0;
  const estaVinculado = Boolean(vinculadoId);

  return (
    <div
      className={`rounded-2xl border p-3.5 sm:p-4 transition-all ${
        errorTexto
          ? "border-rose-300 bg-rose-50/40 ring-2 ring-rose-100"
          : abiertoLista
            ? "border-[#F97316] bg-orange-50/25 ring-2 ring-orange-100/80"
            : "border-slate-200 bg-slate-50/60 hover:border-slate-300"
      }`}
    >
      {/* Cabecera del rol */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              obligatorioCampo
                ? "bg-[#1A2A44] text-[#F97316] shadow-sm"
                : "bg-white border border-slate-200 text-[#1A2A44]"
            }`}
          >
            <Icono className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <label
              htmlFor={`campo-arbitro-${idCampo}`}
              className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-[#1A2A44] leading-tight"
            >
              <span>{etiqueta}</span>
              {obligatorioCampo ? (
                <span className="inline-flex items-center rounded-full bg-[#F97316]/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#EA580C]">
                  Obligatorio
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  Opcional
                </span>
              )}
            </label>
            <p className="text-[11px] text-slate-500 leading-snug mt-0.5">{subtitulo}</p>
          </div>
        </div>

        {/* Estado de vinculación */}
        {tieneValor && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider shrink-0 ${
              estaVinculado
                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                : "bg-blue-50 text-[#1A2A44] border border-blue-200/80"
            }`}
          >
            {estaVinculado ? (
              <>
                <Check className="w-3 h-3 text-emerald-600" /> Colegio FVF
              </>
            ) : (
              <>
                <PenLine className="w-3 h-3 text-[#F97316]" /> Carga manual
              </>
            )}
          </span>
        )}
      </div>

      {/* Input buscable / texto libre */}
      <div className="relative flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            id={`campo-arbitro-${idCampo}`}
            type="text"
            value={valorNombre}
            disabled={deshabilitado}
            onFocus={onEnfocar}
            onChange={(e) => onCambiarTexto(e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-10 py-2.5 text-sm font-semibold text-[#1A2A44] placeholder:text-slate-400 focus:border-[#F97316] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20 transition disabled:opacity-60"
          />
          {tieneValor && !deshabilitado && (
            <TooltipFvf texto="Limpiar campo" posicion="left">
              <button
                type="button"
                onClick={onLimpiar}
                aria-label={`Limpiar ${etiqueta}`}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </TooltipFvf>
          )}
        </div>

        {arbitrosDisponibles.length > 0 && (
          <TooltipFvf
            texto={abiertoLista ? "Ocultar listado de árbitros" : "Elegir del Colegio de Árbitros"}
            detalle={`${arbitrosDisponibles.length} registrados en FVF`}
            posicion="left"
          >
            <button
              type="button"
              disabled={deshabilitado}
              onClick={onAlternarLista}
              aria-expanded={abiertoLista}
              aria-label={`Mostrar listado para ${etiqueta}`}
              className={`min-h-[44px] min-w-[44px] px-3 rounded-xl border font-bold text-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 disabled:opacity-50 ${
                abiertoLista
                  ? "bg-[#1A2A44] text-white border-[#1A2A44]"
                  : "bg-white text-[#1A2A44] border-slate-300 hover:border-[#1A2A44] hover:bg-slate-50"
              }`}
            >
              <span className="hidden sm:inline">Lista</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${abiertoLista ? "rotate-180" : ""}`}
              />
            </button>
          </TooltipFvf>
        )}
      </div>

      {errorTexto && (
        <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-rose-600">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorTexto}</span>
        </p>
      )}

      {/* Listado buscable desplegable inline (sin recortes en mobile ni desktop) */}
      <AnimatePresence initial={false}>
        {abiertoLista && arbitrosDisponibles.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <div className="mt-2.5 rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400">
                <span>Colegio de Árbitros FVF</span>
                <span>{filtrados.length} resultados</span>
              </div>
              {filtrados.length === 0 ? (
                <div className="px-3.5 py-3 text-xs text-slate-500">
                  Sin coincidencias en el padrón. Podés dejar escrito{" "}
                  <strong className="text-[#1A2A44]">&ldquo;{valorNombre.trim()}&rdquo;</strong> como
                  carga manual.
                </div>
              ) : (
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                  {filtrados.map((arb) => {
                    const seleccionado =
                      vinculadoId === arb.id ||
                      normalizarTexto(valorNombre) === normalizarTexto(arb.nombre);
                    return (
                      <button
                        key={arb.id}
                        type="button"
                        onClick={() => onSeleccionarArbitro(arb)}
                        className={`w-full min-h-[44px] px-3.5 py-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                          seleccionado
                            ? "bg-orange-50/90 text-[#1A2A44]"
                            : "hover:bg-slate-50 text-[#1A2A44]"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-bold truncate">{arb.nombre}</p>
                          <p className="text-[10px] font-semibold text-slate-500">
                            {etiquetaRolArbitro(arb.rol)}
                          </p>
                        </div>
                        {seleccionado ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#F97316] px-2 py-0.5 text-[10px] font-black text-white shrink-0">
                            <Check className="w-3 h-3" /> Elegido
                          </span>
                        ) : (
                          <span className="text-[10px] font-black uppercase tracking-wider text-[#F97316] shrink-0">
                            Elegir
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * MODAL DE DESIGNACIÓN DE CUERPO ARBITRAL — PLANILLA EN VIVO FVF
 * Aparece al ingresar a la planilla cuando aún no se confirmó el cuerpo arbitral
 * (en modo obligatorio) y puede reabrirse luego para editar la terna oficial.
 */
export function ModalArbitrosPlanilla({
  abierto,
  obligatorio = false,
  arbitrosDisponibles,
  inicial,
  guardando = false,
  onConfirmar,
  onCerrar,
}: ModalArbitrosPlanillaProps) {
  const [arbitroPrincipalId, setArbitroPrincipalId] = useState<string | null>(null);
  const [arbitroPrincipalNombre, setArbitroPrincipalNombre] = useState("");
  const [segundoArbitroNombre, setSegundoArbitroNombre] = useState("");
  const [planilleroNombre, setPlanilleroNombre] = useState("");
  const [campoActivo, setCampoActivo] = useState<CampoActivo>(null);
  const [errorPrincipal, setErrorPrincipal] = useState<string | null>(null);
  const [prevSync, setPrevSync] = useState({
    abierto,
    arbitroPrincipalId: inicial.arbitroPrincipalId,
    arbitroPrincipalNombre: inicial.arbitroPrincipalNombre,
    segundoArbitroNombre: inicial.segundoArbitroNombre,
    planilleroNombre: inicial.planilleroNombre,
    arbitrosDisponibles,
  });

  // Sincronizar valores iniciales cada vez que el modal se abre sin efecto en cascada
  if (
    prevSync.abierto !== abierto ||
    prevSync.arbitroPrincipalId !== inicial.arbitroPrincipalId ||
    prevSync.arbitroPrincipalNombre !== inicial.arbitroPrincipalNombre ||
    prevSync.segundoArbitroNombre !== inicial.segundoArbitroNombre ||
    prevSync.planilleroNombre !== inicial.planilleroNombre ||
    prevSync.arbitrosDisponibles !== arbitrosDisponibles
  ) {
    setPrevSync({
      abierto,
      arbitroPrincipalId: inicial.arbitroPrincipalId,
      arbitroPrincipalNombre: inicial.arbitroPrincipalNombre,
      segundoArbitroNombre: inicial.segundoArbitroNombre,
      planilleroNombre: inicial.planilleroNombre,
      arbitrosDisponibles,
    });
    if (abierto) {
      const matchPorId = inicial.arbitroPrincipalId
        ? arbitrosDisponibles.find((a) => a.id === inicial.arbitroPrincipalId) ?? null
        : null;

      const nombreInicial = (inicial.arbitroPrincipalNombre ?? matchPorId?.nombre ?? "").trim();

      const matchPorNombre =
        !matchPorId && nombreInicial
          ? arbitrosDisponibles.find(
              (a) => normalizarTexto(a.nombre) === normalizarTexto(nombreInicial)
            ) ?? null
          : null;

      setArbitroPrincipalId(matchPorId?.id ?? matchPorNombre?.id ?? inicial.arbitroPrincipalId ?? null);
      setArbitroPrincipalNombre(nombreInicial);
      setSegundoArbitroNombre((inicial.segundoArbitroNombre ?? "").trim());
      setPlanilleroNombre((inicial.planilleroNombre ?? "").trim());
      setErrorPrincipal(null);
      setCampoActivo(!nombreInicial && arbitrosDisponibles.length > 0 ? "principal" : null);
    }
  }

  // Permitir cerrar con Escape únicamente si NO es obligatorio
  useEffect(() => {
    if (!abierto || obligatorio || guardando || !onCerrar) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCerrar();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [abierto, obligatorio, guardando, onCerrar]);

  const segundoCoincidencia = useMemo(
    () =>
      arbitrosDisponibles.find(
        (a) => normalizarTexto(a.nombre) === normalizarTexto(segundoArbitroNombre)
      ) ?? null,
    [arbitrosDisponibles, segundoArbitroNombre]
  );

  const planilleroCoincidencia = useMemo(
    () =>
      arbitrosDisponibles.find(
        (a) => normalizarTexto(a.nombre) === normalizarTexto(planilleroNombre)
      ) ?? null,
    [arbitrosDisponibles, planilleroNombre]
  );

  const handleCambioPrincipal = (texto: string) => {
    setArbitroPrincipalNombre(texto);
    setErrorPrincipal(null);
    const coincidencia = arbitrosDisponibles.find(
      (a) => normalizarTexto(a.nombre) === normalizarTexto(texto)
    );
    setArbitroPrincipalId(coincidencia ? coincidencia.id : null);
    if (arbitrosDisponibles.length > 0) {
      setCampoActivo("principal");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nombrePrincipalLimpio = arbitroPrincipalNombre.trim();
    if (!nombrePrincipalLimpio) {
      setErrorPrincipal("Seleccioná o escribí el nombre del 1er Árbitro (Principal) para continuar.");
      setCampoActivo("principal");
      return;
    }

    onConfirmar({
      arbitroPrincipalId,
      arbitroPrincipalNombre: nombrePrincipalLimpio,
      segundoArbitroNombre: segundoArbitroNombre.trim(),
      planilleroNombre: planilleroNombre.trim(),
    });
  };

  const puedeCerrar = !obligatorio && !guardando && Boolean(onCerrar);
  const principalListo = arbitroPrincipalNombre.trim().length > 0;

  return (
    <AnimatePresence>
      {abierto && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-arbitros-titulo"
          className="fixed inset-0 z-[130] bg-[#1A2A44]/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
          onClick={() => {
            if (puedeCerrar && onCerrar) onCerrar();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[92dvh] flex flex-col rounded-3xl bg-white shadow-2xl border border-slate-200/90 overflow-hidden"
          >
            {/* Cabecera cinematográfica FVF */}
            <div className="relative bg-gradient-to-br from-[#1A2A44] via-[#22385C] to-[#132036] px-5 sm:px-6 py-5 text-white shrink-0 overflow-hidden">
              <div className="pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full bg-[#F97316]/20 blur-2xl" />
              <div className="relative flex items-start justify-between gap-3">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-white/10 ring-1 ring-white/20 flex items-center justify-center shrink-0 shadow-lg">
                    <ShieldCheck className="w-6 h-6 text-[#F97316]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#F97316]">
                        Planilla Digital FVF
                      </span>
                      {obligatorio && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/20 border border-orange-400/40 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-orange-200">
                          <Lock className="w-3 h-3" /> Paso inicial requerido
                        </span>
                      )}
                    </div>
                    <h2
                      id="modal-arbitros-titulo"
                      className="font-serif text-lg sm:text-xl font-black leading-tight mt-1"
                    >
                      Cuerpo Arbitral del Partido
                    </h2>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Confirmá la terna oficial antes de operar la planilla. Podés elegir del padrón
                      FVF o escribir manualmente.
                    </p>
                  </div>
                </div>

                {puedeCerrar && onCerrar && (
                  <TooltipFvf texto="Cerrar sin guardar cambios" posicion="left">
                    <button
                      type="button"
                      onClick={onCerrar}
                      aria-label="Cerrar modal de árbitros"
                      className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </TooltipFvf>
                )}
              </div>
            </div>

            {/* Formulario con scroll interno */}
            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-3.5">
                {/* 1er Árbitro (Principal) */}
                <SelectorArbitroCampo
                  idCampo="principal"
                  etiqueta="1er Árbitro (Principal)"
                  subtitulo="Autoridad máxima en cancha · figura en el acta oficial FVF"
                  obligatorioCampo
                  placeholder="Buscar árbitro FVF o escribir nombre y apellido..."
                  valorNombre={arbitroPrincipalNombre}
                  vinculadoId={arbitroPrincipalId}
                  icono={UserCheck}
                  abiertoLista={campoActivo === "principal"}
                  arbitrosDisponibles={arbitrosDisponibles}
                  errorTexto={errorPrincipal}
                  deshabilitado={guardando}
                  onCambiarTexto={handleCambioPrincipal}
                  onSeleccionarArbitro={(arb) => {
                    setArbitroPrincipalId(arb.id);
                    setArbitroPrincipalNombre(arb.nombre);
                    setErrorPrincipal(null);
                    setCampoActivo(null);
                  }}
                  onLimpiar={() => {
                    setArbitroPrincipalId(null);
                    setArbitroPrincipalNombre("");
                    setErrorPrincipal(null);
                  }}
                  onAlternarLista={() =>
                    setCampoActivo((actual) => (actual === "principal" ? null : "principal"))
                  }
                  onEnfocar={() => {
                    if (arbitrosDisponibles.length > 0) setCampoActivo("principal");
                  }}
                />

                {/* 2do Árbitro */}
                <SelectorArbitroCampo
                  idCampo="segundo"
                  etiqueta="2do Árbitro"
                  subtitulo="Asistente de red, rotaciones y sustituciones"
                  placeholder="Seleccionar de la lista o escribir nombre (opcional)..."
                  valorNombre={segundoArbitroNombre}
                  vinculadoId={segundoCoincidencia?.id ?? null}
                  icono={Users}
                  abiertoLista={campoActivo === "segundo"}
                  arbitrosDisponibles={arbitrosDisponibles}
                  deshabilitado={guardando}
                  onCambiarTexto={(texto) => {
                    setSegundoArbitroNombre(texto);
                    if (arbitrosDisponibles.length > 0) setCampoActivo("segundo");
                  }}
                  onSeleccionarArbitro={(arb) => {
                    setSegundoArbitroNombre(arb.nombre);
                    setCampoActivo(null);
                  }}
                  onLimpiar={() => setSegundoArbitroNombre("")}
                  onAlternarLista={() =>
                    setCampoActivo((actual) => (actual === "segundo" ? null : "segundo"))
                  }
                  onEnfocar={() => {
                    if (arbitrosDisponibles.length > 0) setCampoActivo("segundo");
                  }}
                />

                {/* Planillero / Apuntador */}
                <SelectorArbitroCampo
                  idCampo="planillero"
                  etiqueta="Planillero / Apuntador"
                  subtitulo="Responsable de la planilla digital en mesa de control"
                  placeholder="Seleccionar de la lista o escribir nombre (opcional)..."
                  valorNombre={planilleroNombre}
                  vinculadoId={planilleroCoincidencia?.id ?? null}
                  icono={ClipboardList}
                  abiertoLista={campoActivo === "planillero"}
                  arbitrosDisponibles={arbitrosDisponibles}
                  deshabilitado={guardando}
                  onCambiarTexto={(texto) => {
                    setPlanilleroNombre(texto);
                    if (arbitrosDisponibles.length > 0) setCampoActivo("planillero");
                  }}
                  onSeleccionarArbitro={(arb) => {
                    setPlanilleroNombre(arb.nombre);
                    setCampoActivo(null);
                  }}
                  onLimpiar={() => setPlanilleroNombre("")}
                  onAlternarLista={() =>
                    setCampoActivo((actual) => (actual === "planillero" ? null : "planillero"))
                  }
                  onEnfocar={() => {
                    if (arbitrosDisponibles.length > 0) setCampoActivo("planillero");
                  }}
                />

                {/* Resumen compacto de designación */}
                <div className="rounded-2xl bg-[#1A2A44]/[0.04] border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-600">
                    1°:{" "}
                    <strong className="text-[#1A2A44]">
                      {arbitroPrincipalNombre.trim() || "Sin asignar"}
                    </strong>
                  </span>
                  <span className="font-bold text-slate-600">
                    2°:{" "}
                    <strong className="text-[#1A2A44]">
                      {segundoArbitroNombre.trim() || "—"}
                    </strong>
                  </span>
                  <span className="font-bold text-slate-600">
                    Mesa:{" "}
                    <strong className="text-[#1A2A44]">
                      {planilleroNombre.trim() || "—"}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Pie de acciones táctiles */}
              <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
                {puedeCerrar && onCerrar && (
                  <TooltipFvf texto="Mantener cuerpo arbitral actual" className="w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={onCerrar}
                      disabled={guardando}
                      className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-black uppercase tracking-wider transition cursor-pointer disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                  </TooltipFvf>
                )}

                <TooltipFvf
                  texto={
                    principalListo
                      ? "Confirmar terna y habilitar planilla"
                      : "Completá el 1er Árbitro para continuar"
                  }
                  detalle="Guarda la designación oficial y queda editable desde la barra superior"
                  className="w-full sm:w-auto"
                >
                  <motion.button
                    type="submit"
                    whileHover={principalListo && !guardando ? { scale: 1.01 } : undefined}
                    whileTap={principalListo && !guardando ? { scale: 0.98 } : undefined}
                    disabled={guardando || !principalListo}
                    className={`group w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg transition ${
                      principalListo && !guardando
                        ? "bg-gradient-to-r from-[#1A2A44] to-[#243B61] hover:from-[#F97316] hover:to-[#EA580C] text-white cursor-pointer"
                        : "bg-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                    }`}
                  >
                    {guardando ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Guardando terna…
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4 text-[#F97316] group-hover:text-white transition-colors" />
                        Confirmar Cuerpo Arbitral
                      </>
                    )}
                  </motion.button>
                </TooltipFvf>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
