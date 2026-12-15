"use client";

import { useState, useTransition } from "react";
import { PlusCircle, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { crearCargo } from "@/lib/actions/tesoreria.actions";
import { TIPO_CARGO_UI, TIPOS_CARGO_MANUALES } from "@/lib/core/tesoreria/money";
import { InputPesosAr } from "./InputPesosAr";

/** Formulario para que la tesorería cargue un cargo manual a un club (en pesos argentinos). */
export function FormularioCargo({
  clubes,
  torneos,
  defaultClubId,
  abiertoInicial = false,
  onExito,
}: {
  clubes: { id: string; nombre: string }[];
  torneos: { id: string; nombre: string }[];
  defaultClubId?: string;
  abiertoInicial?: boolean;
  onExito?: () => void;
}) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pendiente, startTransition] = useTransition();

  const CLASE_INPUT =
    "min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]/60";
  const CLASE_LABEL = "flex flex-col gap-1.5 text-xs font-bold text-[#1A2A44]";

  if (!abierto) {
    return (
      <div className="flex flex-col items-start gap-1.5">
        <button
          type="button"
          onClick={() => {
            setAbierto(true);
            setOk(false);
          }}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1A2A44] text-white text-xs font-black hover:bg-[#233758] transition shadow-sm flex items-center gap-1.5 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4 text-[#F97316]" /> Nuevo cargo a club
        </button>
        {ok && (
          <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Cargo generado en la cuenta del club.
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      action={(formData) => {
        setError(null);
        setOk(false);
        startTransition(async () => {
          const res = await crearCargo(formData);
          if (res.error) setError(res.error);
          else {
            setOk(true);
            setAbierto(false);
            onExito?.();
          }
        });
      }}
      className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5"
    >
      <div className="sm:col-span-2 flex items-center justify-between border-b border-slate-200 pb-2">
        <p className="font-serif text-base font-black text-[#1A2A44]">
          Cargar deuda / cuota a un club
        </p>
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Pesos Argentinos (ARS)
        </span>
      </div>

      <label className={CLASE_LABEL}>
        Club
        <select name="club_id" defaultValue={defaultClubId ?? ""} required className={CLASE_INPUT}>
          <option value="">Elegí un club…</option>
          {clubes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </label>

      <label className={CLASE_LABEL}>
        Tipo de cargo
        <select name="tipo" required className={CLASE_INPUT}>
          {TIPOS_CARGO_MANUALES.map((t) => (
            <option key={t} value={t}>
              {TIPO_CARGO_UI[t]}
            </option>
          ))}
        </select>
      </label>

      <label className={`${CLASE_LABEL} sm:col-span-2`}>
        Concepto / Descripción
        <input
          name="descripcion"
          required
          placeholder="Ej: Inscripción Torneo Apertura 2026 — Primera Femenino"
          className={CLASE_INPUT}
        />
      </label>

      <label className={CLASE_LABEL}>
        Monto en pesos argentinos ($)
        <InputPesosAr name="monto" min={1} required placeholder="Ej: 150.000" />
      </label>

      <label className={CLASE_LABEL}>
        Vencimiento (opcional)
        <input name="fecha_vencimiento" type="date" className={CLASE_INPUT} />
      </label>

      <label className={`${CLASE_LABEL} sm:col-span-2`}>
        Torneo relacionado (opcional)
        <select name="competition_id" className={CLASE_INPUT}>
          <option value="">Ninguno</option>
          {torneos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
      </label>

      {error && (
        <p className="sm:col-span-2 text-xs font-semibold text-red-600 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </p>
      )}

      <div className="sm:col-span-2 flex flex-col sm:flex-row gap-2 pt-1">
        <button
          type="submit"
          disabled={pendiente}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#F97316] text-white text-xs font-black hover:bg-orange-500 transition disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {pendiente && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Confirmar y cargar cargo
        </button>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-600 hover:border-slate-400 transition cursor-pointer"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
