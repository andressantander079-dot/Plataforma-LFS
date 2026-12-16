"use client";

import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeftRight,
  Check,
  Palette,
  Pipette,
  RotateCcw,
  Shirt,
  X,
} from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";

export interface ColorCamisetaPreset {
  nombre: string;
  hex: string;
}

export const PALETA_COLORES_CAMISETA: ColorCamisetaPreset[] = [
  { nombre: "Azul Marino", hex: "#1A2A44" },
  { nombre: "Rojo", hex: "#DC2626" },
  { nombre: "Naranja", hex: "#F97316" },
  { nombre: "Azul", hex: "#2563EB" },
  { nombre: "Celeste", hex: "#0EA5E9" },
  { nombre: "Verde", hex: "#16A34A" },
  { nombre: "Esmeralda", hex: "#059669" },
  { nombre: "Amarillo", hex: "#EAB308" },
  { nombre: "Violeta", hex: "#7C3AED" },
  { nombre: "Fucsia", hex: "#DB2777" },
  { nombre: "Bordo", hex: "#881337" },
  { nombre: "Turquesa", hex: "#0D9488" },
  { nombre: "Gris", hex: "#475569" },
  { nombre: "Negro", hex: "#111827" },
  { nombre: "Blanco", hex: "#F8FAFC" },
  { nombre: "Dorado", hex: "#CA8A04" },
];

export interface ModalColoresCamisetaProps {
  abierto: boolean;
  equipoNombre: string;
  primarioActual: string;
  secundarioActual: string;
  onConfirmar: (primario: string, secundario: string) => void;
  onCerrar: () => void;
}

