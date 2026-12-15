"use client";

import { useState, useTransition } from "react";
import { Save, Loader2, AlertCircle, CheckCircle, Landmark } from "lucide-react";
import { guardarConfiguracionTesoreria } from "@/lib/actions/tesoreria.actions";
import { InputPesosAr } from "./InputPesosAr";

export interface SettingsUI {
  fine_red: number;
  fine_wo: number;
  fine_yellow_accum: number;
  late_fee_percent: number;
  transfer_fee: number;
  league_legal_name: string | null;
  league_cuit: string | null;
  league_address: string | null;
  bank_alias?: string | null;
  bank_cbu?: string | null;
  bank_name?: string | null;
  bank_holder?: string | null;
}

const CLASE_INPUT =
  "min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]/60 disabled:bg-slate-100 disabled:text-slate-400";
const CLASE_LABEL = "flex flex-col gap-1.5 text-xs font-bold text-[#1A2A44]";

/** Configuración de tesorería FVF: aranceles en pesos argentinos, mora, datos fiscales y bancarios. */
export function FormularioConfiguracion({
  settings,
  soloLectura,
}: {
  settings: SettingsUI;
  soloLectura: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pendiente, startTransition] = useTransition();

  return (
    <form
      action={(formData) => {
        setError(null);
        setOk(false);
        startTransition(async () => {
          const res = await guardarConfiguracionTesoreria(formData);
          if (res.error) setError(res.error);
          else setOk(true);
        });
      }}
      className="flex flex-col gap-5"
    >
      {/* Datos bancarios oficiales visibles para los clubes */}
      <fieldset className="border-2 border-[#1A2A44]/15 bg-slate-50/70 rounded-2xl p-4 sm:p-5">
        <legend className="text-xs font-black text-[#1A2A44] px-2 flex items-center gap-1.5">
          <Landmark className="w-4 h-4 text-[#F97316]" />
          Cuenta bancaria oficial FVF (visible para todos los clubes al pagar)
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-1">
          <label className={CLASE_LABEL}>
            Alias de transferencia
            <input
              name="bank_alias"
              defaultValue={settings.bank_alias ?? ""}
              disabled={soloLectura}
              placeholder="Ej: FVF.VOLEY.TDF"
              className={`${CLASE_INPUT} font-mono uppercase`}
            />
          </label>
          <label className={CLASE_LABEL}>
            CBU / CVU (22 dígitos)
            <input
              name="bank_cbu"
              defaultValue={settings.bank_cbu ?? ""}
              disabled={soloLectura}
              placeholder="Ej: 2680000601000012345678"
              className={`${CLASE_INPUT} font-mono`}
            />
          </label>
          <label className={CLASE_LABEL}>
            Banco / Billetera
            <input
              name="bank_name"
              defaultValue={settings.bank_name ?? ""}
              disabled={soloLectura}
              placeholder="Ej: Banco de Tierra del Fuego"
              className={CLASE_INPUT}
            />
          </label>
          <label className={CLASE_LABEL}>
            Titular de la cuenta
            <input
              name="bank_holder"
              defaultValue={settings.bank_holder ?? ""}
              disabled={soloLectura}
              placeholder="Federación de Voleibol Fueguina"
              className={CLASE_INPUT}
            />
          </label>
        </div>
      </fieldset>

      <fieldset className="border border-slate-200 rounded-2xl p-4 sm:p-5">
        <legend className="text-xs font-black text-[#1A2A44] px-2">
          Multas automáticas FVF ($) — 0 = no multa
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mt-1">
          <label className={CLASE_LABEL}>
            Descalificación / Expulsión
            <InputPesosAr
              name="fine_red"
              defaultValue={settings.fine_red}
              disabled={soloLectura}
              placeholder="Ej: 15.000"
            />
          </label>
          <label className={CLASE_LABEL}>
            W.O. (no presentación)
            <InputPesosAr
              name="fine_wo"
              defaultValue={settings.fine_wo}
              disabled={soloLectura}
              placeholder="Ej: 150.000"
            />
          </label>
          <label className={CLASE_LABEL}>
            Reiteración de sanciones
            <InputPesosAr
              name="fine_yellow_accum"
              defaultValue={settings.fine_yellow_accum}
              disabled={soloLectura}
              placeholder="Ej: 15.000"
            />
          </label>
        </div>
      </fieldset>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <fieldset className="border border-slate-200 rounded-2xl p-4 sm:p-5">
          <legend className="text-xs font-black text-[#1A2A44] px-2">
            Derecho de pase ($) — 0 = no cobra
          </legend>
          <label className={CLASE_LABEL}>
            Monto por pase efectivo
            <InputPesosAr
              name="transfer_fee"
              defaultValue={settings.transfer_fee}
              disabled={soloLectura}
              placeholder="Ej: 30.000"
            />
          </label>
          <p className="text-[11px] text-slate-400 mt-2">
            Cuando un pase queda efectivo, se genera automáticamente el cargo al club destino.
          </p>
        </fieldset>

        <fieldset className="border border-slate-200 rounded-2xl p-4 sm:p-5">
          <legend className="text-xs font-black text-[#1A2A44] px-2">Mora por vencimiento</legend>
          <label className={CLASE_LABEL}>
            Recargo por vencimiento (%)
            <input
              name="late_fee_percent"
              type="number"
              min={0}
              max={100}
              step="0.5"
              defaultValue={settings.late_fee_percent}
              disabled={soloLectura}
              className={CLASE_INPUT}
            />
          </label>
          <p className="text-[11px] text-slate-400 mt-2">
            Se calcula automáticamente si pasó la fecha de vencimiento del cargo.
          </p>
        </fieldset>
      </div>

      <fieldset className="border border-slate-200 rounded-2xl p-4 sm:p-5">
        <legend className="text-xs font-black text-[#1A2A44] px-2">
          Datos institucionales en Recibos Oficiales
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-1">
          <label className={`${CLASE_LABEL} sm:col-span-2`}>
            Razón social / Nombre legal
            <input
              name="league_legal_name"
              defaultValue={settings.league_legal_name ?? "Federación de Voleibol Fueguina"}
              disabled={soloLectura}
              className={CLASE_INPUT}
            />
          </label>
          <label className={CLASE_LABEL}>
            CUIT
            <input
              name="league_cuit"
              defaultValue={settings.league_cuit ?? ""}
              disabled={soloLectura}
              placeholder="30-00000000-0"
              className={CLASE_INPUT}
            />
          </label>
          <label className={CLASE_LABEL}>
            Domicilio legal
            <input
              name="league_address"
              defaultValue={settings.league_address ?? ""}
              disabled={soloLectura}
              placeholder="Ushuaia, Tierra del Fuego"
              className={CLASE_INPUT}
            />
          </label>
        </div>
      </fieldset>

      {error && (
        <p className="text-xs font-semibold text-red-600 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </p>
      )}
      {ok && (
        <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
          <CheckCircle className="w-4 h-4 shrink-0" /> Configuración guardada correctamente.
        </p>
      )}

      {!soloLectura && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={pendiente}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#F97316] text-white text-xs font-black hover:bg-orange-500 transition disabled:opacity-50 flex items-center gap-2 shadow-sm cursor-pointer"
          >
            {pendiente ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Guardar configuración
          </button>
        </div>
      )}
    </form>
  );
}
