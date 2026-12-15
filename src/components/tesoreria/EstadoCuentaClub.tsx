"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import {
  Wallet,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Receipt,
  FileCheck2,
} from "lucide-react";
import {
  formatoPesos,
  METODO_PAGO_UI,
  ORIGEN_COBRO_UI,
  TIPO_CARGO_UI,
  type EstadoCargo,
  type OrigenCobro,
} from "@/lib/core/tesoreria/money";
import { FormularioPagoClub } from "./FormularioPagoClub";
import { TarjetaDatosBancariosFvf } from "./TarjetaDatosBancariosFvf";

export interface CargoClubFinanzasUI {
  id: string;
  descripcion: string;
  tipo: string;
  torneo: string | null;
  vencimiento: string | null;
  conPagoPendiente: boolean;
  saldo: number;
  pagado: number;
  recargo: number;
  estado: EstadoCargo;
}

export interface PagoClubFinanzasUI {
  id: string;
  descripcionCargo: string;
  monto: number;
  metodo: string;
  status: string;
  receiptNumber: string | null;
  rechazoMotivo: string | null;
  origenCobro: OrigenCobro | null;
  observacion: string | null;
  createdAt: string;
}

const ESTADO_UI: Record<EstadoCargo, { label: string; cls: string }> = {
  pendiente: { label: "Pendiente", cls: "bg-slate-100 text-slate-600" },
  parcial: { label: "Pago parcial", cls: "bg-sky-100 text-sky-700" },
  vencido: { label: "Vencido", cls: "bg-red-100 text-red-700" },
  pagado: { label: "Pagado", cls: "bg-emerald-100 text-emerald-700" },
  anulado: { label: "Anulado", cls: "bg-slate-200 text-slate-400" },
};

/**
 * ESTADO DE CUENTA SIMPLIFICADO PARA EL TESORERO DEL CLUB (FVF)
 * - 3 KPIs claros en pesos argentinos ($1.500.000 / $150.000 / $15.000 / $1.500).
 * - Tarjeta bancaria oficial FVF con botón de copiar Alias/CBU en 1 toque.
 * - 2 pestañas limpias: "Por pagar" y "Pagados y Recibos".
 */
