"use client";

import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";

type PosicionTooltip = "top" | "bottom" | "left" | "right";

interface TooltipFvfProps {
  /** Texto breve y claro explicando qué hace este botón al clickearlo. */
  texto: string;
  /** Subtítulo opcional con detalle o atajo extra. */
  detalle?: string;
  posicion?: PosicionTooltip;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

const POSICION_CLASES: Record<PosicionTooltip, string> = {
  top: "bottom-full left-1/2 -translate-x-1/2 mb-2",
  bottom: "top-full left-1/2 -translate-x-1/2 mt-2",
  left: "right-full top-1/2 -translate-y-1/2 mr-2",
  right: "left-full top-1/2 -translate-y-1/2 ml-2",
};

const FLECHA_CLASES: Record<PosicionTooltip, string> = {
  top: "top-full left-1/2 -translate-x-1/2 border-t-[#1A2A44] border-x-transparent border-b-transparent border-4",
  bottom: "bottom-full left-1/2 -translate-x-1/2 border-b-[#1A2A44] border-x-transparent border-t-transparent border-4",
  left: "left-full top-1/2 -translate-y-1/2 border-l-[#1A2A44] border-y-transparent border-r-transparent border-4",
  right: "right-full top-1/2 -translate-y-1/2 border-r-[#1A2A44] border-y-transparent border-l-transparent border-4",
};

/**
 * TOOLTIP ULTRA PREMIUM FVF
 * Cartelito flotante animado con motion/react que explica con claridad
 * qué acción ejecutará el botón al hacer clic.
 */
export function TooltipFvf({
  texto,
  detalle,
  posicion = "top",
  disabled = false,
  className = "",
  children,
}: TooltipFvfProps) {
  const [abierto, setAbierto] = useState(false);

  const soportaHover = () => {
    if (typeof window === "undefined") return true;
    return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  };

  if (disabled || !texto) {
    return <>{children}</>;
  }

  return (
    <span
      className={`relative inline-flex ${className}`}
      onMouseEnter={() => {
        if (soportaHover()) setAbierto(true);
      }}
      onMouseLeave={() => setAbierto(false)}
      onFocus={() => {
        if (soportaHover()) setAbierto(true);
      }}
      onBlur={() => setAbierto(false)}
    >
      {children}
      <AnimatePresence>
        {abierto && (
          <motion.span
            role="tooltip"
            initial={{ opacity: 0, scale: 0.94, y: posicion === "top" ? 4 : posicion === "bottom" ? -4 : 0 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
            className={`pointer-events-none hidden sm:block absolute z-[90] w-max max-w-[min(230px,calc(100vw-2rem))] rounded-xl bg-[#1A2A44] px-3 py-2 text-left text-[11px] font-semibold leading-snug text-white shadow-xl ring-1 ring-white/15 ${POSICION_CLASES[posicion]}`}
          >
            <span className="block font-bold text-white">{texto}</span>
            {detalle && (
              <span className="mt-0.5 block text-[10px] font-medium text-orange-200/95">
                {detalle}
              </span>
            )}
            <span className={`absolute h-0 w-0 ${FLECHA_CLASES[posicion]}`} />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
