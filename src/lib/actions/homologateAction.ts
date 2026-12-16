"use server";

import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { createLfsAdminClient } from "@/lib/infrastructure/supabase/admin";
import {
  recalcularPosicionesTorneoAction,
  revalidarRutasPartidoYPosiciones,
} from "@/lib/actions/liveMatchActions";
import type { SetVoley } from "@/lib/core/rules/voleyRules";

export interface HomologateMatchParams {
  matchId: string;
  passwordInput: string;
  finalSheetData: Record<string, unknown>;
  homeScore: number;
  awayScore: number;
  status?: "jugado" | "wo" | "suspendido";
  adminSignature?: string | null;
  adminNotes?: string;
  /** Permite re-homologar un partido ya cerrado (recálculo idempotente sin duplicar puntos). */
  allowRehomologation?: boolean;
}

export interface ClosedByAuditBlock {
  role: "admin";
  user_id: string;
  email: string;
  timestamp: string;
  method: "admin_override";
  recovery_method: "admin_override_recovery";
  seal: string;
  admin_signature: string | null;
  notes: string;
}

async function subirFirmaAdminSiEsBase64(
  admin: ReturnType<typeof createLfsAdminClient>,
  matchId: string,
  firma?: string | null
): Promise<string | null> {
  if (!firma || !firma.trim()) return null;
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(firma.trim());
  if (!match) return firma.trim();

  try {
    const ext = match[1].toLowerCase() === "jpg" ? "jpeg" : match[1].toLowerCase();
    const buffer = Buffer.from(match[2], "base64");
    const filePath = `firmas/${matchId}/admin_homologacion_${Date.now()}.png`;

    for (const bucket of ["match-signatures", "firmas-planillas"] as const) {
      const { error } = await admin.storage.from(bucket).upload(filePath, buffer, {
        contentType: `image/${ext}`,
        upsert: true,
      });
      if (!error) {
        if (bucket === "match-signatures") {
          const { data } = admin.storage.from(bucket).getPublicUrl(filePath);
          if (data?.publicUrl) return data.publicUrl;
        }
        return firma.trim();
      }
    }
  } catch {
    // Fallback a dataUrl directo
  }
  return firma.trim();
}

/**
 * Server Action Atómica para Homologación y Cierre Administrativo Override (Modo Secretaría FVF).
 * 1. Verifica sesión activa y rol `admin` en `profiles`.
 * 2. Reautentica estrictamente la contraseña del administrador contra Supabase Auth.
 * 3. Inyecta el bloque forense `closed_by` en `sheet_data` y registra auditoría en `audit_logs`.
 * 4. Dispara el recálculo atómico e idempotente de posiciones aisladas por `(competition_id, rama, category_id)`.
 */
