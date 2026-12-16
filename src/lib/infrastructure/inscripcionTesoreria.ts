import { createLfsAdminClient } from "@/lib/infrastructure/supabase/admin";
import { estadoCargo, formatoPesos, redondear } from "@/lib/core/tesoreria/money";

export type MetodoPagoInscripcion = "transferencia" | "efectivo" | "deposito";
export type OrigenCobroInscripcion =
  | "club_comprobante"
  | "caja_presencial"
  | "conciliacion_bancaria";

export interface RegistrarMovimientoInscripcionParams {
  admin?: ReturnType<typeof createLfsAdminClient>;
  operatorUserId: string;
  playerId: string;
  clubId: string;
  playerNombreCompleto: string;
  categoriaNombre: string;
  arancel: number;
  montoCobrarAhora: number;
  metodo?: MetodoPagoInscripcion;
  origenCobro?: OrigenCobroInscripcion;
  fechaVencimiento?: string | null;
  observacion?: string | null;
  comprobanteDocPath?: string | null;
}

export interface RegistrarMovimientoInscripcionResult {
  ok: boolean;
  error?: string;
  chargeId?: string;
  receiptNumber?: string | null;
  totalCargo?: number;
  pagadoTotal?: number;
  saldoRestante?: number;
}

/**
 * Crea (si no existe) el cargo en Tesorería por inscripción del jugador (`inscripcion_jugador`)
 * y registra opcionalmente un cobro aprobado con número de recibo oficial.
 * Soporta múltiples pagos parciales (ej. 2 cuotas) manteniendo el saldo pendiente actualizado.
 */
