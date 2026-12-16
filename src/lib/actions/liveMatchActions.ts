"use server";

import { revalidatePath } from "next/cache";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { createLfsAdminClient } from "@/lib/infrastructure/supabase/admin";
import type { SetVoley } from "@/lib/core/rules/voleyRules";

export type EstadoCierreLive = "jugado" | "finalizado" | "wo" | "suspendido";

function normalizarEstadoDb(status: EstadoCierreLive): "jugado" | "wo" | "suspendido" {
  if (status === "suspendido") return "suspendido";
  if (status === "wo") return "wo";
  return "jugado";
}

function esObjeto(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

/**
 * Purga atómica de todas las rutas públicas y privadas que muestran resultados,
 * posiciones, designaciones, clubes y planillas oficiales.
 */
export async function revalidarRutasPartidoYPosiciones(
  matchId: string,
  competitionId?: string | null
) {
  revalidatePath("/");
  revalidatePath("/fixture");
  revalidatePath("/posiciones");
  revalidatePath("/en-vivo");
  revalidatePath(`/en-vivo/${matchId}`);
  revalidatePath(`/resultados/${matchId}`);
  revalidatePath(`/planilla-oficial/${matchId}`);
  revalidatePath(`/arbitro/planillas/${matchId}`);
  revalidatePath(`/admin/planillas/${matchId}`);
  revalidatePath(`/club/partidos/${matchId}`);
  revalidatePath("/club/partidos");
  revalidatePath("/admin/designaciones");
  revalidatePath("/admin/competencias");
  if (competitionId) {
    revalidatePath(`/admin/competencias/${competitionId}`);
  }
}

/**
 * Dispara la RPC idempotente `recalcular_posiciones_torneo` aislada estrictamente
 * por (competition_id, rama, category_id). Tolerante si el entorno aún no corrió el SQL.
 */
export async function recalcularPosicionesTorneoAction(
  competitionId: string | null | undefined
): Promise<{ ok: boolean; filasActualizadas?: number }> {
  if (!competitionId) return { ok: false };
  try {
    const admin = createLfsAdminClient();
    const { data, error } = await admin.rpc("recalcular_posiciones_torneo", {
      p_competition_id: competitionId,
    });
    if (error) return { ok: false };
    return { ok: true, filasActualizadas: Number(data ?? 0) };
  } catch {
    return { ok: false };
  }
}

async function verificarAutorizacionCierre(matchId: string): Promise<
  | {
      ok: true;
      userId: string;
      esAdmin: boolean;
      competitionId: string | null;
      homeTeamId: string;
      awayTeamId: string;
    }
  | { ok: false; error: string }
> {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "No hay una sesión activa." };

  const admin = createLfsAdminClient();
  const [{ data: profile }, { data: match }, { data: oficial }] = await Promise.all([
    admin.from("profiles").select("role").eq("id", user.id).single(),
    admin
      .from("matches")
      .select("id, competition_id, referee_id, home_team_id, away_team_id")
      .eq("id", matchId)
      .single(),
    admin
      .from("match_officials")
      .select("id")
      .eq("match_id", matchId)
      .eq("user_id", user.id)
      .eq("designacion_estado", "aceptada")
      .maybeSingle(),
  ]);

  if (!match) return { ok: false, error: "No se encontró el partido solicitado." };

  const esAdmin = profile?.role === "admin";
  const autorizado = esAdmin || match.referee_id === user.id || Boolean(oficial?.id);
  if (!autorizado) {
    return {
      ok: false,
      error: "Solo el cuerpo arbitral designado o Administración pueden cerrar esta planilla.",
    };
  }

  return {
    ok: true,
    userId: user.id,
    esAdmin,
    competitionId: match.competition_id ?? null,
    homeTeamId: match.home_team_id,
    awayTeamId: match.away_team_id,
  };
}

/**
 * Action invocada por el Árbitro / Planillero al enviar el cierre normal, W.O. o suspensión.
 * Impacto inmediato: guarda marcador, sets, `sheet_data`, marca `result_confirmed = true`
 * (en cierre normal o W.O.) y recalcula de forma atómica e idempotente la tabla de posiciones
 * aislada por `(competition_id, rama, category_id)`.
 */
