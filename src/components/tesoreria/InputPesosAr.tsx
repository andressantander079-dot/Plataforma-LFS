"use client";

import { useState } from "react";
import {
  formatearInputPesosAr,
  montoEnLecturaRapida,
  redondear,
} from "@/lib/core/tesoreria/money";

interface InputPesosArProps {
  name: string;
  defaultValue?: number | null;
  value?: number;
  onChange?: (numero: number) => void;
  min?: number;
  max?: number;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
  mostrarLectura?: boolean;
  className?: string;
}

function numeroADisplay(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n) || n === 0) return "";
  const limpio = redondear(n);
  const tieneCentavos = Math.abs(limpio - Math.trunc(limpio)) > 0.001;
  const raw = tieneCentavos
    ? limpio.toFixed(2).replace(".", ",")
    : String(Math.trunc(limpio));
  return formatearInputPesosAr(raw).display;
}

/**
 * INPUT DE MONEDA ARGENTINA ANTI-ERRORES (FVF)
 * - Formatea automáticamente los miles con punto mientras escribís:
 *   1500000 -> "$ 1.500.000", 150000 -> "$ 150.000", 15000 -> "$ 15.000", 1500 -> "$ 1.500".
 * - Permite centavos opcionales con coma (",50").
 * - Envía en FormData el valor numérico limpio a través de un <input type="hidden">.
 * - Muestra debajo la lectura rápida ("150 mil pesos") para evitar errores de un cero de más.
 * - Text-base (16px) y min-h-[44px] para no disparar zoom en iOS Safari y ser cómodo en celular.
 */
export function InputPesosAr({
  name,
  defaultValue,
  value,
  onChange,
  min,
  max,
  required = false,
  disabled = false,
  placeholder = "Ej: 150.000",
  id,
  mostrarLectura = true,
  className = "",
}: InputPesosArProps) {
  const [prevValue, setPrevValue] = useState(value);
  const inicial = value !== undefined ? value : (defaultValue ?? 0);
  const [display, setDisplay] = useState<string>(() => numeroADisplay(inicial));
  const [numero, setNumero] = useState<number>(() => (Number.isFinite(inicial) ? inicial : 0));

  if (value !== prevValue) {
    setPrevValue(value);
    if (value !== undefined) {
      setDisplay(numeroADisplay(value));
      setNumero(value);
    }
  }

  const handleCambio = (raw: string) => {
    // Si el usuario pegó un monto con puntos de miles (ej. "1.500.000" o "$ 150.000"),
    // quitamos los puntos antes de reformatear para no perder ningún dígito.
    const sinPuntosMiles = raw.replace(/\./g, "");
    const { display: nuevoDisplay, numero: nuevoNumero } = formatearInputPesosAr(sinPuntosMiles);
    setDisplay(nuevoDisplay);
    setNumero(nuevoNumero);
    onChange?.(nuevoNumero);
  };

  const lectura = mostrarLectura ? montoEnLecturaRapida(numero) : "";
  const excedeMax = max !== undefined && numero > max;
  const debajoMin = min !== undefined && numero > 0 && numero < min;

  return (
    <div className="flex flex-col gap-1">
      <div className="relative flex items-center">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 font-mono font-black text-base text-[#1A2A44]/70 select-none"
        >
          $
        </span>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={display}
          onChange={(e) => handleCambio(e.target.value)}
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          className={`w-full min-h-[44px] rounded-xl border pl-8 pr-3.5 py-2.5 text-base sm:text-sm font-mono font-bold text-[#1A2A44] bg-white focus:outline-none focus:ring-2 transition disabled:bg-slate-100 disabled:text-slate-400 ${
            excedeMax || debajoMin
              ? "border-red-400 focus:ring-red-400/50"
              : "border-slate-300 focus:ring-[#F97316]/60 focus:border-[#F97316]"
          } ${className}`}
        />
        {/* Valor numérico exacto para Server Actions (FormData) */}
        <input type="hidden" name={name} value={display === "" ? "" : String(numero)} />
      </div>

      {lectura && !excedeMax && !debajoMin && (
        <span className="text-[11px] font-semibold text-emerald-700 pl-1">
          = {lectura}
        </span>
      )}
      {excedeMax && (
        <span className="text-[11px] font-bold text-red-600 pl-1">
          Supera el máximo permitido (${numeroADisplay(max)}).
        </span>
      )}
      {debajoMin && (
        <span className="text-[11px] font-bold text-red-600 pl-1">
          El monto mínimo es ${numeroADisplay(min)}.
        </span>
      )}
    </div>
  );
}
