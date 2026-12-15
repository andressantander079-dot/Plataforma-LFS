"use client";

import { useState, useTransition } from "react";
import { PlusCircle, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { registrarGasto } from "@/lib/actions/tesoreria.actions";
import { CATEGORIA_GASTO_UI, CATEGORIAS_GASTO } from "@/lib/core/tesoreria/money";
import { InputPesosAr } from "./InputPesosAr";

/**
 * Formulario para que la tesorería registre un gasto de la FVF (en pesos argentinos).
 * Si la categoría es "devoluciones", obliga a elegir el club que recibió la devolución.
 */
export function FormularioGasto({
  clubes,
  abiertoInicial = false,
  onExito,
}: {
  clubes: { id: string; nombre: string }[];
  abiertoInicial?: boolean;
  onExito?: () => void;
}) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  const [esDevolucion, setEsDevolucion] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pendiente, startTransition] = useTransition();

  const CLASE_INPUT =
    "min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]/60";
  const CLASE_LABEL = "flex flex-col gap-1.5 text-xs font-bold text-[#1A2A44]";

  const hoy = new Date().toISOString().slice(0, 10);

  if (!abierto) {
    return (
      <div className="flex flex-col items-start gap-1.5">
        <button
          type="button"
          onClick={() => {
            setAbierto(true);
            setOk(false);
          }}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-black hover:bg-rose-700 transition shadow-sm flex items-center gap-1.5 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" /> Registrar gasto
        </button>
        {ok && (
          <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Gasto registrado en caja.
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
          const res = await registrarGasto(formData);
          if (res.error) setError(res.error);
          else {
            setOk(true);
            setAbierto(false);
            setEsDevolucion(false);
            onExito?.();
          }
        });
      }}
      className="bg-rose-50/40 border border-rose-200 rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5"
    >
      <div className="sm:col-span-2 flex items-center justify-between border-b border-rose-200/70 pb-2">
        <p className="font-serif text-base font-black text-[#1A2A44]">
          Registrar egreso / gasto de la Federación
        </p>
        <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600">
          Resta del saldo de caja
        </span>
      </div>

      <label className={CLASE_LABEL}>
        Categoría
        <select
          name="categoria"
          required
          className={CLASE_INPUT}
          onChange={(e) => setEsDevolucion(e.target.value === "devoluciones")}
        >
          {CATEGORIAS_GASTO.map((c) => (
            <option key={c} value={c}>
              {CATEGORIA_GASTO_UI[c]}
            </option>
          ))}
        </select>
      </label>

      <label className={CLASE_LABEL}>
        Fecha del gasto
        <input name="fecha" type="date" defaultValue={hoy} required className={CLASE_INPUT} />
      </label>

      <label className={`${CLASE_LABEL} sm:col-span-2`}>
        Concepto
        <input
          name="concepto"
          required
          placeholder="Ej: Alquiler gimnasio Polivalente — Fecha 4 Apertura"
          className={CLASE_INPUT}
        />
      </label>

      <label className={CLASE_LABEL}>
        Monto en pesos argentinos ($)
        <InputPesosAr name="monto" min={1} required placeholder="Ej: 150.000" />
      </label>

      {esDevolucion && (
        <label className={CLASE_LABEL}>
          Club que recibió la devolución
          <select name="club_id" required className={CLASE_INPUT}>
            <option value="">Elegí el club…</option>
            {clubes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className={`${CLASE_LABEL} sm:col-span-2`}>
        Comprobante / Factura (foto o PDF, opcional — máx. 5 MB)
        <input
          name="comprobante"
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          className="text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-[#1A2A44] file:px-3 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-[#1A2A44]/90"
        />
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
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-black hover:bg-rose-700 transition disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {pendiente && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Guardar gasto en caja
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