export async function finishLiveMatchAction(
  matchId: string,
  finalSheetData: Record<string, unknown>,
  homeScore: number,
  awayScore: number,
  status: EstadoCierreLive = "finalizado"
): Promise<{ success: boolean; error?: string; actaUrl?: string }> {
  if (!matchId) return { success: false, error: "ID de partido no válido." };

  try {
    const auth = await verificarAutorizacionCierre(matchId);
    if (!auth.ok) return { success: false, error: auth.error };

    const admin = createLfsAdminClient();
    const ahoraIso = new Date().toISOString();
    const statusDb = normalizarEstadoDb(status);
    const esSuspendido = statusDb === "suspendido";
    const sheetStatus = esSuspendido ? "suspended" : "submitted";

    const observaciones =
      typeof finalSheetData.observations === "string"
        ? finalSheetData.observations.trim()
        : typeof finalSheetData.observaciones === "string"
          ? finalSheetData.observaciones.trim()
          : "";

    const ausenteTeamId =
      typeof finalSheetData.ausenteTeamId === "string" && finalSheetData.ausenteTeamId
        ? finalSheetData.ausenteTeamId
        : null;

    const payloadMatch: Record<string, unknown> = {
      home_score: homeScore,
      away_score: awayScore,
      sheet_data: {
        ...finalSheetData,
        submittedAt: ahoraIso,
        finalizadoAt: finalSheetData.finalizadoAt ?? ahoraIso,
        pendienteCierreFinal: false,
      },
      status: statusDb,
      live_status: esSuspendido ? "entretiempo" : "finalizado",
      result_confirmed: !esSuspendido,
      motivo_estado: observaciones ? observaciones.slice(0, 500) : null,
      ...(ausenteTeamId ? { ausente_team_id: ausenteTeamId } : {}),
    };

    const { error: errWithSheetStatus } = await admin
      .from("matches")
      .update({ ...payloadMatch, sheet_status: sheetStatus })
      .eq("id", matchId);

    if (errWithSheetStatus) {
      // Fallback tolerante si la columna `sheet_status` todavía no fue migrada
      const { error: errBase } = await admin
        .from("matches")
        .update(payloadMatch)
        .eq("id", matchId);
      if (errBase) {
        return { success: false, error: errBase.message };
      }
    }

    // Sincronizar parciales en public.match_sets si vienen en finalSheetData
    const rawSets = Array.isArray(finalSheetData.sets)
      ? (finalSheetData.sets as SetVoley[])
      : Array.isArray(finalSheetData.sets_history)
        ? (finalSheetData.sets_history as SetVoley[])
        : [];

    if (rawSets.length > 0) {
      try {
        const filasSets = rawSets.map((s, idx) => {
          const numero = Number(s.numero ?? (s as unknown as { number?: number }).number ?? idx + 1);
          const h = Number(s.home ?? 0);
          const a = Number(s.away ?? 0);
          const fin = Boolean(s.finalizado ?? (s as unknown as { finished?: boolean }).finished ?? !esSuspendido);
          return {
            match_id: matchId,
            set_number: numero,
            home_points: h,
            away_points: a,
            winner_team_id: fin ? (h > a ? auth.homeTeamId : a > h ? auth.awayTeamId : null) : null,
            finalizado: fin,
            iniciado_at: s.iniciadoAt ?? ahoraIso,
            finalizado_at: fin ? (s.finalizadoAt ?? ahoraIso) : null,
            updated_at: ahoraIso,
          };
        });
        await admin.from("match_sets").upsert(filasSets, { onConflict: "match_id,set_number" });
      } catch {
        // tolerante si match_sets no existe aún
      }
    }

    // Sincronizar match_sheets
    try {
      const { data: sheetRow } = await admin
        .from("match_sheets")
        .select("id")
        .eq("match_id", matchId)
        .maybeSingle();

      const sheetPatch: Record<string, unknown> = {
        status: esSuspendido ? "en_carga" : "aprobada",
        observaciones: observaciones || null,
        cerrada_por: auth.userId,
        cerrada_at: ahoraIso,
      };
      if (esObjeto(finalSheetData.firmas)) {
        sheetPatch.firmas = finalSheetData.firmas;
      }

      if (sheetRow?.id) {
        await admin.from("match_sheets").update(sheetPatch).eq("id", sheetRow.id);
      } else {
        await admin.from("match_sheets").insert({ match_id: matchId, ...sheetPatch });
      }
    } catch {
      // tolerante
    }

    // Recálculo inmediato e idempotente de posiciones aisladas por (competition_id, rama, category_id)
    if (!esSuspendido) {
      await recalcularPosicionesTorneoAction(auth.competitionId);
    }

    await revalidarRutasPartidoYPosiciones(matchId, auth.competitionId);
    return { success: true, actaUrl: `/planilla-oficial/${matchId}` };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Error inesperado al cerrar la planilla.",
    };
  }
}

/**
 * Action invocada por Administración para forzar el cierre de partidos colgados
 * y actualizar inmediatamente la tabla de posiciones del torneo.
 */
export async function forceCloseLiveMatchAction(
  matchId: string
): Promise<{ success: boolean; error?: string }> {
  if (!matchId) return { success: false, error: "ID de partido no provisto." };

  const supabase = await createLfsServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { success: false, error: "No autorizado. Debe iniciar sesión como Administrador." };
  }

  const admin = createLfsAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profile?.role !== "admin") {
    return { success: false, error: "Acceso denegado: solo Administración puede forzar el cierre." };
  }

  const { data: match } = await admin
    .from("matches")
    .select("id, competition_id")
    .eq("id", matchId)
    .single();
  if (!match) return { success: false, error: "No se encontró el partido." };

  const basePatch = {
    status: "jugado",
    live_status: "finalizado",
    result_confirmed: true,
  };

  const { error: errWithStatus } = await admin
    .from("matches")
    .update({ ...basePatch, sheet_status: "submitted" })
    .eq("id", matchId);

  if (errWithStatus) {
    const { error: errBase } = await admin.from("matches").update(basePatch).eq("id", matchId);
    if (errBase) return { success: false, error: errBase.message };
  }

  await recalcularPosicionesTorneoAction(match.competition_id);
  await revalidarRutasPartidoYPosiciones(matchId, match.competition_id);

  return { success: true };
}
