"use client";

import { useRef, useState, useTransition } from "react";
import { FileUp, Loader2, AlertCircle, CheckCircle } from "lucide-react";
import { subirComprobantePago } from "@/lib/actions/tesoreria.actions";
import { formatoPesos } from "@/lib/core/tesoreria/money";
import { InputPesosAr } from "./InputPesosAr";

/**
 * El club informa un pago: elige método, monto en pesos argentinos (parcial permitido)
 * y sube la foto/PDF del comprobante. Queda PENDIENTE hasta aprobación y recibo oficial.
 */
export function FormularioPagoClub({
  chargeId,
  saldo,
}: {
  chargeId: string;
  saldo: number;
}) {
  const [abierto, setAbierto] = useState(false);
  const [montoActual, setMontoActual] = useState<number>(saldo);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pendiente, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  const CLASE_INPUT =
    "min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]/60";

  if (ok) {
    return (
      <p className="text-xs font-bold text-emerald-700 flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl">
        <CheckCircle className="w-4 h-4 shrink-0" /> Comprobante enviado — esperando aprobación de Tesorería FVF
      </p>
    );
  }

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => {
          setMontoActual(saldo);
          setAbierto(true);
        }}
        className="min-h-[44px] text-xs font-black px-4 py-2 rounded-xl bg-[#F97316] text-white hover:bg-orange-500 transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
      >
        <FileUp className="w-4 h-4" /> Informar pago
      </button>
    );
  }

  return (
    <form
      ref={formRef}
      action={(formData) => {
        setError(null);
        startTransition(async () => {
          const res = await subirComprobantePago(formData);
          if (res.error) setError(res.error);
          else setOk(true);
        });
      }}
      className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3"
    >
      <input type="hidden" name="charge_id" value={chargeId} />

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#1A2A44]">Monto a informar</span>
          <button
            type="button"
            onClick={() => setMontoActual(saldo)}
            className="text-[10px] font-black text-[#F97316] hover:underline cursor-pointer"
          >
            Total: {formatoPesos(saldo)}
          </button>
        </div>
        <InputPesosAr
          name="monto"
          value={montoActual}
          onChange={setMontoActual}
          min={1}
          max={saldo}
          required
          placeholder="Ej: 150.000"
        />
      </div>

      <label className="flex flex-col gap-1 text-xs font-bold text-[#1A2A44]">
        Método de pago
        <select name="metodo" required className={CLASE_INPUT}>
          <option value="transferencia">Transferencia bancaria</option>
          <option value="deposito">Depósito bancario</option>
          <option value="efectivo">Efectivo</option>
        </select>
      </label>

      <label className="flex flex-col gap-1 text-xs font-bold text-[#1A2A44] sm:col-span-2">
        Foto o PDF del comprobante (máx. 5 MB)
        <input
          name="comprobante"
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          required
          className="text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#1A2A44] file:px-3 file:py-2 file:text-xs file:font-bold file:text-white"
        />
      </label>

      {error && (
        <p className="sm:col-span-2 text-xs font-semibold text-red-600 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </p>
      )}

      <div className="sm:col-span-2 flex flex-col sm:flex-row gap-2">
        <button
          type="submit"
          disabled={pendiente}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F97316] text-white text-xs font-black hover:bg-orange-500 transition disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {pendiente && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Enviar comprobante
        </button>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-600 cursor-pointer"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
