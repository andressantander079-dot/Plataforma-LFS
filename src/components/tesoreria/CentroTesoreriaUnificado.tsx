"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import {
  Wallet,
  Building2,
  BookOpen,
  Settings2,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Clock,
  Search,
  ChevronDown,
  ChevronUp,
  Receipt,
  CheckCircle2,
  Banknote,
  Landmark,
} from "lucide-react";
import {
  CATEGORIA_GASTO_UI,
  formatoPesos,
  METODO_PAGO_UI,
  ORIGEN_COBRO_UI,
  TIPO_CARGO_UI,
  type EstadoCargo,
  type OrigenCobro,
} from "@/lib/core/tesoreria/money";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import { PagosPendientes, type PagoPendienteUI } from "./PagosPendientes";
import { FormularioCargo } from "./FormularioCargo";
import { FormularioGasto } from "./FormularioGasto";
import { FormularioCobroDirecto, type CargoPendienteOpcion } from "./FormularioCobroDirecto";
import { FormularioConfiguracion, type SettingsUI } from "./FormularioConfiguracion";
import { GestionCierres, type MesCierre } from "./GestionCierres";
import { BotonAnular } from "./BotonAnular";
import { VerComprobante } from "./VerComprobante";
import { BotonExportarExcel } from "./BotonExportarExcel";

export type PestanaTesoreria = "caja" | "clubes" | "libro" | "cierres";

export interface CargoClubUI {
  id: string;
  clubId: string;
  clubNombre: string;
  torneo: string | null;
  tipo: string;
  descripcion: string;
  vencimiento: string | null;
  montoOriginal: number;
  recargo: number;
  pagado: number;
  saldo: number;
  estado: EstadoCargo;
  anuladoMotivo: string | null;
  createdAt: string;
}

export interface MovimientoLibroUI {
  id: string;
  tipoMovimiento: "ingreso" | "egreso";
  fecha: string;
  titulo: string;
  subtitulo: string;
  clubNombre: string | null;
  monto: number;
  metodo: string | null;
  origenCobro: OrigenCobro | null;
  observacion: string | null;
  recibo: string | null;
  comprobantePath: string | null;
  anulado: boolean;
  anuladoMotivo: string | null;
}

export interface ResumenClubCuenta {
  clubId: string;
  clubNombre: string;
  totalCargado: number;
  totalPagado: number;
  saldo: number;
  vencido: number;
  cargos: CargoClubUI[];
}

export interface FilaBalanceMensual {
  clave: string;
  etiqueta: string;
  ingresos: number;
  gastos: number;
  neto: number;
}

export interface CentroTesoreriaProps {
  pestanaInicial: PestanaTesoreria;
  esAdmin: boolean;
  kpis: {
    saldoNetoCaja: number;
    ingresosEfectivo: number;
    ingresosBanco: number;
    recaudadoMes: number;
    gastosMes: number;
    deudaTotal: number;
    deudaVencida: number;
    pendientesCount: number;
  };
  clubes: { id: string; nombre: string }[];
  torneos: { id: string; nombre: string }[];
  pagosPendientes: PagoPendienteUI[];
  cargosPendientesOpciones: CargoPendienteOpcion[];
  cuentasClubes: ResumenClubCuenta[];
  libroDiario: MovimientoLibroUI[];
  balanceMensual: FilaBalanceMensual[];
  mesesCierre: MesCierre[];
  settings: SettingsUI;
}

const ESTADO_BADGE: Record<EstadoCargo, { label: string; cls: string }> = {
  pendiente: { label: "Pendiente", cls: "bg-slate-100 text-slate-600" },
  parcial: { label: "Parcial", cls: "bg-sky-100 text-sky-700" },
  vencido: { label: "Vencido", cls: "bg-red-100 text-red-700" },
  pagado: { label: "Pagado", cls: "bg-emerald-100 text-emerald-700" },
  anulado: { label: "Anulado", cls: "bg-slate-200 text-slate-400 line-through" },
};

const ORDEN_TABS: PestanaTesoreria[] = ["caja", "clubes", "libro", "cierres"];

