"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  Banknote,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import { registrarCobroDirecto } from "@/lib/actions/tesoreria.actions";
import {
  formatoPesos,
  TIPO_CARGO_UI,
  TIPOS_CARGO_MANUALES,
} from "@/lib/core/tesoreria/money";
import { InputPesosAr } from "./InputPesosAr";

export interface CargoPendienteOpcion {
  id: string;
  clubId: string;
  descripcion: string;
  saldo: number;
}

/**
 * CANAL DUAL AUDITABLE — REGISTRO DE COBRO DIRECTO (CAJA PRESENCIAL / CONCILIACIÓN BANCARIA)
 * Permite cobrar un cargo pendiente o crear+cobrar en un solo paso, dejando trazabilidad de
 * origen, observación de auditoría, comprobante opcional y emitiendo Recibo Oficial al instante.
 */
export function FormularioCobroDirecto({
  clubes,
  cargosPendientes,
  defaultClubId,
  abiertoInicial = false,
  onExito,
}: {
  clubes: { id: string; nombre: string }[];
  cargosPendientes: CargoPendienteOpcion[];
  defaultClubId?: string;
  abiertoInicial?: boolean;
  onExito?: () => void;
}) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  const [clubId, setClubId] = useState(defaultClubId ?? "");
  const [modo, setModo] = useState<"cargo_existente" | "nuevo_y_cobrar">("cargo_existente");
  const [chargeId, setChargeId] = useState("");
  const [monto, setMonto] = useState<number>(0);
  const [origenCobro, setOrigenCobro] = useState<"caja_presencial" | "conciliacion_bancaria">(
    "caja_presencial"
  );
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<{ recibo: string; paymentId: string } | null>(null);
  const [pendiente, startTransition] = useTransition();

  const cargosDelClub = useMemo(
    () => cargosPendientes.filter((c) => c.clubId === clubId && c.saldo > 0),
    [cargosPendientes, clubId]
  );

  const cargoElegido = useMemo(
    () => cargosDelClub.find((c) => c.id === chargeId) ?? null,
    [cargosDelClub, chargeId]
  );

  const CLASE_INPUT =
    "min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]/60";
  const CLASE_LABEL = "flex flex-col gap-1.5 text-xs font-bold text-[#1A2A44]";

  if (!abierto) {
    return (
      <div className="flex flex-col items-start gap-2">
        <button
          type="button"
          onClick={() => {
            setAbierto(true);
            setExito(null);
            setError(null);
          }}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition shadow-sm flex items-center gap-1.5 cursor-pointer"
        >
          <Banknote className="w-4 h-4" /> Registrar cobro directo
        </button>

        {exito && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Cobro acreditado · Recibo Nº {exito.recibo}</span>
            <Link
              href={`/admin/tesoreria/recibos/${exito.paymentId}`}
              className="inline-flex items-center gap-1 underline text-[#1A2A44] hover:text-[#F97316]"
            >
              <Receipt className="w-3.5 h-3.5" /> Ver recibo
            </Link>
          </div>
        )}
      </div>
    );
  }

  return (
    <form
      action={(formData) => {
        setError(null);
        startTransition(async () => {
          const res = await registrarCobroDirecto(formData);
          if (res.error) {
            setError(res.error);
          } else if (res.recibo && res.paymentId) {
            setExito({ recibo: String(res.recibo), paymentId: res.paymentId });
            setAbierto(false);
            setChargeId("");
            setMonto(0);
            onExito?.();
          }
        });
      }}
      className="bg-emerald-50/45 border-2 border-emerald-200 rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5"
    >
      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 pb-2.5">
        <div>
          <p className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Registrar Cobro Directo Auditable
          </p>
          <p className="text-[11px] text-slate-500">
            Emite Recibo Oficial FVF al instante y lo publica en el panel del club.
          </p>
        </div>

        {/* Selector de modo */}
        <div className="flex bg-white border border-slate-200 rounded-xl p-1 gap-1">
          <button
            type="button"
            onClick={() => setModo("cargo_existente")}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition cursor-pointer ${
              modo === "cargo_existente"
                ? "bg-[#1A2A44] text-white"
                : "text-slate-500 hover:text-[#1A2A44]"
            }`}
          >
            Cobrar deuda existente
          </button>
          <button
            type="button"
            onClick={() => {
              setModo("nuevo_y_cobrar");
              setChargeId("");
            }}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition cursor-pointer ${
              modo === "nuevo_y_cobrar"
                ? "bg-[#1A2A44] text-white"
                : "text-slate-500 hover:text-[#1A2A44]"
            }`}
          >
            + Nuevo concepto y cobrar
          </button>
        </div>
      </div>

      <input type="hidden" name="modo" value={modo} />

      <label className={CLASE_LABEL}>
        Club que paga
        <select
          name="club_id"
          value={clubId}
          onChange={(e) => {
            setClubId(e.target.value);
            setChargeId("");
            setMonto(0);
          }}
          required
          className={CLASE_INPUT}
        >
          <option value="">Elegí un club…</option>
          {clubes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </label>

      <label className={CLASE_LABEL}>
        Canal de auditoría
        <select
          name="origen_cobro"
          value={origenCobro}
          onChange={(e) =>
            setOrigenCobro(e.target.value as "caja_presencial" | "conciliacion_bancaria")
          }
          className={CLASE_INPUT}
        >
          <option value="caja_presencial">Caja presencial FVF (en sede)</option>
          <option value="conciliacion_bancaria">Conciliación bancaria (Homebanking FVF)</option>
        </select>
      </label>

      {modo === "cargo_existente" ? (
        <label className={`${CLASE_LABEL} sm:col-span-2`}>
          Cargo pendiente a saldar
          <select
            name="charge_id"
            value={chargeId}
            onChange={(e) => {
              const id = e.target.value;
              setChargeId(id);
              const encontrado = cargosDelClub.find((c) => c.id === id);
              if (encontrado) setMonto(encontrado.saldo);
            }}
            required
            disabled={!clubId}
            className={CLASE_INPUT}
          >
            <option value="">
              {!clubId
                ? "Primero elegí un club…"
                : cargosDelClub.length === 0
                  ? "Este club no tiene deudas pendientes (usá '+ Nuevo concepto y cobrar')"
                  : "Elegí el cargo a cobrar…"}
            </option>
            {cargosDelClub.map((c) => (
              <option key={c.id} value={c.id}>
                {c.descripcion} — Saldo {formatoPesos(c.saldo)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <label className={CLASE_LABEL}>
            Tipo de concepto
            <select name="tipo_nuevo" className={CLASE_INPUT}>
              {TIPOS_CARGO_MANUALES.map((t) => (
                <option key={t} value={t}>
                  {TIPO_CARGO_UI[t]}
                </option>
              ))}
            </select>
          </label>
          <label className={CLASE_LABEL}>
            Concepto del recibo
            <input
              name="descripcion_nueva"
              required
              placeholder="Ej: Cuota mensual Junio 2026 — Club..."
              className={CLASE_INPUT}
            />
          </label>
        </>
      )}

      <div className={CLASE_LABEL}>
        <div className="flex items-center justify-between">
          <span>Monto cobrado en pesos ($)</span>
          {cargoElegido && (
            <button
              type="button"
              onClick={() => setMonto(cargoElegido.saldo)}
              className="text-[10px] font-black text-emerald-700 hover:underline cursor-pointer"
            >
              Saldo total: {formatoPesos(cargoElegido.saldo)}
            </button>
          )}
        </div>
        <InputPesosAr
          name="monto"
          value={monto}
          onChange={setMonto}
          min={1}
          max={cargoElegido ? cargoElegido.saldo : undefined}
          required
          placeholder="Ej: 150.000"
        />
      </div>

      <label className={CLASE_LABEL}>
        Medio de ingreso
        <select
          name="metodo"
          defaultValue={origenCobro === "conciliacion_bancaria" ? "transferencia" : "efectivo"}
          className={CLASE_INPUT}
        >
          <option value="efectivo">Efectivo (Caja)</option>
          <option value="transferencia">Transferencia bancaria</option>
          <option value="deposito">Depósito bancario</option>
        </select>
      </label>

      <label className={`${CLASE_LABEL} sm:col-span-2`}>
        Observación de auditoría (quién entregó o Nº de operación bancaria)
        <input
          name="observacion"
          placeholder="Ej: Recibido en mano de delegado J. Pérez / Op. Banco TDF #4821"
          className={CLASE_INPUT}
        />
      </label>

      <label className={`${CLASE_LABEL} sm:col-span-2`}>
        Respaldo / Foto de comprobante (opcional — máx. 5 MB)
        <input
          name="comprobante"
          type="file"
          accept="image/jpeg,image/png,application/pdf"
          className="text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-[#1A2A44] file:px-3 file:py-2 file:text-xs file:font-bold file:text-white"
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
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer shadow"
        >
          {pendiente && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          Acreditar cobro y emitir recibo oficial
        </button>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-600 cursor-pointer"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
