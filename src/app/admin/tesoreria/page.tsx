import { redirect } from "next/navigation";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import {
  CATEGORIA_GASTO_UI,
  estadoCargo,
  redondear,
  type OrigenCobro,
} from "@/lib/core/tesoreria/money";
import {
  CentroTesoreriaUnificado,
  type CargoClubUI,
  type FilaBalanceMensual,
  type MovimientoLibroUI,
  type PestanaTesoreria,
  type ResumenClubCuenta,
} from "@/components/tesoreria/CentroTesoreriaUnificado";
import type { PagoPendienteUI } from "@/components/tesoreria/PagosPendientes";
import type { CargoPendienteOpcion } from "@/components/tesoreria/FormularioCobroDirecto";
import type { MesCierre } from "@/components/tesoreria/GestionCierres";
import type { SettingsUI } from "@/components/tesoreria/FormularioConfiguracion";

const MESES_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function claveMes(fecha: Date) {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * CENTRO UNIFICADO DE TESORERÍA FVF (Admin + Tesorero)
 * Consolida en 4 pestañas claras:
 *   1. Caja y Pendientes (Saldo neto real + cobro directo auditable + comprobantes)
 *   2. Cuentas por Club (Extracto bancario por institución)
 *   3. Libro Diario (Ingresos + gastos unificados + Excel contador)
 *   4. Cierres, Reportes y Reglas (Balance, morosos, cierre mensual y Alias/CBU)
 */
export default async function TesoreriaPanel({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  const esAdmin = profile?.role === "admin";

  const [
    { data: settingsRaw },
    { data: clubesRaw },
    { data: torneosRaw },
    { data: cargosRaw },
    { data: pagosRaw },
    { data: gastosRaw },
    { data: cierresRaw },
  ] = await Promise.all([
    supabase.from("treasury_settings").select("*").eq("id", 1).single(),
    supabase.from("clubs").select("id, name").order("name"),
    supabase.from("competitions").select("id, name").order("created_at", { ascending: false }),
    supabase
      .from("treasury_charges")
      .select("*, clubs(name), competitions(name)")
      .order("created_at", { ascending: false }),
    supabase
      .from("treasury_payments")
      .select("*, clubs(name), treasury_charges(descripcion)")
      .order("created_at", { ascending: false }),
    supabase
      .from("treasury_expenses")
      .select("*, clubs(name)")
      .order("fecha", { ascending: false }),
    supabase.from("treasury_cierres").select("*"),
  ]);

  const settingsRecord = (settingsRaw ?? {}) as Record<string, unknown>;
  const lateFee = Number(settingsRecord.late_fee_percent ?? 0);

  const settings: SettingsUI = {
    fine_red: Number(settingsRecord.fine_red ?? 0),
    fine_wo: Number(settingsRecord.fine_wo ?? 0),
    fine_yellow_accum: Number(settingsRecord.fine_yellow_accum ?? 0),
    late_fee_percent: lateFee,
    transfer_fee: Number(settingsRecord.transfer_fee ?? 0),
    league_legal_name: (settingsRecord.league_legal_name as string | null) ?? null,
    league_cuit: (settingsRecord.league_cuit as string | null) ?? null,
    league_address: (settingsRecord.league_address as string | null) ?? null,
    bank_alias: (settingsRecord.bank_alias as string | null) ?? null,
    bank_cbu: (settingsRecord.bank_cbu as string | null) ?? null,
    bank_name: (settingsRecord.bank_name as string | null) ?? null,
    bank_holder: (settingsRecord.bank_holder as string | null) ?? null,
  };

  const clubes = (clubesRaw ?? []).map((c) => ({ id: c.id, nombre: c.name }));
  const torneos = (torneosRaw ?? []).map((t) => ({ id: t.id, nombre: t.name }));

  // Mapa de pagos aprobados por cargo
  const pagosAprobados = (pagosRaw ?? []).filter((p) => p.status === "aprobado");
  const aprobadoPorCargo = new Map<string, number>();
  for (const p of pagosAprobados) {
    aprobadoPorCargo.set(p.charge_id, (aprobadoPorCargo.get(p.charge_id) ?? 0) + Number(p.monto));
  }

  // Pagos pendientes (comprobantes subidos por clubes)
  const pagosPendientes: PagoPendienteUI[] = (pagosRaw ?? [])
    .filter((p) => p.status === "pendiente")
    .map((p) => ({
      id: p.id,
      clubNombre: (p.clubs as unknown as { name: string } | null)?.name ?? "—",
      descripcionCargo:
        (p.treasury_charges as unknown as { descripcion: string } | null)?.descripcion ?? "—",
      monto: Number(p.monto),
      metodo: p.metodo,
      comprobante_path: p.comprobante_path,
      created_at: p.created_at,
    }));

  // Cargos y cuentas corrientes por club
  const cuentasMap = new Map<string, ResumenClubCuenta>();
  for (const cl of clubes) {
    cuentasMap.set(cl.id, {
      clubId: cl.id,
      clubNombre: cl.nombre,
      totalCargado: 0,
      totalPagado: 0,
      saldo: 0,
      vencido: 0,
      cargos: [],
    });
  }

  let deudaTotal = 0;
  let deudaVencida = 0;
  const cargosPendientesOpciones: CargoPendienteOpcion[] = [];

  for (const c of cargosRaw ?? []) {
    const clubNombre = (c.clubs as unknown as { name: string } | null)?.name ?? "Club";
    const est = estadoCargo(
      Number(c.monto),
      c.fecha_vencimiento,
      lateFee,
      aprobadoPorCargo.get(c.id) ?? 0,
      c.status === "anulado"
    );

    const cargoUI: CargoClubUI = {
      id: c.id,
      clubId: c.club_id,
      clubNombre,
      torneo: (c.competitions as unknown as { name: string } | null)?.name ?? null,
      tipo: c.tipo,
      descripcion: c.descripcion,
      vencimiento: c.fecha_vencimiento,
      montoOriginal: Number(c.monto),
      recargo: est.recargo,
      pagado: est.pagado,
      saldo: est.saldo,
      estado: est.estado,
      anuladoMotivo: c.anulado_motivo,
      createdAt: c.created_at,
    };

    const cuenta: ResumenClubCuenta = cuentasMap.get(c.club_id) ?? {
      clubId: c.club_id,
      clubNombre,
      totalCargado: 0,
      totalPagado: 0,
      saldo: 0,
      vencido: 0,
      cargos: [],
    };
    cuenta.cargos.push(cargoUI);
    if (est.estado !== "anulado") {
      cuenta.totalCargado = redondear(cuenta.totalCargado + est.total);
      cuenta.totalPagado = redondear(cuenta.totalPagado + est.pagado);
      cuenta.saldo = redondear(cuenta.saldo + est.saldo);
      deudaTotal = redondear(deudaTotal + est.saldo);
      if (est.estado === "vencido") {
        cuenta.vencido = redondear(cuenta.vencido + est.saldo);
        deudaVencida = redondear(deudaVencida + est.saldo);
      }
      if (est.saldo > 0) {
        cargosPendientesOpciones.push({
          id: c.id,
          clubId: c.club_id,
          descripcion: c.descripcion,
          saldo: est.saldo,
        });
      }
    }
    cuentasMap.set(c.club_id, cuenta);
  }

  const cuentasClubes = Array.from(cuentasMap.values()).sort(
    (a, b) => b.saldo - a.saldo || a.clubNombre.localeCompare(b.clubNombre)
  );

  // KPIs de Caja Real (Ingresos históricos aprobados - Gastos históricos vigentes)
  const gastosVigentes = (gastosRaw ?? []).filter((g) => !g.anulado_at);
  const totalIngresos = pagosAprobados.reduce((s, p) => s + Number(p.monto), 0);
  const totalGastos = gastosVigentes.reduce((s, g) => s + Number(g.monto), 0);
  const saldoNetoCaja = redondear(totalIngresos - totalGastos);

  const ingresosEfectivo = redondear(
    pagosAprobados
      .filter((p) => p.metodo === "efectivo")
      .reduce((s, p) => s + Number(p.monto), 0)
  );
  const ingresosBanco = redondear(
    pagosAprobados
      .filter((p) => p.metodo !== "efectivo")
      .reduce((s, p) => s + Number(p.monto), 0)
  );

  const inicioMes = new Date();
  inicioMes.setDate(1);
  inicioMes.setHours(0, 0, 0, 0);

  const recaudadoMes = redondear(
    pagosAprobados
      .filter((p) => new Date(p.resuelto_at ?? p.created_at) >= inicioMes)
      .reduce((s, p) => s + Number(p.monto), 0)
  );
  const gastosMes = redondear(
    gastosVigentes
      .filter((g) => new Date(g.fecha + "T12:00:00") >= inicioMes)
      .reduce((s, g) => s + Number(g.monto), 0)
  );

  // Libro Diario unificado (pagos aprobados/anulados + gastos vigentes/anulados)
  const libroIngresos: MovimientoLibroUI[] = (pagosRaw ?? [])
    .filter((p) => p.status === "aprobado" || p.status === "anulado")
    .map((p) => {
      const rec = p as Record<string, unknown>;
      return {
        id: p.id,
        tipoMovimiento: "ingreso",
        fecha: p.resuelto_at ?? p.created_at,
        titulo:
          (p.treasury_charges as unknown as { descripcion: string } | null)?.descripcion ??
          "Cobro a club",
        subtitulo: "Pago acreditado",
        clubNombre: (p.clubs as unknown as { name: string } | null)?.name ?? "—",
        monto: Number(p.monto),
        metodo: p.metodo,
        origenCobro: ((rec.origen_cobro as OrigenCobro | null) ?? "club_comprobante"),
        observacion: (rec.observacion as string | null) ?? null,
        recibo: p.receipt_number,
        comprobantePath: p.comprobante_path,
        anulado: p.status === "anulado",
        anuladoMotivo: p.anulado_motivo,
      };
    });

  const libroGastos: MovimientoLibroUI[] = (gastosRaw ?? []).map((g) => ({
    id: g.id,
    tipoMovimiento: "egreso",
    fecha: g.fecha + "T12:00:00",
    titulo: g.concepto,
    subtitulo: CATEGORIA_GASTO_UI[g.categoria] ?? g.categoria,
    clubNombre: (g.clubs as unknown as { name: string } | null)?.name ?? null,
    monto: Number(g.monto),
    metodo: null,
    origenCobro: null,
    observacion: null,
    recibo: null,
    comprobantePath: g.comprobante_path,
    anulado: Boolean(g.anulado_at),
    anuladoMotivo: g.anulado_motivo,
  }));

  const libroDiario = [...libroIngresos, ...libroGastos].sort(
    (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
  );

  // Balance últimos 6 meses y Cierres
  const ahora = new Date();
  const ingresosPorMes = new Map<string, number>();
  for (const p of pagosAprobados) {
    const k = claveMes(new Date(p.resuelto_at ?? p.created_at));
    ingresosPorMes.set(k, (ingresosPorMes.get(k) ?? 0) + Number(p.monto));
  }
  const gastosPorMes = new Map<string, number>();
  for (const g of gastosVigentes) {
    const k = claveMes(new Date(g.fecha + "T12:00:00"));
    gastosPorMes.set(k, (gastosPorMes.get(k) ?? 0) + Number(g.monto));
  }

  const cierrePorClave = new Map<string, { cerrado: boolean; detalle: string | null }>();
  for (const ci of cierresRaw ?? []) {
    const k = `${ci.anio}-${String(ci.mes).padStart(2, "0")}`;
    const cerrado = !ci.reabierto_at;
    cierrePorClave.set(k, {
      cerrado,
      detalle: cerrado
        ? `Cerrado el ${new Date(ci.cerrado_at).toLocaleDateString("es-AR")}`
        : `Reabierto (${ci.reapertura_motivo ?? "sin motivo"})`,
    });
  }

  const balanceMensual: FilaBalanceMensual[] = [];
  const mesesCierre: MesCierre[] = [];
  for (let i = 0; i < 6; i++) {
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - i, 1);
    const k = claveMes(d);
    const ing = redondear(ingresosPorMes.get(k) ?? 0);
    const gas = redondear(gastosPorMes.get(k) ?? 0);
    const etiqueta = `${MESES_ES[d.getMonth()]} ${d.getFullYear()}`;
    balanceMensual.push({ clave: k, etiqueta, ingresos: ing, gastos: gas, neto: redondear(ing - gas) });

    const ci = cierrePorClave.get(k);
    mesesCierre.push({
      anio: d.getFullYear(),
      mes: d.getMonth() + 1,
      etiqueta: etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1),
      cerrado: ci?.cerrado ?? false,
      detalle: ci?.detalle ?? null,
    });
  }

  const pestanaInicial: PestanaTesoreria =
    tab === "clubes" || tab === "libro" || tab === "cierres" ? tab : "caja";

  return (
    <CentroTesoreriaUnificado
      pestanaInicial={pestanaInicial}
      esAdmin={esAdmin}
      kpis={{
        saldoNetoCaja,
        ingresosEfectivo,
        ingresosBanco,
        recaudadoMes,
        gastosMes,
        deudaTotal,
        deudaVencida,
        pendientesCount: pagosPendientes.length,
      }}
      clubes={clubes}
      torneos={torneos}
      pagosPendientes={pagosPendientes}
      cargosPendientesOpciones={cargosPendientesOpciones}
      cuentasClubes={cuentasClubes}
      libroDiario={libroDiario}
      balanceMensual={balanceMensual}
      mesesCierre={mesesCierre}
      settings={settings}
    />
  );
}