export function CentroTesoreriaUnificado({
  pestanaInicial,
  esAdmin,
  kpis,
  clubes,
  torneos,
  pagosPendientes,
  cargosPendientesOpciones,
  cuentasClubes,
  libroDiario,
  balanceMensual,
  mesesCierre,
  settings,
}: CentroTesoreriaProps) {
  const [tab, setTab] = useState<PestanaTesoreria>(pestanaInicial);
  const [dir, setDir] = useState<number>(1);

  // Filtros Cuentas por Club
  const [busqClub, setBusqClub] = useState("");
  const [filtroClub, setFiltroClub] = useState<"todos" | "deuda" | "vencido" | "aldia">("todos");
  const [clubExpandido, setClubExpandido] = useState<string | null>(null);

  // Filtros Libro Diario
  const [busqLibro, setBusqLibro] = useState("");
  const [filtroTipoLibro, setFiltroTipoLibro] = useState<"todos" | "ingreso" | "egreso">("todos");

  const cambiarTab = (nueva: PestanaTesoreria) => {
    setDir(ORDEN_TABS.indexOf(nueva) >= ORDEN_TABS.indexOf(tab) ? 1 : -1);
    setTab(nueva);
  };

  const cuentasFiltradas = useMemo(() => {
    const q = busqClub.trim().toLowerCase();
    return cuentasClubes.filter((c) => {
      if (q && !c.clubNombre.toLowerCase().includes(q)) return false;
      if (filtroClub === "deuda") return c.saldo > 0;
      if (filtroClub === "vencido") return c.vencido > 0;
      if (filtroClub === "aldia") return c.saldo === 0;
      return true;
    });
  }, [cuentasClubes, busqClub, filtroClub]);

  const libroFiltrado = useMemo(() => {
    const q = busqLibro.trim().toLowerCase();
    return libroDiario.filter((m) => {
      if (filtroTipoLibro !== "todos" && m.tipoMovimiento !== filtroTipoLibro) return false;
      if (!q) return true;
      return (
        m.titulo.toLowerCase().includes(q) ||
        m.subtitulo.toLowerCase().includes(q) ||
        (m.clubNombre ?? "").toLowerCase().includes(q) ||
        (m.recibo ?? "").toLowerCase().includes(q) ||
        (m.observacion ?? "").toLowerCase().includes(q)
      );
    });
  }, [libroDiario, busqLibro, filtroTipoLibro]);

  const morosos = useMemo(
    () => cuentasClubes.filter((c) => c.saldo > 0).sort((a, b) => b.saldo - a.saldo),
    [cuentasClubes]
  );

  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto">
      {/* Encabezado limpio */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#F97316]">
            Federación de Voleibol Fueguina · Pesos Argentinos (ARS)
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl font-black text-[#1A2A44] flex items-center gap-2 mt-0.5">
            <Wallet className="w-7 h-7 text-[#F97316]" />
            Centro de Tesorería
          </h1>
          <p className="text-slate-500 text-xs mt-0.5">
            Caja unificada, cuentas corrientes por club, recibos numerados y auditoría en un solo lugar.
          </p>
        </div>

        {/* Navegación unificada en 4 pestañas claras */}
        <div className="grid grid-cols-2 sm:inline-flex gap-1.5 sm:gap-1 bg-white border border-slate-200 p-1.5 rounded-2xl shadow-sm w-full sm:w-auto">
          {(
            [
              {
                id: "caja",
                label: "Caja y Pendientes",
                badge: kpis.pendientesCount > 0 ? kpis.pendientesCount : null,
                icon: Wallet,
                detalle: "Saldo real en caja, cobros directos, gastos y comprobantes por aprobar",
              },
              {
                id: "clubes",
                label: "Cuentas por Club",
                badge: null,
                icon: Building2,
                detalle: "Extracto bancario de cada club: cargos, pagos y saldo exacto",
              },
              {
                id: "libro",
                label: "Libro Diario",
                badge: null,
                icon: BookOpen,
                detalle: "Cronología auditable de ingresos, gastos, recibos y exportación a Excel",
              },
              {
                id: "cierres",
                label: "Cierres y Reglas",
                badge: null,
                icon: Settings2,
                detalle: "Cierre de caja mensual, balance, morosos, Alias/CBU y aranceles FVF",
              },
            ] as const
          ).map((t) => {
            const activo = tab === t.id;
            return (
              <TooltipFvf key={t.id} texto={t.label} detalle={t.detalle} className="w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => cambiarTab(t.id)}
                  className={`relative w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    activo ? "text-white" : "text-slate-600 hover:text-[#1A2A44]"
                  }`}
                >
                  {activo && (
                    <motion.span
                      layoutId="tesoreria-tab-pill"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-[#1A2A44] shadow"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <t.icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activo ? "text-[#F97316]" : "text-slate-400"
                      }`}
                    />
                    <span className="truncate">{t.label}</span>
                    {t.badge !== null && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#F97316] text-white text-[10px] font-black leading-none">
                        {t.badge}
                      </span>
                    )}
                  </span>
                </button>
              </TooltipFvf>
            );
          })}
        </div>
      </div>

      {/* KPIs principales siempre visibles para el tesorero y auditor */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-gradient-to-br from-[#1A2A44] to-[#243B61] text-white p-4 shadow-md flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-[#F97316]">
              Saldo Neto en Caja
            </span>
            <Wallet className="w-4 h-4 text-[#F97316]" />
          </div>
          <p className="font-mono text-2xl font-black tracking-tight tabular-nums">
            {formatoPesos(kpis.saldoNetoCaja)}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-300 font-semibold">
            <span className="inline-flex items-center gap-1">
              <Banknote className="w-3 h-3 text-emerald-400" /> Efect.:{" "}
              {formatoPesos(kpis.ingresosEfectivo)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Landmark className="w-3 h-3 text-sky-300" /> Banco:{" "}
              {formatoPesos(kpis.ingresosBanco)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Ingresos este mes
            </span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <p className="font-mono text-xl font-black text-emerald-700 tabular-nums">
            {formatoPesos(kpis.recaudadoMes)}
          </p>
          <p className="text-[11px] text-slate-400">Pagos aprobados y cobros directos</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Gastos este mes
            </span>
            <span className="w-7 h-7 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </span>
          </div>
          <p className="font-mono text-xl font-black text-rose-700 tabular-nums">
            {formatoPesos(kpis.gastosMes)}
          </p>
          <p className="text-[11px] text-slate-400">Egresos vigentes del mes actual</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Deuda viva de clubes
            </span>
            <span className="w-7 h-7 rounded-lg bg-red-50 text-red-700 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <p className="font-mono text-xl font-black text-[#1A2A44] tabular-nums">
            {formatoPesos(kpis.deudaTotal)}
          </p>
          <p className="text-[11px] font-bold text-red-600">
            Vencida: {formatoPesos(kpis.deudaVencida)}
          </p>
        </div>
      </div>

      {/* Contenido de la pestaña activa con deslizamiento direccional */}
      <div className="overflow-x-clip">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            initial={{ opacity: 0, x: dir * 36 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -36 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col gap-5"
          >
            {/* ==============================================================
                PESTAÑA 1: CAJA Y PENDIENTES (OPERACIÓN DIARIA)
            ============================================================== */}
            {tab === "caja" && (
              <>
                <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-4">
                  <div>
                    <h2 className="font-serif text-base font-black text-[#1A2A44]">
                      Operaciones rápidas de caja
                    </h2>
                    <p className="text-xs text-slate-500">
                      Todos los montos se ingresan en pesos argentinos con formato automático ($1.500.000 · $150.000 · $15.000 · $1.500).
                    </p>
                  </div>
                  <div className="flex flex-col gap-3">
                    <FormularioCobroDirecto
                      clubes={clubes}
                      cargosPendientes={cargosPendientesOpciones}
                    />
                    <div className="flex flex-wrap gap-3">
                      <FormularioCargo clubes={clubes} torneos={torneos} />
                      <FormularioGasto clubes={clubes} />
                    </div>
                  </div>
                </section>

                <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
                      <Clock className="w-5 h-5 text-[#F97316]" />
                      Comprobantes de clubes por aprobar ({pagosPendientes.length})
                    </h2>
                    <span className="text-[11px] font-semibold text-slate-400">
                      Al aprobar se emite el Recibo Oficial numerado automáticamente
                    </span>
                  </div>
                  <PagosPendientes pagos={pagosPendientes} />
                </section>
              </>
            )}

            {/* ==============================================================
                PESTAÑA 2: CUENTAS POR CLUB (EXTRACTO BANCARIO)
            ============================================================== */}
            {tab === "clubes" && (
              <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={busqClub}
                      onChange={(e) => setBusqClub(e.target.value)}
                      placeholder="Buscar club por nombre..."
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 pl-10 pr-4 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]/60"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "todos", label: "Todos" },
                        { id: "deuda", label: "Con deuda" },
                        { id: "vencido", label: "Vencidos" },
                        { id: "aldia", label: "Al día" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFiltroClub(f.id)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                          filtroClub === f.id
                            ? "bg-[#1A2A44] text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {cuentasFiltradas.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    No hay clubes que coincidan con ese filtro.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2.5">
                    {cuentasFiltradas.map((club) => {
                      const abierto = clubExpandido === club.clubId;
                      return (
                        <div
                          key={club.clubId}
                          className={`border rounded-2xl overflow-hidden transition ${
                            club.vencido > 0
                              ? "border-red-200 bg-red-50/20"
                              : club.saldo > 0
                                ? "border-orange-200/80 bg-white"
                                : "border-slate-200 bg-white"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setClubExpandido(abierto ? null : club.clubId)}
                            className="w-full px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="font-black text-sm text-[#1A2A44] flex items-center gap-2">
                                {club.clubNombre}
                                {club.saldo === 0 ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                                    <CheckCircle2 className="w-3 h-3" /> Al día
                                  </span>
                                ) : club.vencido > 0 ? (
                                  <span className="text-[10px] font-black text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                                    Vencido {formatoPesos(club.vencido)}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-black text-orange-700 bg-orange-100 px-2 py-0.5 rounded-full">
                                    Saldo pendiente
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Cargado: {formatoPesos(club.totalCargado)} · Pagado:{" "}
                                {formatoPesos(club.totalPagado)} ({club.cargos.length} movimientos)
                              </p>
                            </div>

                            <div className="flex items-center gap-3">
                              <div className="text-right">
                                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                  Saldo
                                </span>
                                <span
                                  className={`font-mono text-base font-black tabular-nums ${
                                    club.saldo > 0 ? "text-red-700" : "text-emerald-700"
                                  }`}
                                >
                                  {formatoPesos(club.saldo)}
                                </span>
                              </div>
                              {abierto ? (
                                <ChevronUp className="w-4 h-4 text-slate-400" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                          </button>

                          {abierto && (
                            <div className="border-t border-slate-200 bg-slate-50/70 p-4 flex flex-col gap-3">
                              {club.cargos.length === 0 ? (
                                <p className="text-xs text-slate-400">
                                  Sin cargos registrados para este club.
                                </p>
                              ) : (
                                <div className="flex flex-col gap-2">
                                  {club.cargos.map((c) => {
                                    const badge = ESTADO_BADGE[c.estado];
                                    return (
                                      <div
                                        key={c.id}
                                        className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="min-w-0 flex-1">
                                          <p className="font-bold text-[#1A2A44]">{c.descripcion}</p>
                                          <p className="text-[11px] text-slate-500">
                                            {TIPO_CARGO_UI[c.tipo] ?? c.tipo}
                                            {c.torneo ? ` · ${c.torneo}` : ""}
                                            {c.vencimiento
                                              ? ` · Vence ${new Date(c.vencimiento + "T12:00:00").toLocaleDateString("es-AR")}`
                                              : ""}
                                          </p>
                                          {c.anuladoMotivo && (
                                            <p className="text-[10px] text-red-500 mt-0.5">
                                              Anulado: {c.anuladoMotivo}
                                            </p>
                                          )}
                                        </div>

                                        <div className="flex items-center gap-3">
                                          <div className="text-right font-mono">
                                            <p className="font-black text-[#1A2A44]">
                                              {c.estado === "pagado"
                                                ? formatoPesos(c.pagado)
                                                : formatoPesos(c.saldo)}
                                            </p>
                                            {c.recargo > 0 && (
                                              <p className="text-[10px] text-red-600">
                                                +{formatoPesos(c.recargo)} mora
                                              </p>
                                            )}
                                          </div>
                                          <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-black ${badge.cls}`}
                                          >
                                            {badge.label}
                                          </span>
                                          {esAdmin && c.estado !== "anulado" && (
                                            <BotonAnular
                                              tipo="cargo"
                                              id={c.id}
                                              descripcion={c.descripcion}
                                            />
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* ==============================================================
                PESTAÑA 3: LIBRO DIARIO UNIFICADO (INGRESOS + EGRESOS)
            ============================================================== */}
            {tab === "libro" && (
              <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={busqLibro}
                      onChange={(e) => setBusqLibro(e.target.value)}
                      placeholder="Buscar por club, concepto, Nº recibo u observación..."
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 pl-10 pr-4 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]/60"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { id: "todos", label: "Todos" },
                        { id: "ingreso", label: "Solo Ingresos" },
                        { id: "egreso", label: "Solo Gastos" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFiltroTipoLibro(f.id)}
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                          filtroTipoLibro === f.id
                            ? "bg-[#1A2A44] text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}

                    <BotonExportarExcel
                      nombreArchivo={`FVF-Libro-Diario-${new Date().toISOString().slice(0, 10)}.xlsx`}
                      etiqueta="Excel Contador"
                      columnas={[
                        { titulo: "Fecha", ancho: 14 },
                        { titulo: "Tipo", ancho: 12 },
                        { titulo: "Concepto", ancho: 36 },
                        { titulo: "Club / Categoría", ancho: 26 },
                        { titulo: "Método", ancho: 18 },
                        { titulo: "Canal Auditoría", ancho: 24 },
                        { titulo: "Nº Recibo", ancho: 14 },
                        { titulo: "Monto (ARS)", ancho: 16 },
                        { titulo: "Estado", ancho: 14 },
                      ]}
                      filas={libroFiltrado.map((m) => [
                        new Date(m.fecha).toLocaleDateString("es-AR"),
                        m.tipoMovimiento === "ingreso" ? "INGRESO" : "GASTO",
                        m.titulo,
                        m.clubNombre ?? m.subtitulo,
                        m.metodo ? (METODO_PAGO_UI[m.metodo] ?? m.metodo) : "Caja",
                        m.origenCobro ? ORIGEN_COBRO_UI[m.origenCobro] : "Egreso FVF",
                        m.recibo ?? "-",
                        m.tipoMovimiento === "ingreso" ? m.monto : -m.monto,
                        m.anulado ? "ANULADO" : "VIGENTE",
                      ])}
                    />
                  </div>
                </div>

                {libroFiltrado.length === 0 ? (
                  <p className="text-xs text-slate-400 py-8 text-center">
                    No hay movimientos registrados con ese filtro.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {libroFiltrado.map((m) => (
                      <div
                        key={`${m.tipoMovimiento}-${m.id}`}
                        className={`border rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                          m.anulado
                            ? "border-slate-200 bg-slate-50 opacity-65"
                            : m.tipoMovimiento === "ingreso"
                              ? "border-emerald-200/70 bg-emerald-50/20"
                              : "border-rose-200/70 bg-rose-50/20"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                                m.tipoMovimiento === "ingreso"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-rose-100 text-rose-800"
                              }`}
                            >
                              {m.tipoMovimiento === "ingreso" ? "+ Ingreso" : "- Gasto"}
                            </span>
                            {m.origenCobro && (
                              <span className="text-[10px] font-bold text-[#1A2A44] bg-slate-100 px-2 py-0.5 rounded-full">
                                {ORIGEN_COBRO_UI[m.origenCobro]}
                              </span>
                            )}
                            <span className="text-[11px] text-slate-400">
                              {new Date(m.fecha).toLocaleDateString("es-AR")}
                            </span>
                          </div>
                          <p
                            className={`font-bold text-sm text-[#1A2A44] mt-1 ${
                              m.anulado ? "line-through" : ""
                            }`}
                          >
                            {m.titulo}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {m.clubNombre ? `${m.clubNombre} · ` : ""}
                            {m.subtitulo}
                            {m.metodo ? ` · ${METODO_PAGO_UI[m.metodo] ?? m.metodo}` : ""}
                          </p>
                          {m.observacion && (
                            <p className="text-[11px] text-slate-600 italic mt-0.5">
                              Obs. auditoría: {m.observacion}
                            </p>
                          )}
                          {m.anulado && m.anuladoMotivo && (
                            <p className="text-[11px] text-red-600 font-semibold mt-0.5">
                              Anulado: {m.anuladoMotivo}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span
                            className={`font-mono text-base font-black tabular-nums ${
                              m.anulado
                                ? "text-slate-400 line-through"
                                : m.tipoMovimiento === "ingreso"
                                  ? "text-emerald-700"
                                  : "text-rose-700"
                            }`}
                          >
                            {m.tipoMovimiento === "ingreso" ? "+" : "-"}
                            {formatoPesos(m.monto)}
                          </span>

                          {m.recibo && !m.anulado && (
                            <Link
                              href={`/admin/tesoreria/recibos/${m.id}`}
                              className="inline-flex items-center gap-1 text-[11px] font-black text-[#1A2A44] bg-white border border-slate-300 hover:border-[#F97316] hover:text-[#F97316] rounded-lg px-2.5 py-1.5 transition"
                            >
                              <Receipt className="w-3.5 h-3.5" /> Nº {m.recibo}
                            </Link>
                          )}

                          {m.comprobantePath && <VerComprobante path={m.comprobantePath} />}

                          {esAdmin && !m.anulado && (
                            <BotonAnular
                              tipo={m.tipoMovimiento === "ingreso" ? "pago" : "gasto"}
                              id={m.id}
                              descripcion={m.titulo}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* ==============================================================
                PESTAÑA 4: CIERRES, REPORTES Y CONFIGURACIÓN FVF
            ============================================================== */}
            {tab === "cierres" && (
              <div className="flex flex-col gap-5">
                {/* Balance mensual + Excel */}
                <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-serif text-base font-black text-[#1A2A44]">
                        Balance Mensual (Ingresos vs Gastos)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Últimos 6 meses conciliados para el contador y comisión directiva.
                      </p>
                    </div>
                    <BotonExportarExcel
                      nombreArchivo={`FVF-Balance-Mensual-${new Date().toISOString().slice(0, 10)}.xlsx`}
                      etiqueta="Descargar Balance (.xlsx)"
                      columnas={[
                        { titulo: "Mes", ancho: 20 },
                        { titulo: "Ingresos (ARS)", ancho: 18 },
                        { titulo: "Gastos (ARS)", ancho: 18 },
                        { titulo: "Resultado Neto (ARS)", ancho: 20 },
                      ]}
                      filas={balanceMensual.map((b) => [b.etiqueta, b.ingresos, b.gastos, b.neto])}
                    />
                  </div>

                  <div className="overflow-x-auto">
                    <table className="min-w-[520px] w-full text-xs sm:text-sm">
                      <thead>
                        <tr className="text-left text-[11px] font-black uppercase text-slate-400 border-b border-slate-200 bg-slate-50">
                          <th className="py-2.5 px-3">Mes</th>
                          <th className="py-2.5 px-3 text-right">Ingresos</th>
                          <th className="py-2.5 px-3 text-right">Gastos</th>
                          <th className="py-2.5 px-3 text-right">Neto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {balanceMensual.map((b) => (
                          <tr key={b.clave}>
                            <td className="py-2.5 px-3 font-bold text-[#1A2A44] capitalize">
                              {b.etiqueta}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                              {formatoPesos(b.ingresos)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700">
                              {formatoPesos(b.gastos)}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono font-black ${
                                b.neto >= 0 ? "text-[#1A2A44]" : "text-red-700"
                              }`}
                            >
                              {formatoPesos(b.neto)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Ranking de deuda + Cierres mensuales */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-3">
                    <h2 className="font-serif text-base font-black text-[#1A2A44]">
                      Ranking de Saldos Pendientes ({morosos.length})
                    </h2>
                    {morosos.length === 0 ? (
                      <p className="text-xs text-emerald-700 font-semibold py-4">
                        Todos los clubes están al día.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100">
                        {morosos.map((m) => (
                          <li key={m.clubId} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[#1A2A44] truncate">{m.clubNombre}</span>
                            <div className="text-right font-mono shrink-0">
                              <span className="font-black text-[#1A2A44] block">
                                {formatoPesos(m.saldo)}
                              </span>
                              {m.vencido > 0 && (
                                <span className="text-[10px] font-bold text-red-600">
                                  Vencido: {formatoPesos(m.vencido)}
                                </span>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-3">
                    <h2 className="font-serif text-base font-black text-[#1A2A44]">
                      Cierre de Caja Mensual
                    </h2>
                    <GestionCierres meses={mesesCierre} esAdmin={esAdmin} />
                  </section>
                </div>

                {/* Configuración FVF (Alias, CBU, multas y datos fiscales) */}
                <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col gap-3">
                  <h2 className="font-serif text-base font-black text-[#1A2A44]">
                    Configuración Oficial, Datos Bancarios y Aranceles FVF
                  </h2>
                  <FormularioConfiguracion settings={settings} soloLectura={!esAdmin} />
                </section>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
