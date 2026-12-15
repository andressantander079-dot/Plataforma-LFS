import { redirect } from "next/navigation";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { estadoCargo, redondear, type OrigenCobro } from "@/lib/core/tesoreria/money";
import {
  EstadoCuentaClub,
  type CargoClubFinanzasUI,
  type PagoClubFinanzasUI,
} from "@/components/tesoreria/EstadoCuentaClub";

/**
 * FINANZAS DEL CLUB — FVF
 * Estado de cuenta claro con datos bancarios oficiales (Alias/CBU),
 * pestaña "Por pagar" (con InputPesosAr) y "Pagados y Recibos".
 */
export default async function ClubFinanzas() {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("club_id")
    .eq("id", user.id)
    .single();
  if (!profile?.club_id) redirect("/club/dashboard");

  const [{ data: settingsRaw }, { data: cargos }, { data: pagos }] = await Promise.all([
    supabase.from("treasury_settings").select("*").eq("id", 1).single(),
    supabase
      .from("treasury_charges")
      .select("*, competitions(name)")
      .eq("club_id", profile.club_id)
      .order("created_at", { ascending: false }),
    supabase
      .from("treasury_payments")
      .select("*, treasury_charges(descripcion)")
      .eq("club_id", profile.club_id)
      .order("created_at", { ascending: false }),
  ]);

  const settings = (settingsRaw ?? {}) as Record<string, unknown>;
  const lateFee = Number(settings.late_fee_percent ?? 0);

  const aprobadoPorCargo = new Map<string, number>();
  for (const p of (pagos ?? []).filter((p) => p.status === "aprobado")) {
    aprobadoPorCargo.set(p.charge_id, (aprobadoPorCargo.get(p.charge_id) ?? 0) + Number(p.monto));
  }
  const hayPendientePorCargo = new Set(
    (pagos ?? []).filter((p) => p.status === "pendiente").map((p) => p.charge_id)
  );

  const cargosPendientes: CargoClubFinanzasUI[] = [];
  let deudaTotal = 0;
  let deudaVencida = 0;

  for (const c of cargos ?? []) {
    const est = estadoCargo(
      Number(c.monto),
      c.fecha_vencimiento,
      lateFee,
      aprobadoPorCargo.get(c.id) ?? 0,
      c.status === "anulado"
    );
    deudaTotal = redondear(deudaTotal + est.saldo);
    if (est.estado === "vencido") deudaVencida = redondear(deudaVencida + est.saldo);

    if (est.estado !== "pagado" && est.estado !== "anulado") {
      cargosPendientes.push({
        id: c.id,
        descripcion: c.descripcion,
        tipo: c.tipo,
        torneo: (c.competitions as unknown as { name: string } | null)?.name ?? null,
        vencimiento: c.fecha_vencimiento,
        conPagoPendiente: hayPendientePorCargo.has(c.id),
        saldo: est.saldo,
        pagado: est.pagado,
        recargo: est.recargo,
        estado: est.estado,
      });
    }
  }

  const anioActual = new Date().getFullYear();
  const pagadoAnio = redondear(
    (pagos ?? [])
      .filter(
        (p) =>
          p.status === "aprobado" &&
          new Date(p.resuelto_at ?? p.created_at).getFullYear() === anioActual
      )
      .reduce((s, p) => s + Number(p.monto), 0)
  );

  const pagosHistorial: PagoClubFinanzasUI[] = (pagos ?? []).map((p) => {
    const rec = p as Record<string, unknown>;
    return {
      id: p.id,
      descripcionCargo:
        (p.treasury_charges as unknown as { descripcion: string } | null)?.descripcion ?? "Cargo",
      monto: Number(p.monto),
      metodo: p.metodo,
      status: p.status,
      receiptNumber: p.receipt_number,
      rechazoMotivo: p.rechazo_motivo,
      origenCobro: (rec.origen_cobro as OrigenCobro | null) ?? null,
      observacion: (rec.observacion as string | null) ?? null,
      createdAt: p.created_at,
    };
  });

  return (
    <EstadoCuentaClub
      deudaTotal={deudaTotal}
      deudaVencida={deudaVencida}
      pagadoAnio={pagadoAnio}
      datosBancarios={{
        alias: (settings.bank_alias as string | null) ?? null,
        cbu: (settings.bank_cbu as string | null) ?? null,
        banco: (settings.bank_name as string | null) ?? null,
        titular:
          (settings.bank_holder as string | null) ??
          (settings.league_legal_name as string | null) ??
          "Federación de Voleibol Fueguina",
      }}
      cargosPendientes={cargosPendientes}
      pagosHistorial={pagosHistorial}
    />
  );
}