function normalizarHex(hex: string, fallback: string): string {
  const limpio = (hex || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(limpio)) return limpio.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(limpio)) {
    const r = limpio[1];
    const g = limpio[2];
    const b = limpio[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function contrasteYiq(hex: string): "#0F172A" | "#FFFFFF" {
  const limpio = normalizarHex(hex, "#1A2A44").replace("#", "");
  const r = parseInt(limpio.slice(0, 2), 16);
  const g = parseInt(limpio.slice(2, 4), 16);
  const b = parseInt(limpio.slice(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 140 ? "#0F172A" : "#FFFFFF";
}

function esColorMuyClaro(hex: string): boolean {
  const limpio = normalizarHex(hex, "#1A2A44").replace("#", "");
  const r = parseInt(limpio.slice(0, 2), 16);
  const g = parseInt(limpio.slice(2, 4), 16);
  const b = parseInt(limpio.slice(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 220;
}

interface SelectorPaletaBloqueProps {
  titulo: string;
  descripcion: string;
  colorSeleccionado: string;
  onCambiarColor: (hex: string) => void;
  inputId: string;
}

function SelectorPaletaBloque({
  titulo,
  descripcion,
  colorSeleccionado,
  onCambiarColor,
  inputId,
}: SelectorPaletaBloqueProps) {
  const hexActual = normalizarHex(colorSeleccionado, "#1A2A44");
  const esPreset = PALETA_COLORES_CAMISETA.some((c) => c.hex.toUpperCase() === hexActual);

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-xs sm:text-sm font-black text-[#1A2A44] leading-tight">{titulo}</h4>
          <p className="text-[11px] text-slate-500 mt-0.5">{descripcion}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-mono font-bold text-[#1A2A44] shrink-0 shadow-2xs">
          <span
            className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
            style={{ backgroundColor: hexActual }}
          />
          {hexActual}
        </span>
      </div>

      {/* Grilla de 16 colores deportivos preset */}
      <div className="grid grid-cols-8 gap-2">
        {PALETA_COLORES_CAMISETA.map((preset) => {
          const activo = preset.hex.toUpperCase() === hexActual;
          const colorCheck = contrasteYiq(preset.hex);
          return (
            <TooltipFvf key={preset.hex} texto={preset.nombre} detalle={preset.hex}>
              <motion.button
                type="button"
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => onCambiarColor(preset.hex)}
                aria-label={`${titulo}: ${preset.nombre}`}
                aria-pressed={activo}
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
                  activo
                    ? "ring-2 ring-offset-2 ring-[#F97316] shadow-md scale-105"
                    : "border border-slate-300/90 hover:border-[#1A2A44] shadow-2xs"
                }`}
                style={{ backgroundColor: preset.hex }}
              >
                {activo && <Check className="w-4 h-4 stroke-[3]" style={{ color: colorCheck }} />}
              </motion.button>
            </TooltipFvf>
          );
        })}
      </div>

      {/* Selector libre del espectro completo */}
      <div className="pt-1 flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className={`relative inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer select-none ${
            !esPreset
              ? "border-[#F97316] bg-orange-50/80 text-[#1A2A44] ring-1 ring-[#F97316]/30"
              : "border-dashed border-slate-300 bg-white hover:border-[#1A2A44] text-[#1A2A44]"
          }`}
        >
          <span
            className="w-5 h-5 rounded-full border border-slate-300 shadow-2xs flex items-center justify-center shrink-0"
            style={{
              background: !esPreset
                ? hexActual
                : "conic-gradient(#EF4444, #F97316, #EAB308, #22C55E, #0EA5E9, #7C3AED, #EC4899, #EF4444)",
            }}
          >
            {!esPreset && (
              <Pipette className="w-3 h-3" style={{ color: contrasteYiq(hexActual) }} />
            )}
          </span>
          <span>+ Color personalizado</span>
          <input
            id={inputId}
            type="color"
            value={hexActual}
            onChange={(e) => onCambiarColor(e.target.value.toUpperCase())}
            className="sr-only"
          />
        </label>

        {!esPreset && (
          <span className="text-[10px] font-black uppercase tracking-wider text-[#EA580C]">
            Personalizado
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * MODAL DE PERSONALIZACIÓN DE COLORES DE CAMISETA — PLANILLA EN VIVO FVF
 * Permite elegir color primario (cuerpo) y secundario (cuello/mangas/bordes)
 * con 16 presets deportivos, selector libre de color y vista previa SVG gigante.
 */
export function ModalColoresCamiseta({
  abierto,
  equipoNombre,
  primarioActual,
  secundarioActual,
  onConfirmar,
  onCerrar,
}: ModalColoresCamisetaProps) {
  const [primario, setPrimario] = useState(() => normalizarHex(primarioActual, "#1A2A44"));
  const [secundario, setSecundario] = useState(() => normalizarHex(secundarioActual, "#F97316"));
  const [prevSync, setPrevSync] = useState({ abierto, primarioActual, secundarioActual });
  const idPrimario = useId();
  const idSecundario = useId();
  const idGradiente = useId();

  if (
    prevSync.abierto !== abierto ||
    prevSync.primarioActual !== primarioActual ||
    prevSync.secundarioActual !== secundarioActual
  ) {
    setPrevSync({ abierto, primarioActual, secundarioActual });
    if (abierto) {
      setPrimario(normalizarHex(primarioActual, "#1A2A44"));
      setSecundario(normalizarHex(secundarioActual, "#F97316"));
    }
  }

  useEffect(() => {
    if (!abierto) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [abierto, onCerrar]);

  const colorDorsal = contrasteYiq(primario);
  const dorsalClaro = colorDorsal === "#FFFFFF";
  const bordeExteriorCamiseta = esColorMuyClaro(primario) ? "#CBD5E1" : secundario;

  const invertirColores = () => {
    setPrimario(secundario);
    setSecundario(primario);
  };

  const restaurarOriginales = () => {
    setPrimario(normalizarHex(primarioActual, "#1A2A44"));
    setSecundario(normalizarHex(secundarioActual, "#F97316"));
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
          aria-labelledby="modal-colores-titulo"
          className="fixed inset-0 z-[125] bg-[#1A2A44]/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
          onClick={onCerrar}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
          >
            {/* Cabecera FVF */}
            <div className="bg-gradient-to-r from-[#1A2A44] via-[#213659] to-[#1A2A44] px-5 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-white/10 ring-1 ring-white/20 flex items-center justify-center shrink-0">
                  <Palette className="w-5 h-5 text-[#F97316]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#F97316]">
                    Indumentaria en cancha
                  </p>
                  <h3
                    id="modal-colores-titulo"
                    className="font-serif text-base sm:text-lg font-black leading-tight truncate"
                  >
                    Camiseta · {equipoNombre}
                  </h3>
                </div>
              </div>

              <TooltipFvf texto="Cerrar sin aplicar cambios" posicion="left">
                <button
                  type="button"
                  onClick={onCerrar}
                  aria-label="Cerrar selector de colores"
                  className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </TooltipFvf>
            </div>

            {/* Contenido principal: Vista previa SVG gigante + Selectores */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                {/* Columna izquierda: Vista previa SVG gigante de camiseta deportiva */}
                <div className="md:col-span-5 flex flex-col items-center gap-3.5">
                  <div className="w-full rounded-3xl bg-gradient-to-b from-slate-100 via-slate-50 to-slate-200/70 border border-slate-200 p-5 flex flex-col items-center justify-center relative overflow-hidden">
                    {/* Piso sutil de estudio */}
                    <div className="pointer-events-none absolute inset-x-8 bottom-4 h-5 rounded-full bg-[#1A2A44]/10 blur-md" />

                    <motion.div
                      key={`${primario}-${secundario}`}
                      initial={{ scale: 0.96, opacity: 0.9 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.18, ease: "easeOut" }}
                      className="relative w-48 h-48 sm:w-56 sm:h-56 flex items-center justify-center"
                    >
                      <svg
                        viewBox="0 0 240 240"
                        className="w-full h-full drop-shadow-xl"
                        role="img"
                        aria-label={`Vista previa de camiseta de ${equipoNombre} con color primario ${primario} y secundario ${secundario}`}
                      >
                        <defs>
                          <linearGradient id={idGradiente} x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
                            <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0" />
                            <stop offset="100%" stopColor="#000000" stopOpacity="0.16" />
                          </linearGradient>
                        </defs>

                        {/* Silueta principal de la camiseta deportiva */}
                        <path
                          d="M84 30 L50 44 L16 86 L46 112 L64 95 L64 210 C64 216 69 220 75 220 L165 220 C171 220 176 216 176 210 L176 95 L194 112 L224 86 L190 44 L156 30 C145 48 95 48 84 30 Z"
                          fill={primario}
                          stroke={bordeExteriorCamiseta}
                          strokeWidth="4.5"
                          strokeLinejoin="round"
                        />

                        {/* Paneles laterales deportivos (color secundario) */}
                        <path
                          d="M66 108 L78 120 L78 217 L66 217 Z"
                          fill={secundario}
                          opacity="0.92"
                        />
                        <path
                          d="M174 108 L162 120 L162 217 L174 217 Z"
                          fill={secundario}
                          opacity="0.92"
                        />

                        {/* Puños de mangas (color secundario) */}
                        <path
                          d="M23 78 L53 105 L46 112 L16 86 Z"
                          fill={secundario}
                        />
                        <path
                          d="M217 78 L187 105 L194 112 L224 86 Z"
                          fill={secundario}
                        />

                        {/* Ribete en hombros */}
                        <path
                          d="M84 30 L50 44 L55 52 L88 38 Z"
                          fill={secundario}
                          opacity="0.95"
                        />
                        <path
                          d="M156 30 L190 44 L185 52 L152 38 Z"
                          fill={secundario}
                          opacity="0.95"
                        />

                        {/* Cuello en V deportivo (color secundario) */}
                        <path
                          d="M82 28 C94 50 146 50 158 28 L149 26 C138 42 102 42 91 26 Z"
                          fill={secundario}
                        />
                        <path
                          d="M91 26 C102 42 138 42 149 26 L120 62 Z"
                          fill={secundario}
                          opacity="0.22"
                        />
                        <path
                          d="M87 30 L120 62 L153 30"
                          fill="none"
                          stroke={secundario}
                          strokeWidth="5.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />

                        {/* Dobladillo inferior (color secundario) */}
                        <rect x="66" y="211" width="108" height="7" rx="2" fill={secundario} />

                        {/* Sombra/volumen sutil sobre la tela */}
                        <path
                          d="M84 30 L50 44 L16 86 L46 112 L64 95 L64 210 C64 216 69 220 75 220 L165 220 C171 220 176 216 176 210 L176 95 L194 112 L224 86 L190 44 L156 30 C145 48 95 48 84 30 Z"
                          fill={`url(#${idGradiente})`}
                          pointerEvents="none"
                        />

                        {/* Escudo mini en el pecho */}
                        <circle
                          cx="151"
                          cy="83"
                          r="7"
                          fill={secundario}
                          stroke={colorDorsal}
                          strokeOpacity="0.4"
                          strokeWidth="1.5"
                        />

                        {/* Dorsal #10 con contraste automático YIQ */}
                        <text
                          x="120"
                          y="150"
                          textAnchor="middle"
                          fontSize="58"
                          fontWeight="900"
                          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
                          letterSpacing="-2"
                          fill={colorDorsal}
                        >
                          #10
                        </text>

                        {/* Línea decorativa bajo el dorsal */}
                        <rect
                          x="96"
                          y="165"
                          width="48"
                          height="4"
                          rx="2"
                          fill={secundario}
                          opacity="0.9"
                        />
                      </svg>
                    </motion.div>

                    {/* Etiqueta de equipo + contraste automático */}
                    <div className="mt-2 text-center">
                      <p className="text-xs font-black uppercase tracking-wider text-[#1A2A44] truncate max-w-[210px]">
                        {equipoNombre}
                      </p>
                      <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 shadow-2xs">
                        <Shirt className="w-3 h-3 text-[#F97316]" />
                        Dorsal {dorsalClaro ? "blanco" : "oscuro"} automático (YIQ)
                      </span>
                    </div>
                  </div>

                  {/* Acciones rápidas de combinación */}
                  <div className="w-full grid grid-cols-2 gap-2">
                    <TooltipFvf
                      texto="Invertir primario y secundario"
                      detalle="Intercambia el color del cuerpo con el de cuello y bordes"
                      className="w-full"
                    >
                      <button
                        type="button"
                        onClick={invertirColores}
                        className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-[#1A2A44] text-[#1A2A44] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5 text-[#F97316]" />
                        Invertir
                      </button>
                    </TooltipFvf>

                    <TooltipFvf
                      texto="Restaurar colores actuales"
                      detalle="Vuelve a los colores previos de este equipo"
                      className="w-full"
                    >
                      <button
                        type="button"
                        onClick={restaurarOriginales}
                        className="w-full min-h-[44px] rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-600 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restaurar
                      </button>
                    </TooltipFvf>
                  </div>
                </div>

                {/* Columna derecha: Paletas de Primario y Secundario */}
                <div className="md:col-span-7 flex flex-col gap-3.5">
                  <SelectorPaletaBloque
                    titulo="Color Primario (Camiseta)"
                    descripcion="Color principal del cuerpo y encabezados del equipo"
                    colorSeleccionado={primario}
                    onCambiarColor={setPrimario}
                    inputId={idPrimario}
                  />

                  <SelectorPaletaBloque
                    titulo="Color Secundario (Cuello y bordes)"
                    descripcion="Ribetes de cuello, mangas, laterales y acento en cancha"
                    colorSeleccionado={secundario}
                    onCambiarColor={setSecundario}
                    inputId={idSecundario}
                  />
                </div>
              </div>
            </div>

            {/* Footer con Cancelar y Confirmar Colores */}
            <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
              <TooltipFvf texto="Descartar cambios de color" className="w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onCerrar}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-black uppercase tracking-wider transition cursor-pointer"
                >
                  Cancelar
                </button>
              </TooltipFvf>

              <TooltipFvf
                texto="Aplicar colores en cancha y planilla"
                detalle="Actualiza camisetas, bordes y contraste automático del dorsal"
                className="w-full sm:w-auto"
              >
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onConfirmar(primario, secundario)}
                  className="group w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-2xl bg-gradient-to-r from-[#1A2A44] to-[#243B61] hover:from-[#F97316] hover:to-[#EA580C] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg transition cursor-pointer"
                >
                  <Check className="w-4 h-4 text-[#F97316] group-hover:text-white transition-colors" />
                  Confirmar Colores
                </motion.button>
              </TooltipFvf>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