export async function homologateMatchSheetAction(
  params: HomologateMatchParams
): Promise<{ success: boolean; error?: string; actaUrl?: string }> {
  const {
    matchId,
    passwordInput,
    finalSheetData,
    homeScore,
    awayScore,
    status = "jugado",
    adminSignature,
    adminNotes,
    allowRehomologation = true,
  } = params;

  if (!matchId) return { success: false, error: "ID de partido no provisto." };
  if (!passwordInput || !passwordInput.trim()) {
    return { success: false, error: "Debe ingresar la contraseña de confirmación." };
  }

  try {
    const supabase = await createLfsServerClient();

    // 1. Verificar sesión activa de usuario
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user || !user.email) {
      return { success: false, error: "Sesión no encontrada o no autorizada." };
    }

    const admin = createLfsAdminClient();

    // 2. Verificar rol estricto en la tabla profiles (debe ser admin)
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("role, full_name")
      .eq("id", user.id)
      .single();

    if (profileError || profile?.role !== "admin") {
      return {
        success: false,
        error: "Acceso denegado: se requieren permisos de Administrador.",
      };
    }

    // 3. Reautenticación estricta de credenciales contra Supabase Auth
    const { error: reauthError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: passwordInput,
    });
    if (reauthError) {
      return { success: false, error: "Contraseña de Administrador incorrecta." };
    }

    // Leer estado previo del partido para auditoría forense y competition_id
    const { data: matchRow, error: matchErr } = await admin
      .from("matches")
      .select("id, competition_id, home_team_id, away_team_id, status, home_score, away_score, sheet_data")
      .eq("id", matchId)
      .single();

    if (matchErr || !matchRow) {
      return { success: false, error: "No se encontró el partido a homologar." };
    }

    const prevSheetData =
      matchRow.sheet_data && typeof matchRow.sheet_data === "object" && !Array.isArray(matchRow.sheet_data)
        ? (matchRow.sheet_data as Record<string, unknown>)
        : {};

    if (!allowRehomologation && prevSheetData.closed_by) {
      return {
        success: false,
        error: "El partido ya fue homologado previamente por la mesa de control.",
      };
    }

    const ahoraIso = new Date().toISOString();
    const adminSigPersistida = await subirFirmaAdminSiEsBase64(admin, matchId, adminSignature);

    // 4. Construcción del bloque forense de cierre administrativo (`closed_by`)
    const closedByBlock: ClosedByAuditBlock = {
      role: "admin",
      user_id: user.id,
      email: user.email,
      timestamp: ahoraIso,
      method: "admin_override",
      recovery_method: "admin_override_recovery",
      seal: "HOMOLOGACIÓN OFICIAL FVF - RESOLUCIÓN ADMINISTRATIVA",
      admin_signature: adminSigPersistida,
      notes:
        adminNotes?.trim() || "Cierre y homologación administrativa de acta de juego",
    };

    const updatedSheetData: Record<string, unknown> = {
      ...prevSheetData,
      ...finalSheetData,
      submittedAt: ahoraIso,
      finalizadoAt: finalSheetData.finalizadoAt ?? ahoraIso,
      pendienteCierreFinal: false,
      closed_by: closedByBlock,
    };

    const esSuspendido = status === "suspendido";
    const statusDb = status === "wo" ? "wo" : esSuspendido ? "suspendido" : "jugado";
    const sheetStatus = esSuspendido ? "suspended" : "submitted";

    const matchPatch: Record<string, unknown> = {
      home_score: homeScore,
      away_score: awayScore,
      sheet_data: updatedSheetData,
      status: statusDb,
      live_status: esSuspendido ? "entretiempo" : "finalizado",
      result_confirmed: !esSuspendido,
      motivo_estado: closedByBlock.notes.slice(0, 500),
    };

    const { error: updateErrWithSheetStatus } = await admin
      .from("matches")
      .update({ ...matchPatch, sheet_status: sheetStatus })
      .eq("id", matchId);

    if (updateErrWithSheetStatus) {
      const { error: updateErrBase } = await admin
        .from("matches")
        .update(matchPatch)
        .eq("id", matchId);
      if (updateErrBase) {
        return { success: false, error: updateErrBase.message };
      }
    }

    // 5. Sincronizar sets normalizados en match_sets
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
          const fin = Boolean(s.finalizado ?? !esSuspendido);
          return {
            match_id: matchId,
            set_number: numero,
            home_points: h,
            away_points: a,
            winner_team_id: fin
              ? h > a
                ? matchRow.home_team_id
                : a > h
                  ? matchRow.away_team_id
                  : null
              : null,
            finalizado: fin,
            iniciado_at: s.iniciadoAt ?? ahoraIso,
            finalizado_at: fin ? (s.finalizadoAt ?? ahoraIso) : null,
            updated_at: ahoraIso,
          };
        });
        await admin.from("match_sets").upsert(filasSets, { onConflict: "match_id,set_number" });
      } catch {
        // tolerante
      }
    }

    // 6. Sincronizar match_sheets como aprobada y sellada
    try {
      const { data: sheetRow } = await admin
        .from("match_sheets")
        .select("id")
        .eq("match_id", matchId)
        .maybeSingle();

      const obsTexto =
        typeof finalSheetData.observations === "string"
          ? finalSheetData.observations
          : typeof finalSheetData.observaciones === "string"
            ? finalSheetData.observaciones
            : closedByBlock.notes;

      const sheetPatch: Record<string, unknown> = {
        status: esSuspendido ? "en_carga" : "aprobada",
        observaciones: obsTexto || closedByBlock.notes,
        cerrada_por: user.id,
        cerrada_at: ahoraIso,
        ...(finalSheetData.firmas && typeof finalSheetData.firmas === "object"
          ? { firmas: finalSheetData.firmas }
          : {}),
      };

      if (sheetRow?.id) {
        await admin.from("match_sheets").update(sheetPatch).eq("id", sheetRow.id);
      } else {
        await admin.from("match_sheets").insert({ match_id: matchId, ...sheetPatch });
      }
    } catch {
      // tolerante
    }

    // 7. Registro forense en audit_logs
    try {
      await admin.from("audit_logs").insert({
        user_id: user.id,
        action: "planilla_homologacion_admin",
        module: "planillas",
        old_data: {
          match_id: matchId,
          status: matchRow.status,
          home_score: matchRow.home_score,
          away_score: matchRow.away_score,
        },
        new_data: {
          match_id: matchId,
          status: statusDb,
          home_score: homeScore,
          away_score: awayScore,
          closed_by: closedByBlock,
        },
      });
    } catch {
      // auditoría best-effort
    }

    // 8. Recálculo inmediato e idempotente de la tabla de posiciones del torneo
    if (!esSuspendido) {
      await recalcularPosicionesTorneoAction(matchRow.competition_id);
    }

    // 9. Purga atómica de la caché de Next.js App Router
    await revalidarRutasPartidoYPosiciones(matchId, matchRow.competition_id);

    return { success: true, actaUrl: `/planilla-oficial/${matchId}` };
  } catch (e) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Error inesperado durante la homologación.",
    };
  }
}