export async function registrarMovimientoInscripcionJugador(
  params: RegistrarMovimientoInscripcionParams
): Promise<RegistrarMovimientoInscripcionResult> {
  const admin = params.admin ?? createLfsAdminClient();
  const montoCobrarAhora = Math.max(0, redondear(params.montoCobrarAhora));
  const arancel = Math.max(0, redondear(params.arancel));
  const metodo: MetodoPagoInscripcion = params.metodo ?? "transferencia";
  const origenCobro: OrigenCobroInscripcion = params.origenCobro ?? "club_comprobante";

  // 1. Verificar mes abierto solo si se registra ingreso de dinero ahora
  if (montoCobrarAhora > 0) {
    const hoy = new Date();
    const { data: cierre } = await admin
      .from("treasury_cierres")
      .select("anio, mes, reabierto_at")
      .eq("anio", hoy.getFullYear())
      .eq("mes", hoy.getMonth() + 1)
      .maybeSingle();
    if (cierre && !cierre.reabierto_at) {
      return {
        ok: false,
        error: "El mes actual está cerrado en Tesorería. Pedile al administrador que lo reabra.",
      };
    }
  }

  // 2. Buscar cargo activo existente para este jugador
  const { data: cargoExistente, error: buscaCargoErr } = await admin
    .from("treasury_charges")
    .select("id, monto, fecha_vencimiento, status")
    .eq("player_id", params.playerId)
    .eq("tipo", "inscripcion_jugador")
    .neq("status", "anulado")
    .maybeSingle();

  if (buscaCargoErr) {
    if (/player_id/i.test(buscaCargoErr.message ?? "")) {
      return {
        ok: false,
        error:
          "Falta ejecutar el script supabase_inscripcion_jugadores_tesoreria.sql en Supabase para vincular trámites con Tesorería.",
      };
    }
    return { ok: false, error: `Error al consultar cargo en Tesorería: ${buscaCargoErr.message}` };
  }

  let chargeId: string;
  let montoTotalCargo: number;
  let fechaVencCargo: string | null = params.fechaVencimiento?.trim() || null;

  if (!cargoExistente) {
    montoTotalCargo = redondear(Math.max(arancel, montoCobrarAhora));
    if (montoTotalCargo <= 0) {
      return {
        ok: true,
        totalCargo: 0,
        pagadoTotal: 0,
        saldoRestante: 0,
        receiptNumber: null,
      };
    }

    const descripcion = `Inscripción Jugador: ${params.playerNombreCompleto}${
      params.categoriaNombre ? ` (${params.categoriaNombre})` : ""
    }`;

    const { data: cargoCreado, error: errCrear } = await admin
      .from("treasury_charges")
      .insert({
        club_id: params.clubId,
        player_id: params.playerId,
        tipo: "inscripcion_jugador",
        descripcion,
        monto: montoTotalCargo,
        fecha_vencimiento: fechaVencCargo,
        creado_por: params.operatorUserId,
      })
      .select("id, monto, fecha_vencimiento")
      .single();

    if (errCrear || !cargoCreado) {
      if (
        /inscripcion_jugador|treasury_charges_tipo_check|player_id/i.test(errCrear?.message ?? "")
      ) {
        return {
          ok: false,
          error:
            "Falta ejecutar el script supabase_inscripcion_jugadores_tesoreria.sql en Supabase antes de generar cargos de inscripción.",
        };
      }
      return {
        ok: false,
        error: `No se pudo generar el cargo en Tesorería: ${errCrear?.message ?? "error"}`,
      };
    }

    chargeId = cargoCreado.id as string;
    montoTotalCargo = Number(cargoCreado.monto);
    fechaVencCargo = (cargoCreado.fecha_vencimiento as string | null) ?? null;

    await admin
      .from("players")
      .update({ inscripcion_charge_id: chargeId })
      .eq("id", params.playerId);
  } else {
    chargeId = cargoExistente.id as string;
    montoTotalCargo = Number(cargoExistente.monto);
    fechaVencCargo = (cargoExistente.fecha_vencimiento as string | null) ?? null;
  }

  // 3. Calcular lo pagado previamente aprobado
  const { data: pagosPrevios } = await admin
    .from("treasury_payments")
    .select("monto")
    .eq("charge_id", chargeId)
    .eq("status", "aprobado");
  const pagadoPrevio = redondear(
    (pagosPrevios ?? []).reduce((acc, p) => acc + Number(p.monto ?? 0), 0)
  );

  const { data: settings } = await admin
    .from("treasury_settings")
    .select("late_fee_percent")
    .eq("id", 1)
    .maybeSingle();
  const lateFee = Number(settings?.late_fee_percent ?? 0);

  const estadoAntes = estadoCargo(montoTotalCargo, fechaVencCargo, lateFee, pagadoPrevio, false);

  if (montoCobrarAhora > estadoAntes.saldo) {
    return {
      ok: false,
      error: `El cobro ingresado (${formatoPesos(montoCobrarAhora)}) supera el saldo pendiente actual (${formatoPesos(estadoAntes.saldo)}).`,
    };
  }

  let receiptNumber: string | null = null;

  // 4. Registrar pago aprobado si corresponde
  if (montoCobrarAhora > 0) {
    let comprobanteTesoreriaPath: string | null = null;
    if (params.comprobanteDocPath) {
      try {
        const { data: archivoBlob, error: errDown } = await admin.storage
          .from("documentos-jugadores")
          .download(params.comprobanteDocPath);
        if (!errDown && archivoBlob) {
          const ext = params.comprobanteDocPath.split(".").pop()?.toLowerCase() || "jpg";
          const destino = `${params.clubId}/inscripcion-${params.playerId}-${Date.now()}.${ext}`;
          const { error: errUp } = await admin.storage
            .from("comprobantes-tesoreria")
            .upload(destino, archivoBlob, {
              contentType: archivoBlob.type || "application/octet-stream",
              upsert: false,
            });
          if (!errUp) {
            comprobanteTesoreriaPath = destino;
          }
        }
      } catch {
        // Mejor esfuerzo: si no se pudo clonar el adjunto de respaldo, el cobro igual se registra
      }
    }

    const anio = new Date().getFullYear();
    const { data: numeroRecibo, error: errorRecibo } = await admin.rpc("asignar_numero_recibo", {
      p_anio: anio,
    });
    if (errorRecibo || !numeroRecibo) {
      return {
        ok: false,
        error: "No se pudo emitir el número de recibo oficial en Tesorería.",
      };
    }

    receiptNumber = String(numeroRecibo);
    const basePayment = {
      charge_id: chargeId,
      club_id: params.clubId,
      monto: montoCobrarAhora,
      metodo,
      comprobante_path: comprobanteTesoreriaPath,
      status: "aprobado",
      receipt_number: receiptNumber,
      resuelto_por: params.operatorUserId,
      resuelto_at: new Date().toISOString(),
    };

    let { error: errPago } = await admin.from("treasury_payments").insert({
      ...basePayment,
      origen_cobro: origenCobro,
      observacion:
        params.observacion?.trim() ||
        `Cobro de inscripción registrado desde Trámites (${params.playerNombreCompleto}).`,
    });

    if (errPago && /column .* does not exist/i.test(errPago.message ?? "")) {
      const retry = await admin.from("treasury_payments").insert(basePayment);
      errPago = retry.error;
    }

    if (errPago) {
      return { ok: false, error: `No se pudo registrar el cobro: ${errPago.message}` };
    }
  }

  // 5. Recalcular estado final del cargo
  const pagadoTotal = redondear(pagadoPrevio + montoCobrarAhora);
  const estadoDespues = estadoCargo(montoTotalCargo, fechaVencCargo, lateFee, pagadoTotal, false);
  const nuevoStatus =
    estadoDespues.estado === "pagado" ? "pagado" : pagadoTotal > 0 ? "parcial" : "pendiente";

  await admin.from("treasury_charges").update({ status: nuevoStatus }).eq("id", chargeId);

  return {
    ok: true,
    chargeId,
    receiptNumber,
    totalCargo: montoTotalCargo,
    pagadoTotal,
    saldoRestante: estadoDespues.saldo,
  };
}