export function EstadoCuentaClub({
  deudaTotal,
  deudaVencida,
  pagadoAnio,
  datosBancarios,
  cargosPendientes,
  pagosHistorial,
}: {
  deudaTotal: number;
  deudaVencida: number;
  pagadoAnio: number;
  datosBancarios: {
    alias: string | null;
    cbu: string | null;
    banco: string | null;
    titular: string | null;
  };
  cargosPendientes: CargoClubFinanzasUI[];
  pagosHistorial: PagoClubFinanzasUI[];
}) {
  const [tab, setTab] = useState<"pendientes" | "historial">("pendientes");

  return (
    <div className="max-w-4xl mx-auto flex flex-col gap-5">
      <div className="flex flex-col gap-1 border-b border-slate-200 pb-4">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#F97316]">
          Federación de Voleibol Fueguina · Pesos Argentinos (ARS)
        </p>
        <h1 className="font-serif text-2xl sm:text-3xl font-black text-[#1A2A44] flex items-center gap-2">
          <Wallet className="w-7 h-7 text-[#F97316]" />
          Finanzas y Estado de Cuenta
        </h1>
        <p className="text-slate-500 text-xs">
          Cuotas, inscripciones, multas, datos para transferir y recibos oficiales de tu club.
        </p>
      </div>

      {/* 3 KPIs claros */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Total a pagar hoy
          </p>
          <p className="font-mono font-black text-2xl text-[#1A2A44] mt-1 tabular-nums">
            {formatoPesos(deudaTotal)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 text-red-500" /> Saldo vencido
          </p>
          <p className="font-mono font-black text-2xl text-red-700 mt-1 tabular-nums">
            {formatoPesos(deudaVencida)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Pagado este año
          </p>
          <p className="font-mono font-black text-2xl text-emerald-700 mt-1 tabular-nums">
            {formatoPesos(pagadoAnio)}
          </p>
        </div>
      </div>

      {/* Datos bancarios FVF con botón de copiar Alias/CBU */}
      <TarjetaDatosBancariosFvf
        alias={datosBancarios.alias}
        cbu={datosBancarios.cbu}
        banco={datosBancarios.banco}
        titular={datosBancarios.titular}
      />

      {/* Switcher de 2 pestañas claras */}
      <div className="grid grid-cols-2 sm:inline-flex gap-1.5 bg-white border border-slate-200 p-1.5 rounded-2xl shadow-xs w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setTab("pendientes")}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer ${
            tab === "pendientes"
              ? "bg-[#1A2A44] text-white shadow"
              : "text-slate-600 hover:text-[#1A2A44]"
          }`}
        >
          <Clock className="w-4 h-4 text-[#F97316]" />
          Por pagar ({cargosPendientes.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("historial")}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer ${
            tab === "historial"
              ? "bg-[#1A2A44] text-white shadow"
              : "text-slate-600 hover:text-[#1A2A44]"
          }`}
        >
          <FileCheck2 className="w-4 h-4 text-emerald-400" />
          Pagados y Recibos ({pagosHistorial.length})
        </button>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.2 }}
        >
          {tab === "pendientes" ? (
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-3">
              {cargosPendientes.length === 0 ? (
                <div className="py-10 text-center flex flex-col items-center gap-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500" />
                  <p className="font-serif text-lg font-black text-[#1A2A44]">
                    ¡Tu club está 100% al día!
                  </p>
                  <p className="text-xs text-slate-500">
                    No tenés cuotas ni multas pendientes ante la Federación de Voleibol Fueguina.
                  </p>
                </div>
              ) : (
                <ul className="flex flex-col gap-3">
                  {cargosPendientes.map((c) => {
                    const badge = ESTADO_UI[c.estado];
                    return (
                      <li
                        key={c.id}
                        className={`border rounded-2xl p-4 flex flex-col gap-3 ${
                          c.estado === "vencido"
                            ? "border-red-200 bg-red-50/35"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${badge.cls}`}>
                                {badge.label}
                              </span>
                              {c.conPagoPendiente && (
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-orange-100 text-orange-800">
                                  Comprobante en revisión
                                </span>
                              )}
                            </div>
                            <p className="font-black text-sm sm:text-base text-[#1A2A44] mt-1.5">
                              {c.descripcion}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {TIPO_CARGO_UI[c.tipo] ?? c.tipo}
                              {c.torneo ? ` · ${c.torneo}` : ""}
                              {c.vencimiento
                                ? ` · Vence ${new Date(c.vencimiento + "T12:00:00").toLocaleDateString("es-AR")}`
                                : ""}
                            </p>
                          </div>

                          <div className="text-right font-mono shrink-0">
                            <p className="text-lg font-black text-[#1A2A44] tabular-nums">
                              {formatoPesos(c.saldo)}
                            </p>
                            {c.recargo > 0 && (
                              <p className="text-[10px] font-bold text-red-600">
                                incluye mora {formatoPesos(c.recargo)}
                              </p>
                            )}
                            {c.pagado > 0 && (
                              <p className="text-[10px] text-slate-400">
                                ya pagado {formatoPesos(c.pagado)}
                              </p>
                            )}
                          </div>
                        </div>

                        {c.saldo > 0 && !c.conPagoPendiente && (
                          <div className="pt-1 border-t border-slate-100">
                            <FormularioPagoClub chargeId={c.id} saldo={c.saldo} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : (
            <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-3">
              {pagosHistorial.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  Todavía no hay pagos ni recibos emitidos para tu club.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {pagosHistorial.map((p) => (
                    <li
                      key={p.id}
                      className="border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                              p.status === "aprobado"
                                ? "bg-emerald-100 text-emerald-700"
                                : p.status === "pendiente"
                                  ? "bg-orange-100 text-orange-700"
                                  : "bg-red-100 text-red-700"
                            }`}
                          >
                            {p.status}
                          </span>
                          {p.origenCobro && (
                            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                              {ORIGEN_COBRO_UI[p.origenCobro]}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-400">
                            {new Date(p.createdAt).toLocaleDateString("es-AR")}
                          </span>
                        </div>
                        <p className="font-bold text-sm text-[#1A2A44] mt-1">{p.descripcionCargo}</p>
                        <p className="text-[11px] text-slate-500">
                          {METODO_PAGO_UI[p.metodo] ?? p.metodo}
                          {p.observacion ? ` · ${p.observacion}` : ""}
                        </p>
                        {p.rechazoMotivo && (
                          <p className="text-[11px] font-semibold text-red-600 mt-0.5">
                            Motivo de rechazo: {p.rechazoMotivo}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="font-mono text-base font-black text-[#1A2A44] tabular-nums">
                          {formatoPesos(p.monto)}
                        </span>
                        {p.status === "aprobado" && p.receiptNumber && (
                          <Link
                            href={`/club/finanzas/recibo/${p.id}`}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1A2A44] hover:bg-[#F97316] text-white text-xs font-black transition"
                          >
                            <Receipt className="w-3.5 h-3.5" /> Recibo Nº {p.receiptNumber}
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
