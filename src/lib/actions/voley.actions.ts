"use server";

import { revalidatePath } from "next/cache";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { createLfsAdminClient } from "@/lib/infrastructure/supabase/admin";
import {
  ETIQUETA_SANCION_FIVB,
  MAX_DESTACADOS_PARTIDO,
  calcularDuracionMinutos,
  calcularEstadisticasPartidoVoley,
  evaluarCierreSetVoley,
  filtrarEstadisticasPorPermiso,
  generarSetsWalkoverVoley,
  partidoTieneGanador,
  type EventoPuntoVoley,
  type EstadisticasPartidoCompletas,
  type FirmasUnificadasPlanilla,
  type FormatoSets,
  type GanadorVoley,
  type JugadorCanchaVoley,
  type JugadorDestacadoPartido,
  type LadoEquipo,
  type OrigenPuntoVoley,
  type PerfilJugadorEstadistica,
  type RegistroSancionVoley,
  type SetVoley,
  type TipoSancionFivb,
} from "@/lib/core/rules/voleyRules";
import {
  recalcularPosicionesTorneoAction,
  revalidarRutasPartidoYPosiciones,
} from "@/lib/actions/liveMatchActions";
import {
  ETIQUETA_ROL,
  rutaFirma,
  validarFirmasDtPrePartido,
  validarFirmasFinalesVoley,
  type FirmaRegistro,
  type MapaFirmas,
  type RolFirma,
  type RolFirmaDt,
} from "@/lib/core/rules/firmasRules";
import { puntosFederativosPartido } from "@/lib/core/competencias/tabla";

/**
 * ACCIONES DE SERVIDOR — VOLEIBOL FVF (Planilla en Vivo + Estadísticas Privadas)
 * - Persiste sets, estado de rotación/líbero (sheet_data) y eventos de los 5 tipos de punto.
 * - Entrega estadísticas individuales por partido aplicando privacidad estricta de errores
 *   propios EN EL SERVIDOR (ningún club recibe por red los errores del equipo contrario).
 */

const MAPA_TIPO_EVENTO_DB: Record<OrigenPuntoVoley, string> = {
  saque_ace: "punto_saque",
  bloqueo: "punto_bloqueo",
  remate: "punto_remate",
  de_juego: "punto_juego",
  error_rival: "punto_error_rival",
};

const MAPA_DB_A_ORIGEN: Record<string, OrigenPuntoVoley> = {
  punto_saque: "saque_ace",
  punto_bloqueo: "bloqueo",
  punto_remate: "remate",
  punto_juego: "de_juego",
  punto_error_rival: "error_rival",
};

const TIPOS_EVENTO_PUNTO_DB = [
  "punto_saque",
  "punto_bloqueo",
  "punto_remate",
  "punto_juego",
  "punto_error_rival",
];

const MAPA_SANCION_A_DB: Record<TipoSancionFivb, string> = {
  amarilla: "tarjeta_amarilla",
  roja: "tarjeta_roja",
  expulsion_set: "expulsion_set",
  descalificacion: "descalificacion",
};

const MAPA_DB_A_SANCION: Record<string, TipoSancionFivb> = {
  tarjeta_amarilla: "amarilla",
  amarilla: "amarilla",
  tarjeta_roja: "roja",
  roja: "roja",
  expulsion_set: "expulsion_set",
  descalificacion: "descalificacion",
};

function revalidarRutasVoley(matchId: string) {
  revalidatePath(`/arbitro/planillas/${matchId}`);
  revalidatePath(`/admin/planillas/${matchId}`);
  revalidatePath(`/club/partidos/${matchId}`);
  revalidatePath(`/planilla-oficial/${matchId}`);
  revalidatePath(`/en-vivo/${matchId}`);
  revalidatePath("/en-vivo");
  revalidatePath("/");
  revalidatePath("/fixture");
  revalidatePath("/posiciones");
}

function esObjetoSimple(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function decodificarDataUrlImagen(
  dataUrl: string
): { buffer: Buffer; contentType: string } | null {
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  try {
    const ext = match[1].toLowerCase();
    const contentType = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
    const buffer = Buffer.from(match[2], "base64");
    if (!buffer || buffer.length === 0) return null;
    return { buffer, contentType };
  } catch {
    return null;
  }
}

const NOMBRE_ARCHIVO_FIRMA: Record<RolFirma, string> = {
  dt_local: "dt_local",
  dt_visitante: "dt_visitante",
  capitan_local: "capitan_local",
  capitan_visitante: "capitan_visitante",
  principal: "primer_arbitro",
  segundo_arbitro: "segundo_arbitro",
  planillero: "planillero",
};

function mapearFirmasAUnificado(firmas: MapaFirmas): FirmasUnificadasPlanilla {
  const valor = (r?: FirmaRegistro | null): string | null =>
    r?.firmo ? (r.dataUrl ?? r.path ?? null) : null;
  return {
    capHome: valor(firmas.capitan_local),
    capAway: valor(firmas.capitan_visitante),
    ref1: valor(firmas.principal),
    ref2: valor(firmas.segundo_arbitro),
    scorer: valor(firmas.planillero),
    dtHome: valor(firmas.dt_local),
    dtAway: valor(firmas.dt_visitante),
  };
}

async function persistirFirmaDigitalVoley(
  admin: ReturnType<typeof createLfsAdminClient>,
  matchId: string,
  rol: RolFirma,
  nombre: string,
  dataUrl: string
): Promise<{ ok: true; registro: FirmaRegistro } | { ok: false; error: string }> {
  const nombreLimpio = nombre.trim().slice(0, 100);
  if (!nombreLimpio) {
    return { ok: false, error: `Ingresá el nombre completo para ${ETIQUETA_ROL[rol]}.` };
  }

  const decodificada = decodificarDataUrlImagen(dataUrl);
  if (!decodificada) {
    return { ok: false, error: `La firma de ${ETIQUETA_ROL[rol]} llegó vacía o inválida.` };
  }
  if (decodificada.buffer.length > 500 * 1024) {
    return { ok: false, error: `La imagen de firma de ${ETIQUETA_ROL[rol]} es demasiado pesada.` };
  }

  const ahoraIso = new Date().toISOString();
  const pathPublico = `firmas/${matchId}/${NOMBRE_ARCHIVO_FIRMA[rol]}_${Date.now()}.png`;

  // 1) Intentar bucket `match-signatures` (URL pública directa)
  try {
    const { error: uploadPubErr } = await admin.storage
      .from("match-signatures")
      .upload(pathPublico, decodificada.buffer, {
        contentType: decodificada.contentType,
        upsert: true,
      });

    if (!uploadPubErr) {
      const { data: pubData } = admin.storage
        .from("match-signatures")
        .getPublicUrl(pathPublico);
      return {
        ok: true,
        registro: {
          path: pathPublico,
          nombre: nombreLimpio,
          firmo: true,
          firmadoAt: ahoraIso,
          dataUrl: pubData?.publicUrl ?? dataUrl,
        },
      };
    }
  } catch {
    // Fallback al bucket privado `firmas-planillas`
  }

  const path = rutaFirma(matchId, rol);

  try {
    const { error: uploadErr } = await admin.storage
      .from("firmas-planillas")
      .upload(path, decodificada.buffer, {
        contentType: decodificada.contentType,
        upsert: true,
      });

    if (!uploadErr) {
      return {
        ok: true,
        registro: {
          path,
          nombre: nombreLimpio,
          firmo: true,
          firmadoAt: ahoraIso,
        },
      };
    }
  } catch {
    // Fallback seguro si el bucket no está disponible en este entorno
  }

  return {
    ok: true,
    registro: {
      path: null,
      dataUrl: dataUrl.trim(),
      nombre: nombreLimpio,
      firmo: true,
      firmadoAt: ahoraIso,
    },
  };
}

async function leerEstadoFirmasVoley(
  admin: ReturnType<typeof createLfsAdminClient>,
  matchId: string
): Promise<{
  firmas: MapaFirmas;
  sheet: {
    id: string;
    status: string | null;
    cuerpo_tecnico: Record<string, unknown>;
    firmas: MapaFirmas;
  } | null;
  matchSheetData: Record<string, unknown>;
}> {
  const [{ data: sheetRow }, { data: matchRow }] = await Promise.all([
    admin
      .from("match_sheets")
      .select("id, status, cuerpo_tecnico, firmas")
      .eq("match_id", matchId)
      .maybeSingle(),
    admin.from("matches").select("sheet_data").eq("id", matchId).maybeSingle(),
  ]);

  const matchSheetData = esObjetoSimple(matchRow?.sheet_data)
    ? (matchRow.sheet_data as Record<string, unknown>)
    : {};
  const firmasDeSheetData = esObjetoSimple(matchSheetData.firmas)
    ? (matchSheetData.firmas as MapaFirmas)
    : {};
  const firmasDeSheet = esObjetoSimple(sheetRow?.firmas)
    ? (sheetRow.firmas as MapaFirmas)
    : {};

  return {
    firmas: { ...firmasDeSheetData, ...firmasDeSheet },
    sheet: sheetRow
      ? {
          id: sheetRow.id as string,
          status: (sheetRow.status ?? null) as string | null,
          cuerpo_tecnico: esObjetoSimple(sheetRow.cuerpo_tecnico)
            ? (sheetRow.cuerpo_tecnico as Record<string, unknown>)
            : {},
          firmas: firmasDeSheet,
        }
      : null,
    matchSheetData,
  };
}

async function verificarPermisoEscrituraPartido(matchId: string) {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Sesión expirada. Iniciá sesión nuevamente." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name")
    .eq("id", user.id)
    .single();

  const nombreSesion = ((profile?.full_name as string | null) || user.email || "").trim();

  if (profile?.role === "admin") {
    return { ok: true as const, supabase, user, nombreSesion, esAdmin: true };
  }

  const { data: match } = await supabase
    .from("matches")
    .select("referee_id")
    .eq("id", matchId)
    .single();

  if (match?.referee_id === user.id) {
    return { ok: true as const, supabase, user, nombreSesion, esAdmin: false };
  }

  const { data: oficial } = await supabase
    .from("match_officials")
    .select("id")
    .eq("match_id", matchId)
    .eq("user_id", user.id)
    .eq("designacion_estado", "aceptada")
    .maybeSingle();

  if (oficial) {
    return { ok: true as const, supabase, user, nombreSesion, esAdmin: false };
  }

  return { ok: false as const, error: "Solo el cuerpo arbitral designado o la FVF pueden editar la planilla." };
}

export async function guardarEstadoPlanillaVoley(params: {
  matchId: string;
  formatoSets: FormatoSets;
  setActual: number;
  saqueTeamId: string | null;
  sets: SetVoley[];
  homeTeamId: string;
  awayTeamId: string;
  sheetData: Record<string, unknown>;
  statusPartido?: string;
}) {
  const perm = await verificarPermisoEscrituraPartido(params.matchId);
  if (!perm.ok) return { ok: false, error: perm.error };

  const homeSetsWon = params.sets.filter((s) => s.finalizado && s.home > s.away).length;
  const awaySetsWon = params.sets.filter((s) => s.finalizado && s.away > s.home).length;

  const admin = createLfsAdminClient();

  let mergedSheetData: Record<string, unknown> = params.sheetData;
  let currentLiveStatus: string | null = null;
  let currentEnVivoDesde: string | null = null;

  const { data: existingMatch, error: errReadExisting } = await admin
    .from("matches")
    .select("sheet_data, live_status, en_vivo_desde")
    .eq("id", params.matchId)
    .maybeSingle();

  if (errReadExisting) {
    const { data: fallbackExisting } = await admin
      .from("matches")
      .select("live_status, en_vivo_desde")
      .eq("id", params.matchId)
      .maybeSingle();
    currentLiveStatus = (fallbackExisting?.live_status as string | null) ?? null;
    currentEnVivoDesde = (fallbackExisting?.en_vivo_desde as string | null) ?? null;
  } else if (existingMatch) {
    currentLiveStatus = (existingMatch.live_status as string | null) ?? null;
    currentEnVivoDesde = (existingMatch.en_vivo_desde as string | null) ?? null;
    if (
      existingMatch.sheet_data &&
      typeof existingMatch.sheet_data === "object" &&
      !Array.isArray(existingMatch.sheet_data)
    ) {
      mergedSheetData = {
        ...(existingMatch.sheet_data as Record<string, unknown>),
        ...params.sheetData,
      };
    }
  }

  const hayPuntosEnSets = params.sets.some((s) => s.home > 0 || s.away > 0);
  const ahoraIso = new Date().toISOString();

  const estabaSinIniciar =
    !currentEnVivoDesde &&
    (!currentLiveStatus || currentLiveStatus === "sin_iniciar" || currentLiveStatus === "pre_partido");

  if (params.statusPartido === "en_curso" && estabaSinIniciar) {
    const estadoFirmas = await leerEstadoFirmasVoley(admin, params.matchId);
    const valDt = validarFirmasDtPrePartido(estadoFirmas.firmas);
    if (!valDt.ok) {
      return {
        ok: false,
        error:
          valDt.error ??
          "Ambos Directores Técnicos (Local y Visitante) deben firmar antes de pasar el partido a EN VIVO.",
      };
    }
  }

  // Mapear statusPartido respetando CHECK de DB:
  // matches.status IN ('programado', 'suspendido', 'jugado', 'wo')
  // matches.live_status IN ('sin_iniciar', 'pre_partido', 'primer_tiempo', 'entretiempo', 'segundo_tiempo', 'finalizado')
  let nextStatusDb: "programado" | "suspendido" | "jugado" | "wo" | undefined;
  let nextLiveStatus: "primer_tiempo" | "finalizado" | undefined;
  let nextEnVivoDesde: string | undefined;

  if (params.statusPartido === "en_curso") {
    nextLiveStatus = "primer_tiempo";
    if (!currentEnVivoDesde) nextEnVivoDesde = ahoraIso;
    if (typeof mergedSheetData.iniciadoAt !== "string") {
      mergedSheetData = { ...mergedSheetData, iniciadoAt: currentEnVivoDesde ?? ahoraIso };
    }
  } else if (params.statusPartido === "jugado" || params.statusPartido === "finalizado") {
    nextStatusDb = "jugado";
    nextLiveStatus = "finalizado";
  } else if (params.statusPartido === "wo" || params.statusPartido === "suspendido") {
    nextStatusDb = params.statusPartido;
    nextLiveStatus = "finalizado";
  } else if (params.statusPartido === "programado") {
    nextStatusDb = "programado";
  } else if (
    hayPuntosEnSets &&
    (!currentLiveStatus || currentLiveStatus === "sin_iniciar" || currentLiveStatus === "pre_partido")
  ) {
    nextLiveStatus = "primer_tiempo";
    if (!currentEnVivoDesde) nextEnVivoDesde = ahoraIso;
  }

  const updateMatch: Record<string, unknown> = {
    home_score: homeSetsWon,
    away_score: awaySetsWon,
    formato_sets: params.formatoSets,
    set_actual: Math.min(5, Math.max(1, params.setActual)),
    saque_team_id: params.saqueTeamId,
    sheet_data: mergedSheetData,
  };
  const fallbackUpdate: Record<string, unknown> = {
    home_score: homeSetsWon,
    away_score: awaySetsWon,
  };

  const teamColors = params.sheetData.teamColors as
    | { home?: unknown; away?: unknown }
    | undefined;
  if (Array.isArray(teamColors?.home) && typeof teamColors.home[0] === "string" && /^#[0-9a-fA-F]{6}$/.test(teamColors.home[0])) {
    updateMatch.color_local = teamColors.home[0];
    fallbackUpdate.color_local = teamColors.home[0];
  }
  if (Array.isArray(teamColors?.away) && typeof teamColors.away[0] === "string" && /^#[0-9a-fA-F]{6}$/.test(teamColors.away[0])) {
    updateMatch.color_visitante = teamColors.away[0];
    fallbackUpdate.color_visitante = teamColors.away[0];
  }
  if (nextStatusDb) {
    updateMatch.status = nextStatusDb;
    fallbackUpdate.status = nextStatusDb;
  }
  if (nextLiveStatus) {
    updateMatch.live_status = nextLiveStatus;
    fallbackUpdate.live_status = nextLiveStatus;
  }
  if (nextEnVivoDesde) {
    updateMatch.en_vivo_desde = nextEnVivoDesde;
    fallbackUpdate.en_vivo_desde = nextEnVivoDesde;
  }

  const { error: errMatch } = await admin
    .from("matches")
    .update(updateMatch)
    .eq("id", params.matchId);

  if (errMatch) {
    // Fallback si aún no ejecutaron el SQL de columnas nuevas de vóley: conservar marcador + estado en vivo válido
    const { error: errFallback } = await admin
      .from("matches")
      .update(fallbackUpdate)
      .eq("id", params.matchId);
    if (errFallback) {
      await admin
        .from("matches")
        .update({ home_score: homeSetsWon, away_score: awaySetsWon })
        .eq("id", params.matchId);
    }
  }

  // Sincronizar tabla normalizada match_sets (silencioso si todavía no se creó)
  try {
    const filasSets = params.sets.map((s) => ({
      match_id: params.matchId,
      set_number: s.numero,
      home_points: s.home,
      away_points: s.away,
      winner_team_id: s.finalizado
        ? s.home > s.away
          ? params.homeTeamId
          : s.away > s.home
            ? params.awayTeamId
            : null
        : null,
      finalizado: s.finalizado,
      ...(s.iniciadoAt ? { iniciado_at: s.iniciadoAt } : {}),
      finalizado_at: s.finalizado ? (s.finalizadoAt ?? ahoraIso) : null,
      updated_at: ahoraIso,
    }));
    if (filasSets.length > 0) {
      await admin.from("match_sets").upsert(filasSets, { onConflict: "match_id,set_number" });
    }
  } catch {
    // La migración SQL puede aplicarse después sin romper el guardado
  }

  revalidarRutasVoley(params.matchId);

  return { ok: true };
}

export async function registrarPuntoVoleyAction(input: {
  matchId: string;
  setNumber: number;
  scoringTeamId: string;
  origen: OrigenPuntoVoley;
  scorerPlayerId: string | null;
  errorPlayerId?: string | null;
  errorTeamId?: string | null;
}) {
  const perm = await verificarPermisoEscrituraPartido(input.matchId);
  if (!perm.ok) return { ok: false, error: perm.error };

  const admin = createLfsAdminClient();
  const tipoDb = MAPA_TIPO_EVENTO_DB[input.origen];

  const { data, error } = await admin
    .from("match_events")
    .insert({
      match_id: input.matchId,
      team_id: input.scoringTeamId,
      player_id: input.origen === "error_rival" ? null : input.scorerPlayerId,
      tipo: tipoDb,
      set_number: input.setNumber,
      origen_punto: input.origen,
      error_player_id: input.origen === "error_rival" ? (input.errorPlayerId ?? null) : null,
      error_team_id: input.origen === "error_rival" ? (input.errorTeamId ?? null) : null,
      created_by: perm.user.id,
    })
    .select("id")
    .single();

  if (error) {
    return { ok: false, error: "Evento guardado localmente (ejecutá supabase_fvf_voleibol.sql para persistencia SQL completa)." };
  }

  revalidatePath(`/en-vivo/${input.matchId}`);
  revalidatePath("/en-vivo");
  revalidatePath("/");

  return { ok: true, eventId: data?.id as string };
}

export async function eliminarEventoVoleyAction(matchId: string, eventId: string) {
  const perm = await verificarPermisoEscrituraPartido(matchId);
  if (!perm.ok) return { ok: false, error: perm.error };

  const admin = createLfsAdminClient();
  await admin.from("match_events").delete().eq("id", eventId).eq("match_id", matchId);
  revalidatePath(`/en-vivo/${matchId}`);
  revalidatePath("/en-vivo");
  revalidatePath("/");
  return { ok: true };
}

export async function registrarSancionFivbAction(input: {
  matchId: string;
  setNumber: number;
  teamId: string;
  playerId: string | null;
  sancion: TipoSancionFivb;
  scoreHome?: number;
  scoreAway?: number;
  jugadorNombre?: string;
  jugadorNumero?: number | null;
  equipoNombre?: string;
}) {
  const perm = await verificarPermisoEscrituraPartido(input.matchId);
  if (!perm.ok) return { ok: false, error: perm.error };

  const admin = createLfsAdminClient();
  const ahoraIso = new Date().toISOString();

  const { data: insertedEv } = await admin
    .from("match_events")
    .insert({
      match_id: input.matchId,
      team_id: input.teamId,
      player_id: input.playerId,
      tipo: MAPA_SANCION_A_DB[input.sancion],
      set_number: input.setNumber,
      created_by: perm.user.id,
    })
    .select("id")
    .maybeSingle();

  // Guardar registro estructurado de la sanción con marcador exacto en sheet_data.sanciones
  try {
    const [{ data: matchRow }, { data: playerRow }, { data: teamRow }] = await Promise.all([
      admin
        .from("matches")
        .select("home_team_id, away_team_id, sheet_data")
        .eq("id", input.matchId)
        .maybeSingle(),
      input.playerId && !input.jugadorNombre
        ? admin
            .from("players")
            .select("first_name, last_name, numero_camiseta")
            .eq("id", input.playerId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      !input.equipoNombre
        ? admin.from("teams").select("name").eq("id", input.teamId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const prevSheetData = esObjetoSimple(matchRow?.sheet_data)
      ? (matchRow.sheet_data as Record<string, unknown>)
      : {};

    let scoreHome = typeof input.scoreHome === "number" ? input.scoreHome : 0;
    let scoreAway = typeof input.scoreAway === "number" ? input.scoreAway : 0;

    if (typeof input.scoreHome !== "number" || typeof input.scoreAway !== "number") {
      const setsGuardados = Array.isArray(prevSheetData.sets)
        ? (prevSheetData.sets as SetVoley[])
        : [];
      const setMatch = setsGuardados.find((s) => s.numero === input.setNumber);
      if (setMatch) {
        scoreHome = setMatch.home;
        scoreAway = setMatch.away;
      } else {
        const { data: setDb } = await admin
          .from("match_sets")
          .select("home_points, away_points")
          .eq("match_id", input.matchId)
          .eq("set_number", input.setNumber)
          .maybeSingle();
        if (setDb) {
          scoreHome = Number(setDb.home_points ?? 0);
          scoreAway = Number(setDb.away_points ?? 0);
        }
      }
    }

    const jugadorNombre =
      input.jugadorNombre?.trim() ||
      (playerRow
        ? `${playerRow.first_name ?? ""} ${playerRow.last_name ?? ""}`.trim()
        : "") ||
      "Cuerpo Técnico / Equipo";

    const jugadorNumero =
      input.jugadorNumero !== undefined
        ? input.jugadorNumero
        : ((playerRow?.numero_camiseta as number | null | undefined) ?? null);

    const equipoNombre =
      input.equipoNombre?.trim() || (teamRow?.name as string | undefined) || "Equipo";

    const lado: LadoEquipo =
      matchRow?.away_team_id && input.teamId === matchRow.away_team_id ? "away" : "home";

    const prevSanciones = Array.isArray(prevSheetData.sanciones)
      ? (prevSheetData.sanciones as RegistroSancionVoley[])
      : [];

    const nuevaSancion: RegistroSancionVoley = {
      id: (insertedEv?.id as string | undefined) ?? `sanc-${Date.now()}`,
      setNumber: input.setNumber,
      teamId: input.teamId,
      equipoNombre,
      lado,
      playerId: input.playerId,
      jugadorNombre,
      jugadorNumero,
      sancion: input.sancion,
      scoreHome,
      scoreAway,
      marcador: `${scoreHome} - ${scoreAway}`,
      createdAt: ahoraIso,
    };

    await admin
      .from("matches")
      .update({
        sheet_data: {
          ...prevSheetData,
          sanciones: [...prevSanciones, nuevaSancion],
        },
      })
      .eq("id", input.matchId);
  } catch {
    // Tolerante si sheet_data aún no existe
  }

  revalidatePath(`/arbitro/planillas/${input.matchId}`);
  revalidatePath(`/planilla-oficial/${input.matchId}`);
  return { ok: true, eventId: (insertedEv?.id as string | undefined) ?? undefined };
}

export interface ResultadoEstadisticasPartidoVoley {
  ok: boolean;
  error?: string;
  partido?: {
    matchId: string;
    torneo: string;
    categoria: string;
    localNombre: string;
    visitanteNombre: string;
    homeTeamId: string;
    awayTeamId: string;
    clubLocalId: string;
    clubVisitanteId: string;
    setsLocal: number;
    setsVisitante: number;
    formatoSets: FormatoSets;
    sets: SetVoley[];
  };
  estadisticas?: EstadisticasPartidoCompletas;
  miLado?: "home" | "away" | null;
  esAdmin?: boolean;
}

/**
 * Obtiene las estadísticas individuales completas de un partido de voleibol
 * aplicando la REGLA ESTRICTA DE PRIVACIDAD EN SERVIDOR:
 * - Un club SOLO recibe `erroresPropios` / `masErrores` de su propio equipo ("De mi equipo").
 * - El equipo contrario y el público reciben `null` en errores individuales.
 */
export async function obtenerEstadisticasPartidoVoley(
  matchId: string
): Promise<ResultadoEstadisticasPartidoVoley> {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let rol: "admin" | "club" | "arbitro" | "publico" = "publico";
  let clubIdUsuario: string | null = null;

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, club_id")
      .eq("id", user.id)
      .single();
    if (profile?.role === "admin") rol = "admin";
    else if (profile?.role === "club") {
      rol = "club";
      clubIdUsuario = profile.club_id ?? null;
    } else if (profile?.role === "arbitro" || profile?.role === "arbitro_asistente") {
      rol = "arbitro";
    }
  }

  const admin = createLfsAdminClient();

  const { data: match, error: errMatch } = await admin
    .from("matches")
    .select(
      `
      id, home_team_id, away_team_id, home_score, away_score,
      formato_sets, sheet_data,
      competitions ( name, categories ( name ) ),
      home_team:teams!matches_home_team_id_fkey ( id, name, club_id ),
      away_team:teams!matches_away_team_id_fkey ( id, name, club_id )
      `
    )
    .eq("id", matchId)
    .single();

  if (errMatch || !match) {
    return { ok: false, error: "No se encontró el partido solicitado." };
  }

  const homeTeam = (Array.isArray(match.home_team) ? match.home_team[0] : match.home_team) as {
    id: string;
    name: string;
    club_id: string;
  } | null;
  const awayTeam = (Array.isArray(match.away_team) ? match.away_team[0] : match.away_team) as {
    id: string;
    name: string;
    club_id: string;
  } | null;

  const comp = (Array.isArray(match.competitions) ? match.competitions[0] : match.competitions) as {
    name?: string;
    categories?: { name?: string } | { name?: string }[] | null;
  } | null;
  const catObj = Array.isArray(comp?.categories) ? comp?.categories[0] : comp?.categories;

  const clubLocalId = homeTeam?.club_id ?? "";
  const clubVisitanteId = awayTeam?.club_id ?? "";

  // Cargar jugadores convocados con foto real de perfil
  const { data: sheet } = await admin
    .from("match_sheets")
    .select("id")
    .eq("match_id", matchId)
    .maybeSingle();

  const supabaseBase = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  const resolverFotoJugador = (fotoPath: string | null | undefined): string | null => {
    if (!fotoPath) return null;
    const limpio = fotoPath.trim();
    if (!limpio) return null;
    if (/^https?:\/\//i.test(limpio)) return limpio;
    return `${supabaseBase}/storage/v1/object/public/fotos-jugadores/${limpio.replace(/^\/+/, "")}`;
  };

  const jugadoresBase: PerfilJugadorEstadistica[] = [];
  const idsCargados = new Set<string>();

  if (sheet?.id) {
    const { data: filasJug } = await admin
      .from("match_sheet_players")
      .select(
        "player_id, team_id, numero_camiseta, es_libero, players ( id, first_name, last_name, foto_path, numero_camiseta )"
      )
      .eq("sheet_id", sheet.id);

    for (const row of (filasJug ?? []) as unknown as Array<{
      player_id: string;
      team_id: string;
      numero_camiseta: number | null;
      es_libero?: boolean | null;
      players: {
        id: string;
        first_name: string;
        last_name: string;
        foto_path: string | null;
        numero_camiseta?: number | null;
      } | null;
    }>) {
      if (!row.players || idsCargados.has(row.players.id)) continue;
      idsCargados.add(row.players.id);
      const esLocal = row.team_id === match.home_team_id;
      jugadoresBase.push({
        playerId: row.players.id,
        nombre: `${row.players.first_name} ${row.players.last_name}`.trim(),
        numero: row.numero_camiseta ?? row.players.numero_camiseta ?? null,
        fotoUrl: resolverFotoJugador(row.players.foto_path),
        teamId: row.team_id,
        clubId: esLocal ? clubLocalId : clubVisitanteId,
        equipoNombre: esLocal ? (homeTeam?.name ?? "Local") : (awayTeam?.name ?? "Visitante"),
        esLibero: Boolean(row.es_libero),
      });
    }
  }

  // Fallback de seguridad: si algún jugador del partido no estuvo en match_sheet_players,
  // completamos su perfil y foto real desde la tabla players por equipo.
  const { data: plantelFallback } = await admin
    .from("players")
    .select("id, first_name, last_name, foto_path, numero_camiseta, team_id")
    .in("team_id", [match.home_team_id, match.away_team_id]);

  for (const p of (plantelFallback ?? []) as Array<{
    id: string;
    first_name: string;
    last_name: string;
    foto_path: string | null;
    numero_camiseta?: number | null;
    team_id: string;
  }>) {
    if (idsCargados.has(p.id)) continue;
    idsCargados.add(p.id);
    const esLocal = p.team_id === match.home_team_id;
    jugadoresBase.push({
      playerId: p.id,
      nombre: `${p.first_name} ${p.last_name}`.trim(),
      numero: p.numero_camiseta ?? null,
      fotoUrl: resolverFotoJugador(p.foto_path),
      teamId: p.team_id,
      clubId: esLocal ? clubLocalId : clubVisitanteId,
      equipoNombre: esLocal ? (homeTeam?.name ?? "Local") : (awayTeam?.name ?? "Visitante"),
      esLibero: false,
    });
  }

  // Cargar eventos de puntos desde match_events (y fallback desde sheet_data.pointEvents)
  const { data: rawEvents } = await admin
    .from("match_events")
    .select("id, team_id, player_id, tipo, set_number, origen_punto, error_player_id, error_team_id, created_at")
    .eq("match_id", matchId)
    .order("created_at", { ascending: true });

  const eventosPunto: EventoPuntoVoley[] = [];
  for (const ev of (rawEvents ?? []) as Array<{
    id: string;
    team_id: string;
    player_id: string | null;
    tipo: string;
    set_number?: number | null;
    origen_punto?: string | null;
    error_player_id?: string | null;
    error_team_id?: string | null;
    created_at?: string;
  }>) {
    const origen = (ev.origen_punto as OrigenPuntoVoley | null) ?? MAPA_DB_A_ORIGEN[ev.tipo];
    if (!origen) continue;
    eventosPunto.push({
      id: ev.id,
      setNumber: ev.set_number ?? 1,
      scoringTeamId: ev.team_id,
      origen,
      scorerPlayerId: ev.player_id,
      errorPlayerId: ev.error_player_id ?? null,
      errorTeamId: ev.error_team_id ?? null,
      scoreHome: 0,
      scoreAway: 0,
      createdAt: ev.created_at,
    });
  }

  // Fallback si los eventos están en sheet_data.pointEvents
  const sheetData = (match.sheet_data ?? {}) as Record<string, unknown>;
  if (eventosPunto.length === 0 && Array.isArray(sheetData.pointEvents)) {
    for (const item of sheetData.pointEvents as EventoPuntoVoley[]) {
      if (item && item.origen) eventosPunto.push(item);
    }
  }

  // Sets desde match_sets o sheet_data.sets
  let sets: SetVoley[] = [];
  try {
    const { data: dbSets } = await admin
      .from("match_sets")
      .select("set_number, home_points, away_points, finalizado")
      .eq("match_id", matchId)
      .order("set_number", { ascending: true });
    if (dbSets && dbSets.length > 0) {
      sets = dbSets.map((s) => ({
        numero: s.set_number,
        home: s.home_points,
        away: s.away_points,
        finalizado: Boolean(s.finalizado),
      }));
    }
  } catch {
    // fallback abajo
  }
  if (sets.length === 0 && Array.isArray(sheetData.sets)) {
    sets = sheetData.sets as SetVoley[];
  }

  const brutas = calcularEstadisticasPartidoVoley(
    eventosPunto,
    jugadoresBase,
    match.home_team_id,
    match.away_team_id
  );

  const filtradas = filtrarEstadisticasPorPermiso(
    brutas,
    { rol, clubIdUsuario },
    clubLocalId,
    clubVisitanteId
  );

  const miLado: "home" | "away" | null =
    rol === "club" && clubIdUsuario
      ? clubIdUsuario === clubLocalId
        ? "home"
        : clubIdUsuario === clubVisitanteId
          ? "away"
          : null
      : null;

  const formatoSets: FormatoSets = match.formato_sets === 3 ? 3 : 5;

  return {
    ok: true,
    partido: {
      matchId: match.id,
      torneo: comp?.name ?? "Torneo Oficial FVF",
      categoria: catObj?.name ?? "Primera",
      localNombre: homeTeam?.name ?? "Local",
      visitanteNombre: awayTeam?.name ?? "Visitante",
      homeTeamId: match.home_team_id,
      awayTeamId: match.away_team_id,
      clubLocalId,
      clubVisitanteId,
      setsLocal: match.home_score ?? 0,
      setsVisitante: match.away_score ?? 0,
      formatoSets,
      sets,
    },
    estadisticas: filtradas,
    miLado,
    esAdmin: rol === "admin",
  };
}

// ============================================================================
// CUERPO ARBITRAL, DORSALES Y CAPITANES — PLANILLA DE VOLEIBOL EN VIVO
// ============================================================================

export interface ArbitroDisponibleVoley {
  id: string;
  nombre: string;
  rol: string;
}

export interface ConfirmarCuerpoArbitralVoleyInput {
  matchId: string;
  arbitroPrincipalId?: string | null;
  arbitroPrincipalNombre: string;
  segundoArbitroNombre?: string;
  planilleroNombre?: string;
}

export interface ActualizarJugadorPlanillaVoleyInput {
  matchId: string;
  teamId: string;
  playerId: string;
  numeroCamiseta?: number;
  marcarComoCapitan?: boolean;
}

export interface EstadoInicialPlanillaVoleyData {
  staffConfirmado?: boolean;
  staffArbitral?: {
    arbitroPrincipalId?: string | null;
    arbitroPrincipalNombre?: string;
    segundoArbitroNombre?: string;
    planilleroNombre?: string;
  };
  teamColors?: {
    home?: [string, string];
    away?: [string, string];
  };
  sets?: SetVoley[];
  currentSetIdx?: number;
  servingTeam?: LadoEquipo | null;
  posHome?: (JugadorCanchaVoley | null)[];
  posAway?: (JugadorCanchaVoley | null)[];
  benchHome?: JugadorCanchaVoley[];
  benchAway?: JugadorCanchaVoley[];
  pointEvents?: EventoPuntoVoley[];
  sanciones?: RegistroSancionVoley[];
  iniciadoAt?: string | null;
  finalizadoAt?: string | null;
  pendienteCierreFinal?: boolean;
  firmas?: MapaFirmas;
  planilleroNombreSesion?: string;
  tieneSegundoArbitro?: boolean;
  segundoArbitroNombre?: string | null;
}

function esParColoresHex(v: unknown): v is [string, string] {
  return (
    Array.isArray(v) &&
    v.length >= 2 &&
    typeof v[0] === "string" &&
    typeof v[1] === "string" &&
    v[0].trim().length > 0 &&
    v[1].trim().length > 0
  );
}

function normalizarSetsDesdeRaw(
  rawSets: unknown,
  dbSets: Array<{
    set_number: number;
    home_points: number;
    away_points: number;
    finalizado: boolean;
    iniciado_at?: string | null;
    finalizado_at?: string | null;
  }>
): SetVoley[] {
  const mapaSheet = new Map<number, SetVoley>();
  if (Array.isArray(rawSets)) {
    for (const item of rawSets) {
      if (!esObjetoSimple(item)) continue;
      const numero = Number(item.numero ?? 0);
      if (!Number.isFinite(numero) || numero < 1 || numero > 5) continue;
      const iniciadoAt = typeof item.iniciadoAt === "string" ? item.iniciadoAt : null;
      const finalizadoAt = typeof item.finalizadoAt === "string" ? item.finalizadoAt : null;
      const duracionRaw =
        typeof item.duracionMin === "number" && Number.isFinite(item.duracionMin)
          ? item.duracionMin
          : calcularDuracionMinutos(iniciadoAt, finalizadoAt);
      mapaSheet.set(numero, {
        numero,
        home: Math.max(0, Number(item.home ?? 0) || 0),
        away: Math.max(0, Number(item.away ?? 0) || 0),
        finalizado: Boolean(item.finalizado),
        iniciadoAt,
        finalizadoAt,
        duracionMin: duracionRaw,
      });
    }
  }

  for (const s of dbSets) {
    const num = Number(s.set_number);
    if (!Number.isFinite(num) || num < 1 || num > 5) continue;
    const prev = mapaSheet.get(num);
    const iniciadoAt = prev?.iniciadoAt ?? s.iniciado_at ?? null;
    const finalizadoAt = prev?.finalizadoAt ?? s.finalizado_at ?? null;
    const duracionMin =
      prev?.duracionMin ?? calcularDuracionMinutos(iniciadoAt, finalizadoAt);
    mapaSheet.set(num, {
      numero: num,
      home: Number(s.home_points ?? prev?.home ?? 0),
      away: Number(s.away_points ?? prev?.away ?? 0),
      finalizado: Boolean(s.finalizado || prev?.finalizado),
      iniciadoAt,
      finalizadoAt,
      duracionMin,
    });
  }

  return [...mapaSheet.values()].sort((a, b) => a.numero - b.numero);
}

/**
 * Lee `matches.sheet_data`, `match_sets`, `match_sheets` y `match_officials` de forma segura
 * para hidratar todo el estado de `/arbitro/planillas/[matchId]` al recargar la página.
 */
export async function obtenerEstadoInicialPlanillaVoleyAction(matchId: string): Promise<
  | { ok: true; estadoInicial: EstadoInicialPlanillaVoleyData; formatoSets?: FormatoSets }
  | { ok: false; error: string }
> {
  try {
    const perm = await verificarPermisoEscrituraPartido(matchId);
    if (!perm.ok) return { ok: false, error: perm.error };

    const admin = createLfsAdminClient();

    let sheetData: Record<string, unknown> = {};
    let formatoSets: FormatoSets | undefined;
    let enVivoDesde: string | null = null;

    const { data: matchRow, error: errMatch } = await admin
      .from("matches")
      .select("sheet_data, formato_sets, en_vivo_desde")
      .eq("id", matchId)
      .maybeSingle();

    if (!errMatch && matchRow) {
      if (esObjetoSimple(matchRow.sheet_data)) {
        sheetData = matchRow.sheet_data as Record<string, unknown>;
      }
      if (matchRow.formato_sets === 3 || matchRow.formato_sets === 5) {
        formatoSets = matchRow.formato_sets;
      }
      enVivoDesde = (matchRow.en_vivo_desde as string | null) ?? null;
    }

    if (!formatoSets && (sheetData.formatoSets === 3 || sheetData.formatoSets === 5)) {
      formatoSets = sheetData.formatoSets;
    }

    const [{ data: sheet }, { data: oficialesSegundo }, dbSetsRes] = await Promise.all([
      admin
        .from("match_sheets")
        .select("staff_confirmado, cuerpo_tecnico, firmas, cerrada_at")
        .eq("match_id", matchId)
        .maybeSingle(),
      admin
        .from("match_officials")
        .select("user_id")
        .eq("match_id", matchId)
        .eq("rol", "segundo_arbitro")
        .eq("designacion_estado", "aceptada")
        .maybeSingle(),
      (async () => {
        try {
          const { data } = await admin
            .from("match_sets")
            .select("set_number, home_points, away_points, finalizado, iniciado_at, finalizado_at")
            .eq("match_id", matchId)
            .order("set_number", { ascending: true });
          return data ?? [];
        } catch {
          return [];
        }
      })(),
    ]);

    let segundoOficialNombre: string | undefined;
    if (oficialesSegundo?.user_id) {
      const { data: perfilSeg } = await admin
        .from("profiles")
        .select("full_name")
        .eq("id", oficialesSegundo.user_id)
        .maybeSingle();
      if (perfilSeg?.full_name) {
        segundoOficialNombre = String(perfilSeg.full_name).trim() || undefined;
      }
    }

    const ct = esObjetoSimple(sheet?.cuerpo_tecnico)
      ? (sheet.cuerpo_tecnico as Record<string, unknown>)
      : {};

    const rawStaff = esObjetoSimple(sheetData.staffArbitral)
      ? (sheetData.staffArbitral as Record<string, unknown>)
      : {};

    const arbitroPrincipalId =
      typeof rawStaff.arbitroPrincipalId === "string"
        ? rawStaff.arbitroPrincipalId
        : rawStaff.arbitroPrincipalId === null
          ? null
          : undefined;
    const arbitroPrincipalNombre =
      typeof rawStaff.arbitroPrincipalNombre === "string"
        ? rawStaff.arbitroPrincipalNombre
        : typeof ct.arbitro_principal_nombre === "string"
          ? ct.arbitro_principal_nombre
          : undefined;
    const segundoArbitroNombre =
      (typeof rawStaff.segundoArbitroNombre === "string" && rawStaff.segundoArbitroNombre.trim()
        ? rawStaff.segundoArbitroNombre.trim()
        : undefined) ??
      segundoOficialNombre ??
      (typeof ct.segundo_arbitro === "string" && ct.segundo_arbitro.trim()
        ? ct.segundo_arbitro.trim()
        : undefined);
    const planilleroNombre =
      typeof rawStaff.planilleroNombre === "string"
        ? rawStaff.planilleroNombre
        : typeof ct.planillero_nombre === "string"
          ? ct.planillero_nombre
          : undefined;

    const tieneStaffArbitral =
      arbitroPrincipalId !== undefined ||
      arbitroPrincipalNombre !== undefined ||
      segundoArbitroNombre !== undefined ||
      planilleroNombre !== undefined;

    const rawColors = esObjetoSimple(sheetData.teamColors)
      ? (sheetData.teamColors as Record<string, unknown>)
      : {};

    const homeColors = esParColoresHex(rawColors.home)
      ? ([rawColors.home[0], rawColors.home[1]] as [string, string])
      : undefined;
    const awayColors = esParColoresHex(rawColors.away)
      ? ([rawColors.away[0], rawColors.away[1]] as [string, string])
      : undefined;

    const setsHidratados = normalizarSetsDesdeRaw(
      sheetData.sets,
      dbSetsRes as Array<{
        set_number: number;
        home_points: number;
        away_points: number;
        finalizado: boolean;
        iniciado_at?: string | null;
        finalizado_at?: string | null;
      }>
    );

    const firmasCombinadas: MapaFirmas = {
      ...(esObjetoSimple(sheetData.firmas) ? (sheetData.firmas as MapaFirmas) : {}),
      ...(esObjetoSimple(sheet?.firmas) ? (sheet.firmas as MapaFirmas) : {}),
    };

    const currentSetIdx =
      typeof sheetData.currentSetIdx === "number" && Number.isInteger(sheetData.currentSetIdx)
        ? Math.max(0, Math.min(Math.max(0, setsHidratados.length - 1), sheetData.currentSetIdx))
        : setsHidratados.length > 0
          ? Math.max(
              0,
              setsHidratados.findIndex((s) => !s.finalizado) !== -1
                ? setsHidratados.findIndex((s) => !s.finalizado)
                : setsHidratados.length - 1
            )
          : undefined;

    const servingTeam: LadoEquipo | null | undefined =
      sheetData.servingTeam === "home" || sheetData.servingTeam === "away"
        ? sheetData.servingTeam
        : sheetData.servingTeam === null
          ? null
          : undefined;

    const estadoInicial: EstadoInicialPlanillaVoleyData = {
      staffConfirmado: Boolean(sheetData.staffConfirmado || sheet?.staff_confirmado),
      ...(tieneStaffArbitral
        ? {
            staffArbitral: {
              arbitroPrincipalId,
              arbitroPrincipalNombre,
              segundoArbitroNombre,
              planilleroNombre,
            },
          }
        : {}),
      ...(homeColors || awayColors
        ? {
            teamColors: {
              ...(homeColors ? { home: homeColors } : {}),
              ...(awayColors ? { away: awayColors } : {}),
            },
          }
        : {}),
      ...(setsHidratados.length > 0 ? { sets: setsHidratados } : {}),
      ...(currentSetIdx !== undefined ? { currentSetIdx } : {}),
      ...(servingTeam !== undefined ? { servingTeam } : {}),
      ...(Array.isArray(sheetData.posHome)
        ? { posHome: sheetData.posHome as (JugadorCanchaVoley | null)[] }
        : {}),
      ...(Array.isArray(sheetData.posAway)
        ? { posAway: sheetData.posAway as (JugadorCanchaVoley | null)[] }
        : {}),
      ...(Array.isArray(sheetData.benchHome)
        ? { benchHome: sheetData.benchHome as JugadorCanchaVoley[] }
        : {}),
      ...(Array.isArray(sheetData.benchAway)
        ? { benchAway: sheetData.benchAway as JugadorCanchaVoley[] }
        : {}),
      ...(Array.isArray(sheetData.pointEvents)
        ? { pointEvents: sheetData.pointEvents as EventoPuntoVoley[] }
        : {}),
      ...(Array.isArray(sheetData.sanciones)
        ? { sanciones: sheetData.sanciones as RegistroSancionVoley[] }
        : {}),
      iniciadoAt:
        (typeof sheetData.iniciadoAt === "string" ? sheetData.iniciadoAt : null) ?? enVivoDesde,
      finalizadoAt:
        (typeof sheetData.finalizadoAt === "string" ? sheetData.finalizadoAt : null) ??
        ((sheet?.cerrada_at as string | null) ?? null),
      pendienteCierreFinal: Boolean(sheetData.pendienteCierreFinal),
      firmas: firmasCombinadas,
      planilleroNombreSesion: perm.nombreSesion,
      tieneSegundoArbitro: Boolean(segundoArbitroNombre),
      segundoArbitroNombre: segundoArbitroNombre ?? null,
    };

    return { ok: true, estadoInicial, formatoSets };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al leer el estado inicial.",
    };
  }
}

function limpiarTextoArbitral(valor: unknown, maxLen = 100): string {
  return String(valor ?? "").trim().slice(0, maxLen);
}

/**
 * Lista los perfiles habilitados del Colegio de Árbitros (roles arbitro / arbitro_asistente
 * cuyo estado en referee_profiles no sea 'suspendido'), ordenados alfabéticamente.
 */
export async function listarArbitrosDisponiblesAction(): Promise<
  | { ok: true; arbitros: ArbitroDisponibleVoley[] }
  | { ok: false; error: string; arbitros: ArbitroDisponibleVoley[] }
> {
  try {
    const supabase = await createLfsServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { ok: false, error: "Sesión expirada. Iniciá sesión nuevamente.", arbitros: [] };
    }

    const { data: callerProfile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (
      callerProfile?.role !== "admin" &&
      callerProfile?.role !== "arbitro" &&
      callerProfile?.role !== "arbitro_asistente"
    ) {
      return { ok: false, error: "Sin permisos para consultar el padrón arbitral.", arbitros: [] };
    }

    const admin = createLfsAdminClient();

    const [{ data: perfiles, error: errPerfiles }, { data: refProfiles }] = await Promise.all([
      admin
        .from("profiles")
        .select("id, full_name, role")
        .in("role", ["arbitro", "arbitro_asistente"]),
      admin.from("referee_profiles").select("user_id, estado"),
    ]);

    if (errPerfiles) {
      return { ok: false, error: "No se pudo consultar el padrón de árbitros.", arbitros: [] };
    }

    const estadoPorUsuario = new Map<string, string>(
      ((refProfiles ?? []) as Array<{ user_id: string; estado: string | null }>).map((r) => [
        r.user_id,
        r.estado ?? "activo",
      ])
    );

    const arbitros: ArbitroDisponibleVoley[] = (
      (perfiles ?? []) as Array<{ id: string; full_name: string | null; role: string }>
    )
      .filter((p) => estadoPorUsuario.get(p.id) !== "suspendido")
      .map((p) => ({
        id: p.id,
        nombre: (p.full_name ?? "").trim() || "Árbitro",
        rol: p.role,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));

    return { ok: true, arbitros };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al listar árbitros.",
      arbitros: [],
    };
  }
}

/**
 * Confirma o actualiza el cuerpo arbitral del partido de voleibol:
 * - Actualiza `matches.referee_id` (si viene `arbitroPrincipalId`)
 * - Fusiona `matches.sheet_data` con `{ staffConfirmado: true, staffArbitral }`
 * - Actualiza `match_sheets` (`staff_confirmado: true`, `cuerpo_tecnico` preservando `dt_local`/`dt_visitante`)
 */
export async function confirmarCuerpoArbitralVoleyAction(
  input: ConfirmarCuerpoArbitralVoleyInput
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const perm = await verificarPermisoEscrituraPartido(input.matchId);
    if (!perm.ok) return { ok: false, error: perm.error };

    const arbitroPrincipalNombre = limpiarTextoArbitral(input.arbitroPrincipalNombre, 100);
    if (!arbitroPrincipalNombre) {
      return { ok: false, error: "Ingresá o seleccioná el 1er Árbitro (Principal)." };
    }

    const arbitroPrincipalId = input.arbitroPrincipalId
      ? limpiarTextoArbitral(input.arbitroPrincipalId, 64) || null
      : null;
    const segundoArbitroNombre = limpiarTextoArbitral(input.segundoArbitroNombre, 100);
    const planilleroNombre = limpiarTextoArbitral(input.planilleroNombre, 100);

    const admin = createLfsAdminClient();

    // Leer estado actual de matches (tolerando entornos donde sheet_data aún no exista)
    let prevSheetData: Record<string, unknown> = {};
    const { data: matchRow, error: errMatchRead } = await admin
      .from("matches")
      .select("id, referee_id, sheet_data")
      .eq("id", input.matchId)
      .single();

    if (errMatchRead) {
      const { data: fallbackMatch, error: errFallback } = await admin
        .from("matches")
        .select("id, referee_id")
        .eq("id", input.matchId)
        .single();
      if (errFallback || !fallbackMatch) {
        return { ok: false, error: "No se encontró el partido solicitado." };
      }
    } else if (
      matchRow?.sheet_data &&
      typeof matchRow.sheet_data === "object" &&
      !Array.isArray(matchRow.sheet_data)
    ) {
      prevSheetData = matchRow.sheet_data as Record<string, unknown>;
    }

    const staffArbitral = {
      arbitroPrincipalId,
      arbitroPrincipalNombre,
      segundoArbitroNombre,
      planilleroNombre,
    };

    const nextSheetData: Record<string, unknown> = {
      ...prevSheetData,
      staffConfirmado: true,
      staffArbitral,
    };

    const updateMatch: Record<string, unknown> = {
      sheet_data: nextSheetData,
    };
    if (arbitroPrincipalId) {
      updateMatch.referee_id = arbitroPrincipalId;
    }

    const { error: errUpdateMatch } = await admin
      .from("matches")
      .update(updateMatch)
      .eq("id", input.matchId);

    if (errUpdateMatch && arbitroPrincipalId) {
      // Fallback si la columna sheet_data todavía no existe en el entorno
      const { error: errRefOnly } = await admin
        .from("matches")
        .update({ referee_id: arbitroPrincipalId })
        .eq("id", input.matchId);
      if (errRefOnly) {
        return { ok: false, error: "No se pudo actualizar el árbitro principal del partido." };
      }
    }

    // Actualizar (o crear) match_sheets preservando dt_local / ayudante_local / dt_visitante / ayudante_visitante
    const { data: sheet } = await admin
      .from("match_sheets")
      .select("id, cuerpo_tecnico")
      .eq("match_id", input.matchId)
      .maybeSingle();

    const prevCt =
      sheet?.cuerpo_tecnico &&
      typeof sheet.cuerpo_tecnico === "object" &&
      !Array.isArray(sheet.cuerpo_tecnico)
        ? (sheet.cuerpo_tecnico as Record<string, unknown>)
        : {};

    const nextCt: Record<string, unknown> = {
      ...prevCt,
      arbitro_principal_nombre: arbitroPrincipalNombre,
    };
    if (input.planilleroNombre !== undefined) {
      nextCt.planillero_nombre = planilleroNombre;
    }
    if (input.segundoArbitroNombre !== undefined) {
      nextCt.segundo_arbitro = segundoArbitroNombre;
    }

    if (sheet?.id) {
      const { error: errSheet } = await admin
        .from("match_sheets")
        .update({
          staff_confirmado: true,
          cuerpo_tecnico: nextCt,
        })
        .eq("id", sheet.id);
      if (errSheet) {
        return { ok: false, error: "No se pudo guardar la confirmación arbitral en la planilla." };
      }
    } else {
      const { error: errInsertSheet } = await admin.from("match_sheets").insert({
        match_id: input.matchId,
        staff_confirmado: true,
        cuerpo_tecnico: nextCt,
      });
      if (errInsertSheet) {
        return { ok: false, error: "No se pudo crear la planilla para guardar el cuerpo arbitral." };
      }
    }

    revalidatePath(`/arbitro/planillas/${input.matchId}`);
    revalidatePath(`/admin/planillas/${input.matchId}`);
    revalidatePath(`/en-vivo/${input.matchId}`);

    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al confirmar el cuerpo arbitral.",
    };
  }
}

/**
 * Actualiza el dorsal (1..99) y/o marca como capitán al jugador en la planilla de voleibol
 * sin borrar ninguna fila de convocatoria.
 */
export async function actualizarJugadorPlanillaVoleyAction(
  input: ActualizarJugadorPlanillaVoleyInput
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const perm = await verificarPermisoEscrituraPartido(input.matchId);
    if (!perm.ok) return { ok: false, error: perm.error };

    if (input.numeroCamiseta !== undefined) {
      if (
        typeof input.numeroCamiseta !== "number" ||
        !Number.isInteger(input.numeroCamiseta) ||
        input.numeroCamiseta < 1 ||
        input.numeroCamiseta > 99
      ) {
        return { ok: false, error: "El número de camiseta debe ser un entero entre 1 y 99." };
      }
    }

    const admin = createLfsAdminClient();

    const [{ data: match, error: errMatch }, { data: sheet }] = await Promise.all([
      admin
        .from("matches")
        .select("id, home_team_id, away_team_id")
        .eq("id", input.matchId)
        .single(),
      admin
        .from("match_sheets")
        .select("id")
        .eq("match_id", input.matchId)
        .maybeSingle(),
    ]);

    if (errMatch || !match) {
      return { ok: false, error: "No se encontró el partido solicitado." };
    }

    if (input.teamId !== match.home_team_id && input.teamId !== match.away_team_id) {
      return { ok: false, error: "El equipo indicado no corresponde a este partido." };
    }

    let sheetId = sheet?.id ?? null;

    if (!sheetId && input.marcarComoCapitan === true) {
      const { data: nuevaSheet, error: errNewSheet } = await admin
        .from("match_sheets")
        .insert({ match_id: input.matchId })
        .select("id")
        .single();
      if (errNewSheet || !nuevaSheet) {
        return { ok: false, error: "No se pudo inicializar la planilla del partido." };
      }
      sheetId = nuevaSheet.id;
    }

    if (input.numeroCamiseta !== undefined) {
      if (!sheetId) {
        return { ok: false, error: "No existe una planilla cargada para actualizar el dorsal." };
      }
      const { error: errNum } = await admin
        .from("match_sheet_players")
        .update({ numero_camiseta: input.numeroCamiseta })
        .eq("sheet_id", sheetId)
        .eq("player_id", input.playerId);

      if (errNum) {
        return { ok: false, error: "No se pudo actualizar el número de camiseta." };
      }
    }

    if (input.marcarComoCapitan === true && sheetId) {
      const campoCapitan =
        input.teamId === match.home_team_id ? "capitan_local_id" : "capitan_visitante_id";

      const { error: errCap } = await admin
        .from("match_sheets")
        .update({ [campoCapitan]: input.playerId })
        .eq("id", sheetId);

      if (errCap) {
        return { ok: false, error: "No se pudo designar el capitán del equipo." };
      }
    }

    revalidatePath(`/arbitro/planillas/${input.matchId}`);
    revalidatePath(`/admin/planillas/${input.matchId}`);
    revalidatePath(`/en-vivo/${input.matchId}`);

    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al actualizar el jugador.",
    };
  }
}

// ============================================================================
// FIRMAS PRE-PARTIDO DE DTs, INICIO EN VIVO, CIERRE Bo3/Bo5, UNDO Y ACTA A4
// ============================================================================

async function sincronizarFirmasEnDb(
  admin: ReturnType<typeof createLfsAdminClient>,
  matchId: string,
  nextFirmas: MapaFirmas,
  sheet: { id: string; cuerpo_tecnico: Record<string, unknown> } | null,
  prevSheetData: Record<string, unknown>,
  cuerpoTecnicoPatch?: Record<string, unknown>
): Promise<{ ok: true } | { ok: false; error: string }> {
  const nextCt: Record<string, unknown> = {
    ...(sheet?.cuerpo_tecnico ?? {}),
    ...(cuerpoTecnicoPatch ?? {}),
  };

  if (sheet?.id) {
    const { error: errSheet } = await admin
      .from("match_sheets")
      .update({
        firmas: nextFirmas,
        ...(cuerpoTecnicoPatch ? { cuerpo_tecnico: nextCt } : {}),
      })
      .eq("id", sheet.id);
    if (errSheet) {
      return { ok: false, error: "No se pudieron guardar las firmas en la planilla." };
    }
  } else {
    const { error: errInsert } = await admin.from("match_sheets").insert({
      match_id: matchId,
      firmas: nextFirmas,
      cuerpo_tecnico: nextCt,
    });
    if (errInsert) {
      return { ok: false, error: "No se pudo inicializar la planilla para guardar las firmas." };
    }
  }

  // Espejar en matches.sheet_data.firmas y matches.sheet_data.signatures
  try {
    await admin
      .from("matches")
      .update({
        sheet_data: {
          ...prevSheetData,
          firmas: nextFirmas,
          signatures: mapearFirmasAUnificado(nextFirmas),
        },
      })
      .eq("id", matchId);
  } catch {
    // tolerante
  }

  return { ok: true };
}

/**
 * Guarda la firma digital de un Director Técnico (`dt_local` o `dt_visitante`) antes de iniciar el partido.
 */
export async function guardarFirmaDtVoleyAction(input: {
  matchId: string;
  rol: RolFirmaDt;
  nombre: string;
  dataUrl: string;
}): Promise<
  | {
      ok: true;
      firma: FirmaRegistro;
      firmas: MapaFirmas;
      dtLocalFirmado: boolean;
      dtVisitanteFirmado: boolean;
      ambasFirmadas: boolean;
    }
  | { ok: false; error: string }
> {
  try {
    const perm = await verificarPermisoEscrituraPartido(input.matchId);
    if (!perm.ok) return { ok: false, error: perm.error };

    if (input.rol !== "dt_local" && input.rol !== "dt_visitante") {
      return { ok: false, error: "Rol de Director Técnico inválido." };
    }

    const admin = createLfsAdminClient();
    const subida = await persistirFirmaDigitalVoley(
      admin,
      input.matchId,
      input.rol,
      input.nombre,
      input.dataUrl
    );
    if (!subida.ok) return { ok: false, error: subida.error };

    const actual = await leerEstadoFirmasVoley(admin, input.matchId);
    const nextFirmas: MapaFirmas = {
      ...actual.firmas,
      [input.rol]: subida.registro,
    };

    const ctPatch: Record<string, unknown> = {
      [input.rol]: subida.registro.nombre,
    };

    const sync = await sincronizarFirmasEnDb(
      admin,
      input.matchId,
      nextFirmas,
      actual.sheet,
      actual.matchSheetData,
      ctPatch
    );
    if (!sync.ok) return { ok: false, error: sync.error };

    const valDt = validarFirmasDtPrePartido(nextFirmas);
    revalidarRutasVoley(input.matchId);

    return {
      ok: true,
      firma: subida.registro,
      firmas: nextFirmas,
      dtLocalFirmado: valDt.dtLocalFirmado,
      dtVisitanteFirmado: valDt.dtVisitanteFirmado,
      ambasFirmadas: valDt.ok,
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al guardar la firma del DT.",
    };
  }
}

/**
 * Guarda una o ambas firmas digitales de los Directores Técnicos (Local y Visitante) en lote.
 */
export async function guardarFirmasDtPrePartidoVoleyAction(input: {
  matchId: string;
  dtLocal?: { nombre: string; dataUrl?: string | null };
  dtVisitante?: { nombre: string; dataUrl?: string | null };
}): Promise<
  | {
      ok: true;
      firmas: MapaFirmas;
      dtLocalFirmado: boolean;
      dtVisitanteFirmado: boolean;
      ambasFirmadas: boolean;
    }
  | { ok: false; error: string }
> {
  try {
    const perm = await verificarPermisoEscrituraPartido(input.matchId);
    if (!perm.ok) return { ok: false, error: perm.error };

    const admin = createLfsAdminClient();
    const actual = await leerEstadoFirmasVoley(admin, input.matchId);
    const nextFirmas: MapaFirmas = { ...actual.firmas };
    const ctPatch: Record<string, unknown> = {};

    const procesar = async (
      rol: RolFirmaDt,
      entrada?: { nombre: string; dataUrl?: string | null }
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!entrada) return { ok: true };
      const nombreLimpio = limpiarTextoArbitral(entrada.nombre, 100);
      if (entrada.dataUrl && entrada.dataUrl.trim().length > 0) {
        const res = await persistirFirmaDigitalVoley(
          admin,
          input.matchId,
          rol,
          nombreLimpio,
          entrada.dataUrl
        );
        if (!res.ok) return { ok: false, error: res.error };
        nextFirmas[rol] = res.registro;
        ctPatch[rol] = res.registro.nombre;
      } else if (nextFirmas[rol]?.firmo && nombreLimpio) {
        nextFirmas[rol] = { ...nextFirmas[rol]!, nombre: nombreLimpio };
        ctPatch[rol] = nombreLimpio;
      }
      return { ok: true };
    };

    const rLocal = await procesar("dt_local", input.dtLocal);
    if (!rLocal.ok) return rLocal;
    const rVisita = await procesar("dt_visitante", input.dtVisitante);
    if (!rVisita.ok) return rVisita;

    const sync = await sincronizarFirmasEnDb(
      admin,
      input.matchId,
      nextFirmas,
      actual.sheet,
      actual.matchSheetData,
      Object.keys(ctPatch).length > 0 ? ctPatch : undefined
    );
    if (!sync.ok) return { ok: false, error: sync.error };

    const valDt = validarFirmasDtPrePartido(nextFirmas);
    revalidarRutasVoley(input.matchId);

    return {
      ok: true,
      firmas: nextFirmas,
      dtLocalFirmado: valDt.dtLocalFirmado,
      dtVisitanteFirmado: valDt.dtVisitanteFirmado,
      ambasFirmadas: valDt.ok,
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al guardar las firmas de los DTs.",
    };
  }
}

export interface IniciarPartidoVoleyInput {
  matchId: string;
  formatoSets: FormatoSets;
  sets: SetVoley[];
  homeTeamId: string;
  awayTeamId: string;
  saqueTeamId: string | null;
  sheetData?: Record<string, unknown>;
}

/**
 * Pasa el partido de Voleibol a estado "EN VIVO":
 * - Valida estrictamente en servidor que ambos DTs (Local y Visitante) tengan firma digital registrada.
 * - Guarda timestamp exacto de inicio del partido (`en_vivo_desde`, `sheet_data.iniciadoAt`) y del Set 1.
 */
export async function iniciarPartidoVoleyAction(
  input: IniciarPartidoVoleyInput
): Promise<
  | { ok: true; iniciadoAt: string; sets: SetVoley[] }
  | { ok: false; error: string; faltantes?: RolFirmaDt[] }
> {
  try {
    const perm = await verificarPermisoEscrituraPartido(input.matchId);
    if (!perm.ok) return { ok: false, error: perm.error };

    const admin = createLfsAdminClient();
    const estadoFirmas = await leerEstadoFirmasVoley(admin, input.matchId);
    const valDt = validarFirmasDtPrePartido(estadoFirmas.firmas);
    if (!valDt.ok) {
      return {
        ok: false,
        error:
          valDt.error ??
          "Faltan las firmas digitales de los Directores Técnicos antes de pasar a EN VIVO.",
        faltantes: valDt.faltantes,
      };
    }

    const { data: matchRow } = await admin
      .from("matches")
      .select("en_vivo_desde, live_status, sheet_data")
      .eq("id", input.matchId)
      .maybeSingle();

    const prevSheetData = esObjetoSimple(matchRow?.sheet_data)
      ? (matchRow.sheet_data as Record<string, unknown>)
      : estadoFirmas.matchSheetData;

    const ahoraIso = new Date().toISOString();
    const iniciadoAt =
      (typeof prevSheetData.iniciadoAt === "string" && prevSheetData.iniciadoAt) ||
      (matchRow?.en_vivo_desde as string | null) ||
      ahoraIso;

    const baseSets: SetVoley[] =
      input.sets.length > 0
        ? input.sets
        : [{ numero: 1, home: 0, away: 0, finalizado: false }];

    const setsConInicio: SetVoley[] = baseSets.map((s, idx) =>
      idx === 0
        ? { ...s, iniciadoAt: s.iniciadoAt ?? iniciadoAt }
        : s
    );

    const nextSheetData: Record<string, unknown> = {
      ...prevSheetData,
      ...(input.sheetData ?? {}),
      formatoSets: input.formatoSets,
      sets: setsConInicio,
      currentSetIdx: 0,
      iniciadoAt,
      enVivo: true,
      pendienteCierreFinal: false,
      firmas: estadoFirmas.firmas,
    };

    const { error: errMatch } = await admin
      .from("matches")
      .update({
        live_status: "primer_tiempo",
        en_vivo_desde: iniciadoAt,
        reloj_iniciado_at: iniciadoAt,
        formato_sets: input.formatoSets,
        set_actual: 1,
        saque_team_id: input.saqueTeamId,
        home_score: setsConInicio.filter((s) => s.finalizado && s.home > s.away).length,
        away_score: setsConInicio.filter((s) => s.finalizado && s.away > s.home).length,
        sheet_data: nextSheetData,
      })
      .eq("id", input.matchId);

    if (errMatch) {
      await admin
        .from("matches")
        .update({
          live_status: "primer_tiempo",
          en_vivo_desde: iniciadoAt,
          reloj_iniciado_at: iniciadoAt,
        })
        .eq("id", input.matchId);
    }

    try {
      const filasSets = setsConInicio.map((s) => ({
        match_id: input.matchId,
        set_number: s.numero,
        home_points: s.home,
        away_points: s.away,
        winner_team_id: s.finalizado
          ? s.home > s.away
            ? input.homeTeamId
            : s.away > s.home
              ? input.awayTeamId
              : null
          : null,
        finalizado: s.finalizado,
        iniciado_at: s.iniciadoAt ?? iniciadoAt,
        finalizado_at: s.finalizado ? (s.finalizadoAt ?? ahoraIso) : null,
        updated_at: ahoraIso,
      }));
      await admin.from("match_sets").upsert(filasSets, { onConflict: "match_id,set_number" });
    } catch {
      // tolerante
    }

    revalidarRutasVoley(input.matchId);
    return { ok: true, iniciadoAt, sets: setsConInicio };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al iniciar el partido en vivo.",
    };
  }
}

export async function iniciarPartidoVoley(input: IniciarPartidoVoleyInput) {
  return iniciarPartidoVoleyAction(input);
}

export interface CerrarSetVoleyInput {
  matchId: string;
  formatoSets: FormatoSets;
  setIdx: number;
  sets: SetVoley[];
  homeTeamId: string;
  awayTeamId: string;
  saqueTeamId: string | null;
  sheetData?: Record<string, unknown>;
}

/**
 * Cierra el set actual guardando su parcial y duración en minutos.
 * - Si el set define el partido (ej. Bo3 2-0 / 2-1 o Bo5 3-x), NO crea un set adicional:
 *   marca `pendienteCierreFinal = true` y devuelve `cierraPartido: true` para abrir el Modal de Finalización.
 * - Si el partido continúa, agrega el siguiente set con su timestamp `iniciadoAt`.
 */
export async function cerrarSetVoleyAction(
  input: CerrarSetVoleyInput
): Promise<
  | {
      ok: true;
      cierraPartido: boolean;
      ganadorPartido: GanadorVoley | null;
      sets: SetVoley[];
      setIdx: number;
      pendienteCierreFinal: boolean;
      duracionSetMin: number | null;
    }
  | { ok: false; error: string }
> {
  try {
    const perm = await verificarPermisoEscrituraPartido(input.matchId);
    if (!perm.ok) return { ok: false, error: perm.error };

    const setActual = input.sets[input.setIdx];
    if (!setActual) {
      return { ok: false, error: "Set actual no encontrado." };
    }

    let setsGanadosLocalPrevios = 0;
    let setsGanadosVisitantePrevios = 0;
    for (let i = 0; i < input.sets.length; i += 1) {
      if (i === input.setIdx) continue;
      const s = input.sets[i];
      if (!s.finalizado) continue;
      if (s.home > s.away) setsGanadosLocalPrevios += 1;
      else if (s.away > s.home) setsGanadosVisitantePrevios += 1;
    }

    const evalCierre = evaluarCierreSetVoley({
      setsGanadosLocalPrevios,
      setsGanadosVisitantePrevios,
      bestOfSets: input.formatoSets,
      setNumeroActual: setActual.numero,
      puntosLocalActual: setActual.home,
      puntosVisitanteActual: setActual.away,
    });

    if (!evalCierre.setListoParaCerrar) {
      return {
        ok: false,
        error: `Para cerrar el Set ${setActual.numero} se necesitan ${evalCierre.puntajeObjetivo} puntos con diferencia de 2.`,
      };
    }

    const admin = createLfsAdminClient();
    const { data: matchRow } = await admin
      .from("matches")
      .select("sheet_data, en_vivo_desde")
      .eq("id", input.matchId)
      .maybeSingle();

    const prevSheetData = esObjetoSimple(matchRow?.sheet_data)
      ? (matchRow.sheet_data as Record<string, unknown>)
      : {};

    const ahoraIso = new Date().toISOString();
    const prevSetFin = input.setIdx > 0 ? input.sets[input.setIdx - 1]?.finalizadoAt : null;
    const iniciadoSetAt =
      setActual.iniciadoAt ??
      prevSetFin ??
      (typeof prevSheetData.iniciadoAt === "string" ? prevSheetData.iniciadoAt : null) ??
      (matchRow?.en_vivo_desde as string | null) ??
      ahoraIso;
    const duracionSetMin = calcularDuracionMinutos(iniciadoSetAt, ahoraIso);

    const setsCerrados: SetVoley[] = input.sets.map((s, idx) =>
      idx === input.setIdx
        ? {
            ...s,
            finalizado: true,
            iniciadoAt: iniciadoSetAt,
            finalizadoAt: ahoraIso,
            duracionMin: duracionSetMin,
          }
        : s
    );

    const setsFinales: SetVoley[] = evalCierre.cierraPartido
      ? setsCerrados.slice(0, input.setIdx + 1)
      : [
          ...setsCerrados,
          {
            numero: input.setIdx + 2,
            home: 0,
            away: 0,
            finalizado: false,
            iniciadoAt: ahoraIso,
            finalizadoAt: null,
            duracionMin: null,
          },
        ];

    const nextSetIdx = evalCierre.cierraPartido ? input.setIdx : input.setIdx + 1;
    const pendienteCierreFinal = evalCierre.cierraPartido;

    const nextSheetData: Record<string, unknown> = {
      ...prevSheetData,
      ...(input.sheetData ?? {}),
      formatoSets: input.formatoSets,
      sets: setsFinales,
      currentSetIdx: nextSetIdx,
      pendienteCierreFinal,
      ...(pendienteCierreFinal ? { setGanadorCerradoAt: ahoraIso } : {}),
    };

    await admin
      .from("matches")
      .update({
        home_score: evalCierre.setsLocalProyectado,
        away_score: evalCierre.setsVisitanteProyectado,
        formato_sets: input.formatoSets,
        set_actual: Math.min(5, Math.max(1, nextSetIdx + 1)),
        saque_team_id: input.saqueTeamId,
        sheet_data: nextSheetData,
      })
      .eq("id", input.matchId);

    try {
      const filasSets = setsFinales.map((s) => ({
        match_id: input.matchId,
        set_number: s.numero,
        home_points: s.home,
        away_points: s.away,
        winner_team_id: s.finalizado
          ? s.home > s.away
            ? input.homeTeamId
            : s.away > s.home
              ? input.awayTeamId
              : null
          : null,
        finalizado: s.finalizado,
        ...(s.iniciadoAt ? { iniciado_at: s.iniciadoAt } : {}),
        finalizado_at: s.finalizado ? (s.finalizadoAt ?? ahoraIso) : null,
        updated_at: ahoraIso,
      }));
      await admin.from("match_sets").upsert(filasSets, { onConflict: "match_id,set_number" });
    } catch {
      // tolerante
    }

    revalidarRutasVoley(input.matchId);

    return {
      ok: true,
      cierraPartido: evalCierre.cierraPartido,
      ganadorPartido: evalCierre.ganadorPartido,
      sets: setsFinales,
      setIdx: nextSetIdx,
      pendienteCierreFinal,
      duracionSetMin,
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al cerrar el set.",
    };
  }
}

export async function cerrarSetVoley(input: CerrarSetVoleyInput) {
  return cerrarSetVoleyAction(input);
}

export interface DeshacerUltimoPuntoVoleyInput {
  matchId: string;
  eventId?: string | null;
  formatoSets: FormatoSets;
  setIdx: number;
  sets: SetVoley[];
  homeTeamId: string;
  awayTeamId: string;
  saqueTeamId: string | null;
  sheetData?: Record<string, unknown>;
}

/**
 * Revierte el último punto anotado (incluso si el set ya alcanzó 25/15 ganador antes del cierre definitivo).
 */
export async function deshacerUltimoPuntoVoleyAction(
  input: DeshacerUltimoPuntoVoleyInput
): Promise<{ ok: true; sets: SetVoley[]; setIdx: number } | { ok: false; error: string }> {
  try {
    const perm = await verificarPermisoEscrituraPartido(input.matchId);
    if (!perm.ok) return { ok: false, error: perm.error };

    const admin = createLfsAdminClient();
    const { data: matchRow } = await admin
      .from("matches")
      .select("status, live_status, sheet_data")
      .eq("id", input.matchId)
      .maybeSingle();

    if (
      matchRow &&
      (matchRow.live_status === "finalizado" || matchRow.status === "jugado") &&
      !perm.esAdmin
    ) {
      return {
        ok: false,
        error: "El partido ya fue cerrado oficialmente con firmas y no se puede deshacer.",
      };
    }

    if (input.eventId) {
      await admin
        .from("match_events")
        .delete()
        .eq("id", input.eventId)
        .eq("match_id", input.matchId);
    } else {
      const { data: ultimoEv } = await admin
        .from("match_events")
        .select("id")
        .eq("match_id", input.matchId)
        .in("tipo", TIPOS_EVENTO_PUNTO_DB)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (ultimoEv?.id) {
        await admin
          .from("match_events")
          .delete()
          .eq("id", ultimoEv.id)
          .eq("match_id", input.matchId);
      }
    }

    const prevSheetData = esObjetoSimple(matchRow?.sheet_data)
      ? (matchRow.sheet_data as Record<string, unknown>)
      : {};

    const setsReabiertos: SetVoley[] = input.sets.map((s, idx) =>
      idx === input.setIdx
        ? { ...s, finalizado: false, finalizadoAt: null, duracionMin: null }
        : s
    );

    const homeSetsWon = setsReabiertos.filter((s) => s.finalizado && s.home > s.away).length;
    const awaySetsWon = setsReabiertos.filter((s) => s.finalizado && s.away > s.home).length;
    const ahoraIso = new Date().toISOString();

    await admin
      .from("matches")
      .update({
        home_score: homeSetsWon,
        away_score: awaySetsWon,
        formato_sets: input.formatoSets,
        set_actual: Math.min(5, Math.max(1, input.setIdx + 1)),
        saque_team_id: input.saqueTeamId,
        sheet_data: {
          ...prevSheetData,
          ...(input.sheetData ?? {}),
          formatoSets: input.formatoSets,
          sets: setsReabiertos,
          currentSetIdx: input.setIdx,
          pendienteCierreFinal: false,
        },
      })
      .eq("id", input.matchId);

    try {
      const filasSets = setsReabiertos.map((s) => ({
        match_id: input.matchId,
        set_number: s.numero,
        home_points: s.home,
        away_points: s.away,
        winner_team_id: s.finalizado
          ? s.home > s.away
            ? input.homeTeamId
            : s.away > s.home
              ? input.awayTeamId
              : null
          : null,
        finalizado: s.finalizado,
        ...(s.iniciadoAt ? { iniciado_at: s.iniciadoAt } : {}),
        finalizado_at: s.finalizado ? (s.finalizadoAt ?? ahoraIso) : null,
        updated_at: ahoraIso,
      }));
      await admin.from("match_sets").upsert(filasSets, { onConflict: "match_id,set_number" });
    } catch {
      // tolerante
    }

    revalidarRutasVoley(input.matchId);
    return { ok: true, sets: setsReabiertos, setIdx: input.setIdx };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al deshacer el último punto.",
    };
  }
}

export async function deshacerUltimoPuntoVoley(input: DeshacerUltimoPuntoVoleyInput) {
  return deshacerUltimoPuntoVoleyAction(input);
}

export interface FirmaEntradaVoley {
  nombre: string;
  dataUrl?: string | null;
}

export interface FinalizarPartidoVoleyConFirmasInput {
  matchId: string;
  formatoSets: FormatoSets;
  sets: SetVoley[];
  homeTeamId: string;
  awayTeamId: string;
  observaciones?: string;
  tieneSegundoArbitro?: boolean;
  modoCierre?: "normal" | "wo" | "suspendido";
  ausenteTeamId?: string | null;
  destacados?: JugadorDestacadoPartido[];
  firmas: {
    capitan_local: FirmaEntradaVoley;
    capitan_visitante: FirmaEntradaVoley;
    principal: FirmaEntradaVoley;
    segundo_arbitro?: FirmaEntradaVoley | null;
    planillero: FirmaEntradaVoley;
  };
  sheetData?: Record<string, unknown>;
}

/**
 * Cierre definitivo del partido de Voleibol con todas las firmas digitales del Modal de Finalización:
 * - Capitanes (Local y Visitante), 1.º Árbitro, 2.º Árbitro (SOLO si `tieneSegundoArbitro === true`) y Planillero.
 * - Preserva las firmas previas de los Directores Técnicos.
 * - Guarda `finalizadoAt`, duración total, `status = 'jugado'`, `live_status = 'finalizado'`, `result_confirmed = true`.
 * - Revalida todas las rutas públicas y operativas (incluyendo `/planilla-oficial/[matchId]` y `/posiciones`).
 */
export async function finalizarPartidoVoleyConFirmasAction(
  input: FinalizarPartidoVoleyConFirmasInput
): Promise<
  | {
      ok: true;
      finalizadoAt: string;
      duracionTotalMin: number | null;
      setsLocal: number;
      setsVisitante: number;
      actaUrl: string;
    }
  | { ok: false; error: string; faltantes?: RolFirma[] }
> {
  try {
    const perm = await verificarPermisoEscrituraPartido(input.matchId);
    if (!perm.ok) return { ok: false, error: perm.error };

    const admin = createLfsAdminClient();
    const [actualFirmas, { data: matchRow }, { data: segundoOficial }] = await Promise.all([
      leerEstadoFirmasVoley(admin, input.matchId),
      admin
        .from("matches")
        .select("id, competition_id, en_vivo_desde, sheet_data")
        .eq("id", input.matchId)
        .maybeSingle(),
      admin
        .from("match_officials")
        .select("id")
        .eq("match_id", input.matchId)
        .eq("rol", "segundo_arbitro")
        .eq("designacion_estado", "aceptada")
        .maybeSingle(),
    ]);

    if (!matchRow) {
      return { ok: false, error: "No se encontró el partido solicitado." };
    }

    const prevSheetData = esObjetoSimple(matchRow.sheet_data)
      ? (matchRow.sheet_data as Record<string, unknown>)
      : actualFirmas.matchSheetData;
    const rawStaff = esObjetoSimple(prevSheetData.staffArbitral)
      ? (prevSheetData.staffArbitral as Record<string, unknown>)
      : {};
    const ctPrev = actualFirmas.sheet?.cuerpo_tecnico ?? {};

    const segundoEnDb = Boolean(
      segundoOficial?.id ||
        (typeof rawStaff.segundoArbitroNombre === "string" &&
          rawStaff.segundoArbitroNombre.trim().length > 0) ||
        (typeof ctPrev.segundo_arbitro === "string" && ctPrev.segundo_arbitro.trim().length > 0)
    );
    const tieneSegundoArbitro =
      input.tieneSegundoArbitro !== undefined ? input.tieneSegundoArbitro : segundoEnDb;

    const nextFirmas: MapaFirmas = { ...actualFirmas.firmas };

    const procesarFirma = async (
      rol: RolFirma,
      entrada: FirmaEntradaVoley | null | undefined,
      obligatoria: boolean
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!entrada) {
        if (!obligatoria) return { ok: true };
        if (nextFirmas[rol]?.firmo && nextFirmas[rol]?.nombre) return { ok: true };
        return { ok: false, error: `Falta la firma obligatoria de ${ETIQUETA_ROL[rol]}.` };
      }

      const nombreLimpio = limpiarTextoArbitral(entrada.nombre, 100);
      if (entrada.dataUrl && entrada.dataUrl.trim().length > 0) {
        const res = await persistirFirmaDigitalVoley(
          admin,
          input.matchId,
          rol,
          nombreLimpio,
          entrada.dataUrl
        );
        if (!res.ok) return { ok: false, error: res.error };
        nextFirmas[rol] = res.registro;
        return { ok: true };
      }

      if (nextFirmas[rol]?.firmo && (nextFirmas[rol]?.path || nextFirmas[rol]?.dataUrl)) {
        if (nombreLimpio) {
          nextFirmas[rol] = { ...nextFirmas[rol]!, nombre: nombreLimpio };
        }
        return { ok: true };
      }

      if (obligatoria) {
        return { ok: false, error: `Falta dibujar la firma de ${ETIQUETA_ROL[rol]}.` };
      }
      return { ok: true };
    };

    const pasos: Array<[RolFirma, FirmaEntradaVoley | null | undefined, boolean]> = [
      ["capitan_local", input.firmas.capitan_local, true],
      ["capitan_visitante", input.firmas.capitan_visitante, true],
      ["principal", input.firmas.principal, true],
      ["segundo_arbitro", input.firmas.segundo_arbitro, tieneSegundoArbitro],
      ["planillero", input.firmas.planillero, true],
    ];

    for (const [rol, entrada, obligatoria] of pasos) {
      const r = await procesarFirma(rol, entrada, obligatoria);
      if (!r.ok) {
        return { ok: false, error: r.error, faltantes: [rol] };
      }
    }

    const validacionFinal = validarFirmasFinalesVoley(nextFirmas, tieneSegundoArbitro);
    if (!validacionFinal.ok) {
      return {
        ok: false,
        error: validacionFinal.error ?? "Faltan firmas obligatorias para finalizar la planilla.",
        faltantes: validacionFinal.faltantes,
      };
    }

    const modoCierre = input.modoCierre ?? "normal";
    const esSuspendido = modoCierre === "suspendido";
    const esWo = modoCierre === "wo";
    const ahoraIso = new Date().toISOString();

    let setsNormalizados: SetVoley[] = [];
    if (esWo && input.sets.length === 0 && input.ausenteTeamId) {
      const ganadorWo: LadoEquipo =
        input.ausenteTeamId === input.homeTeamId ? "away" : "home";
      setsNormalizados = generarSetsWalkoverVoley(input.formatoSets, ganadorWo, ahoraIso);
    } else {
      setsNormalizados = input.sets
        .filter((s) => s.finalizado || s.home > 0 || s.away > 0 || esSuspendido)
        .map((s, idx, arr) => {
          const iniciadoAt =
            s.iniciadoAt ??
            (idx > 0 ? arr[idx - 1]?.finalizadoAt : null) ??
            (typeof prevSheetData.iniciadoAt === "string" ? prevSheetData.iniciadoAt : null) ??
            (matchRow.en_vivo_desde as string | null) ??
            ahoraIso;
          const finalizadoAt = esSuspendido ? (s.finalizadoAt ?? null) : (s.finalizadoAt ?? ahoraIso);
          const duracionMin = s.duracionMin ?? calcularDuracionMinutos(iniciadoAt, finalizadoAt);
          return {
            ...s,
            finalizado: esSuspendido ? s.finalizado : true,
            iniciadoAt,
            finalizadoAt,
            duracionMin,
          };
        });
    }

    if (!esSuspendido && setsNormalizados.length === 0) {
      return { ok: false, error: "No hay sets jugados para cerrar el partido." };
    }

    if (!esSuspendido) {
      const ganador = partidoTieneGanador(setsNormalizados, input.formatoSets);
      if (!ganador) {
        return {
          ok: false,
          error: "Todavía ningún equipo alcanzó la cantidad de sets necesarios para ganar el partido.",
        };
      }
    }

    const setsLocal = setsNormalizados.filter((s) => s.finalizado && s.home > s.away).length;
    const setsVisitante = setsNormalizados.filter((s) => s.finalizado && s.away > s.home).length;

    const iniciadoAtPartido =
      (typeof prevSheetData.iniciadoAt === "string" && prevSheetData.iniciadoAt) ||
      (matchRow.en_vivo_desde as string | null) ||
      setsNormalizados[0]?.iniciadoAt ||
      null;
    const duracionTotalMin = calcularDuracionMinutos(iniciadoAtPartido, ahoraIso);

    const ptsLocal = esSuspendido
      ? { puntosFavor: 0, puntosContra: 0 }
      : puntosFederativosPartido(setsLocal, setsVisitante, input.formatoSets);
    const obsLimpia = (input.observaciones ?? "").trim().slice(0, 2000);
    const destacadosLimpios = Array.isArray(input.destacados)
      ? input.destacados.slice(0, MAX_DESTACADOS_PARTIDO)
      : Array.isArray(prevSheetData.destacados)
        ? (prevSheetData.destacados as JugadorDestacadoPartido[]).slice(0, MAX_DESTACADOS_PARTIDO)
        : [];

    const nextSheetData: Record<string, unknown> = {
      ...prevSheetData,
      ...(input.sheetData ?? {}),
      formatoSets: input.formatoSets,
      sets: setsNormalizados,
      currentSetIdx: Math.max(0, setsNormalizados.length - 1),
      iniciadoAt: iniciadoAtPartido,
      finalizadoAt: ahoraIso,
      duracionTotalMin,
      pendienteCierreFinal: false,
      estadoFinal: esSuspendido ? "suspendido" : esWo ? "wo" : "finalizado",
      observaciones: obsLimpia,
      firmas: nextFirmas,
      signatures: mapearFirmasAUnificado(nextFirmas),
      destacados: destacadosLimpios,
      puntosFederativosLocal: ptsLocal.puntosFavor,
      puntosFederativosVisitante: ptsLocal.puntosContra,
    };

    const statusMatchDb = esSuspendido ? "suspendido" : esWo ? "wo" : "jugado";
    const sheetStatusDb = esSuspendido ? "suspended" : "submitted";
    const liveStatusDb = esSuspendido ? "entretiempo" : "finalizado";

    const payloadMatchBase: Record<string, unknown> = {
      home_score: setsLocal,
      away_score: setsVisitante,
      status: statusMatchDb,
      live_status: liveStatusDb,
      result_confirmed: !esSuspendido,
      reloj_corriendo: false,
      reloj_iniciado_at: null,
      formato_sets: input.formatoSets,
      set_actual: Math.min(5, Math.max(1, setsNormalizados.length)),
      sheet_data: nextSheetData,
      motivo_estado: obsLimpia ? obsLimpia.slice(0, 500) : null,
      ...(input.ausenteTeamId ? { ausente_team_id: input.ausenteTeamId } : {}),
    };

    const { error: errMatchUpdate } = await admin
      .from("matches")
      .update({ ...payloadMatchBase, sheet_status: sheetStatusDb })
      .eq("id", input.matchId);

    if (errMatchUpdate) {
      const { error: errSinSheetStatus } = await admin
        .from("matches")
        .update(payloadMatchBase)
        .eq("id", input.matchId);
      if (errSinSheetStatus) {
        const { error: errFallback } = await admin
          .from("matches")
          .update({
            home_score: setsLocal,
            away_score: setsVisitante,
            status: statusMatchDb,
            live_status: liveStatusDb,
            result_confirmed: !esSuspendido,
            reloj_corriendo: false,
            reloj_iniciado_at: null,
          })
          .eq("id", input.matchId);
        if (errFallback) {
          return { ok: false, error: "No se pudo guardar el resultado definitivo del partido." };
        }
      }
    }

    // Sincronizar match_sets y eliminar cualquier set sobrante no jugado
    try {
      const filasSets = setsNormalizados.map((s) => ({
        match_id: input.matchId,
        set_number: s.numero,
        home_points: s.home,
        away_points: s.away,
        winner_team_id:
          s.home > s.away
            ? input.homeTeamId
            : s.away > s.home
              ? input.awayTeamId
              : null,
        finalizado: true,
        iniciado_at: s.iniciadoAt ?? ahoraIso,
        finalizado_at: s.finalizadoAt ?? ahoraIso,
        updated_at: ahoraIso,
      }));
      await admin.from("match_sets").upsert(filasSets, { onConflict: "match_id,set_number" });
      await admin
        .from("match_sets")
        .delete()
        .eq("match_id", input.matchId)
        .gt("set_number", setsNormalizados.length);
    } catch {
      // tolerante
    }

    const nextCt: Record<string, unknown> = {
      ...ctPrev,
      arbitro_principal_nombre: nextFirmas.principal?.nombre ?? ctPrev.arbitro_principal_nombre,
      planillero_nombre: nextFirmas.planillero?.nombre ?? ctPrev.planillero_nombre,
      ...(nextFirmas.segundo_arbitro?.nombre
        ? { segundo_arbitro: nextFirmas.segundo_arbitro.nombre }
        : {}),
    };

    if (actualFirmas.sheet?.id) {
      const nextSheetStatus =
        actualFirmas.sheet.status === "aprobada" ? "aprobada" : "confirmada";
      const { error: errSheet } = await admin
        .from("match_sheets")
        .update({
          firmas: nextFirmas,
          observaciones: obsLimpia,
          cuerpo_tecnico: nextCt,
          cerrada_por: perm.user.id,
          cerrada_at: ahoraIso,
          status: nextSheetStatus,
        })
        .eq("id", actualFirmas.sheet.id);
      if (errSheet) {
        return { ok: false, error: "No se pudieron guardar las firmas de cierre en la planilla." };
      }
    } else {
      const { error: errInsertSheet } = await admin.from("match_sheets").insert({
        match_id: input.matchId,
        firmas: nextFirmas,
        observaciones: obsLimpia,
        cuerpo_tecnico: nextCt,
        cerrada_por: perm.user.id,
        cerrada_at: ahoraIso,
        status: "confirmada",
      });
      if (errInsertSheet) {
        return { ok: false, error: "No se pudo registrar el cierre oficial de la planilla." };
      }
    }

    // Recálculo inmediato e idempotente de la tabla de posiciones (tríada competition_id + rama + category_id)
    if (!esSuspendido) {
      await recalcularPosicionesTorneoAction(
        (matchRow as { competition_id?: string | null }).competition_id ?? null
      );
    }

    await revalidarRutasPartidoYPosiciones(
      input.matchId,
      (matchRow as { competition_id?: string | null }).competition_id ?? null
    );
    revalidarRutasVoley(input.matchId);

    return {
      ok: true,
      finalizadoAt: ahoraIso,
      duracionTotalMin,
      setsLocal,
      setsVisitante,
      actaUrl: `/planilla-oficial/${input.matchId}`,
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al finalizar el partido.",
    };
  }
}

export async function finalizarPartidoVoleyConFirmas(input: FinalizarPartidoVoleyConFirmasInput) {
  return finalizarPartidoVoleyConFirmasAction(input);
}

// ============================================================================
// ACTA OFICIAL A4 DE VOLEIBOL (/planilla-oficial/[matchId])
// ============================================================================

export interface SetActaOficialVoley {
  numero: number;
  puntosLocal: number;
  puntosVisitante: number;
  finalizado: boolean;
  ganador: GanadorVoley | null;
  ganadorNombre: string | null;
  iniciadoAt: string | null;
  finalizadoAt: string | null;
  duracionMin: number | null;
}

export interface JugadorActaOficialVoley {
  id: string;
  nombre: string;
  numero: number | null;
  dni: string | null;
  esCapitan: boolean;
  esLibero: boolean;
  esTitular: boolean;
}

export interface SancionActaOficialVoley {
  id: string;
  setNumber: number;
  teamId: string;
  equipoNombre: string;
  lado: "local" | "visitante";
  playerId: string | null;
  jugadorNombre: string;
  jugadorNumero: number | null;
  sancion: TipoSancionFivb;
  etiquetaSancion: string;
  codigoSancion: string;
  scoreHome: number | null;
  scoreAway: number | null;
  marcador: string;
  createdAt: string;
}

export interface FirmaActaOficialVoley {
  rol: RolFirma;
  etiquetaRol: string;
  nombre: string;
  firmo: boolean;
  firmadoAt: string | null;
  path: string | null;
  /** Preferentemente dataURL base64 (sin CORS para imprimir y generar PDF) con fallback a signedUrl */
  imagenUrl: string | null;
  requerida: boolean;
}

export interface DatosActaOficialVoley {
  matchId: string;
  codigoActa: string;
  esVoley: boolean;
  urlValidacion: string;
  volverHref: string;
  torneo: string;
  temporada: string;
  categoria: string;
  rama: string | null;
  sede: string | null;
  sedeDireccion: string | null;
  fechaProgramada: string | null;
  iniciadoAt: string | null;
  finalizadoAt: string | null;
  duracionTotalMin: number | null;
  statusPartido: string;
  liveStatus: string;
  motivoEstado: string | null;
  ausenteNombre: string | null;
  formatoSets: FormatoSets;
  homeTeamId: string;
  awayTeamId: string;
  localNombre: string;
  visitanteNombre: string;
  setsLocal: number;
  setsVisitante: number;
  totalPuntosLocal: number;
  totalPuntosVisitante: number;
  ganador: GanadorVoley | null;
  ganadorNombre: string | null;
  sets: SetActaOficialVoley[];
  jugadoresLocal: JugadorActaOficialVoley[];
  jugadoresVisitante: JugadorActaOficialVoley[];
  cuerpoTecnico: {
    dtLocal: string;
    ayudanteLocal: string;
    dtVisitante: string;
    ayudanteVisitante: string;
  };
  arbitroPrincipalNombre: string | null;
  tieneSegundoArbitro: boolean;
  segundoArbitroNombre: string | null;
  planilleroNombre: string | null;
  sanciones: SancionActaOficialVoley[];
  observaciones: string | null;
  firmas: FirmaActaOficialVoley[];
  esAdmin: boolean;
}

async function resolverImagenFirmaParaActa(
  admin: ReturnType<typeof createLfsAdminClient>,
  firma: FirmaRegistro | undefined
): Promise<string | null> {
  if (!firma?.firmo) return null;

  if (firma.path) {
    try {
      const { data: blob } = await admin.storage
        .from("firmas-planillas")
        .download(firma.path);
      if (blob) {
        const arrayBuf = await blob.arrayBuffer();
        const base64 = Buffer.from(arrayBuf).toString("base64");
        if (base64.length > 0) {
          const mime = blob.type && blob.type.startsWith("image/") ? blob.type : "image/png";
          return `data:${mime};base64,${base64}`;
        }
      }
    } catch {
      // fallback a signedUrl
    }

    try {
      const { data: signed } = await admin.storage
        .from("firmas-planillas")
        .createSignedUrl(firma.path, 60 * 30);
      if (signed?.signedUrl) return signed.signedUrl;
    } catch {
      // fallback a dataUrl embebida
    }
  }

  if (firma.dataUrl && firma.dataUrl.startsWith("data:image/")) {
    return firma.dataUrl;
  }

  return null;
}

/**
 * Entrega el paquete completo de datos para renderizar, imprimir en A4 y exportar a PDF
 * la Planilla Oficial FVF (`/planilla-oficial/[matchId]`).
 */
export async function obtenerActaOficialVoleyAction(matchId: string): Promise<
  | { ok: true; data: DatosActaOficialVoley }
  | { ok: false; error: string; noAutorizado?: boolean }
> {
  try {
    const supabase = await createLfsServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { ok: false, error: "Iniciá sesión para ver la planilla oficial.", noAutorizado: true };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, club_id")
      .eq("id", user.id)
      .single();

    const esAdmin = profile?.role === "admin";
    const miClubId = (profile?.club_id ?? null) as string | null;

    const admin = createLfsAdminClient();

    type MatchActaRow = {
      id: string;
      competition_id: string;
      scheduled_at: string | null;
      venue_id: string | null;
      referee_id: string | null;
      status: string;
      live_status: string | null;
      home_team_id: string;
      away_team_id: string;
      home_score: number | null;
      away_score: number | null;
      motivo_estado: string | null;
      ausente_team_id: string | null;
      en_vivo_desde?: string | null;
      reloj_iniciado_at?: string | null;
      formato_sets?: number | null;
      sheet_data?: unknown;
    };

    let match: MatchActaRow | null = null;
    const { data: matchFull, error: errMatchFull } = await admin
      .from("matches")
      .select(
        `id, competition_id, scheduled_at, venue_id, referee_id, status, live_status,
         home_team_id, away_team_id, home_score, away_score, motivo_estado, ausente_team_id,
         en_vivo_desde, reloj_iniciado_at, formato_sets, sheet_data`
      )
      .eq("id", matchId)
      .maybeSingle();

    if (!errMatchFull && matchFull) {
      match = matchFull as unknown as MatchActaRow;
    } else {
      const { data: matchBase } = await admin
        .from("matches")
        .select(
          `id, competition_id, scheduled_at, venue_id, referee_id, status, live_status,
           home_team_id, away_team_id, home_score, away_score, motivo_estado, ausente_team_id,
           en_vivo_desde, reloj_iniciado_at`
        )
        .eq("id", matchId)
        .maybeSingle();
      match = (matchBase as unknown as MatchActaRow | null) ?? null;
    }

    if (!match) {
      return { ok: false, error: "No se encontró el partido solicitado." };
    }

    const [
      { data: equipos },
      { data: oficialesRaw },
      { data: venue },
      { data: arbitro },
      { data: sheet },
      torneoRes,
    ] = await Promise.all([
      admin
        .from("teams")
        .select("id, club_id, name")
        .in("id", [match.home_team_id, match.away_team_id]),
      admin
        .from("match_officials")
        .select("id, user_id, rol, designacion_estado")
        .eq("match_id", matchId),
      match.venue_id
        ? admin.from("venues").select("name, address").eq("id", match.venue_id).maybeSingle()
        : Promise.resolve({ data: null }),
      match.referee_id
        ? admin.from("profiles").select("full_name").eq("id", match.referee_id).maybeSingle()
        : Promise.resolve({ data: null }),
      admin
        .from("match_sheets")
        .select(
          "id, status, observaciones, cuerpo_tecnico, firmas, capitan_local_id, capitan_visitante_id, cerrada_at"
        )
        .eq("match_id", matchId)
        .maybeSingle(),
      (async () => {
        const { data: tFull, error: errT } = await admin
          .from("competitions")
          .select("id, name, season, category_id, rama, formato_sets")
          .eq("id", match.competition_id)
          .maybeSingle();
        if (!errT && tFull) return tFull as Record<string, unknown>;
        const { data: tBase } = await admin
          .from("competitions")
          .select("id, name, season, category_id")
          .eq("id", match.competition_id)
          .maybeSingle();
        return (tBase ?? null) as Record<string, unknown> | null;
      })(),
    ]);

    const localObj = (equipos ?? []).find((t) => t.id === match.home_team_id);
    const visitanteObj = (equipos ?? []).find((t) => t.id === match.away_team_id);
    if (!localObj || !visitanteObj) {
      return { ok: false, error: "El partido no tiene equipos válidos." };
    }

    const esOficial = (oficialesRaw ?? []).some(
      (o) => o.user_id === user.id && o.designacion_estado === "aceptada"
    );
    const esInvolucrado =
      esAdmin ||
      match.referee_id === user.id ||
      esOficial ||
      (miClubId !== null &&
        (miClubId === localObj.club_id || miClubId === visitanteObj.club_id));

    if (!esInvolucrado) {
      return { ok: false, error: "No tenés permisos para ver esta planilla oficial.", noAutorizado: true };
    }

    // Categoría + rama
    let categoriaNombre = "Primera";
    let rama: string | null =
      typeof torneoRes?.rama === "string" && torneoRes.rama.trim()
        ? torneoRes.rama.trim()
        : null;
    if (typeof torneoRes?.category_id === "string") {
      const { data: catFull, error: errCat } = await admin
        .from("categories")
        .select("name, rama")
        .eq("id", torneoRes.category_id)
        .maybeSingle();
      if (!errCat && catFull) {
        categoriaNombre = String(catFull.name ?? "Primera");
        if (!rama && typeof catFull.rama === "string" && catFull.rama.trim()) {
          rama = catFull.rama.trim();
        }
      } else {
        const { data: catBase } = await admin
          .from("categories")
          .select("name")
          .eq("id", torneoRes.category_id)
          .maybeSingle();
        if (catBase?.name) categoriaNombre = String(catBase.name);
      }
    }

    // Oficiales designados
    const oficialUserIds = (oficialesRaw ?? [])
      .filter((o) => o.designacion_estado === "aceptada")
      .map((o) => o.user_id as string);
    const { data: perfilesOficiales } = oficialUserIds.length
      ? await admin.from("profiles").select("id, full_name").in("id", oficialUserIds)
      : { data: [] };
    const nombrePorOficial = new Map(
      (perfilesOficiales ?? []).map((p) => [p.id as string, String(p.full_name ?? "").trim()])
    );

    const sheetDataObj = esObjetoSimple(match.sheet_data)
      ? (match.sheet_data as Record<string, unknown>)
      : {};
    const staffArbitral = esObjetoSimple(sheetDataObj.staffArbitral)
      ? (sheetDataObj.staffArbitral as Record<string, unknown>)
      : {};
    const ct = esObjetoSimple(sheet?.cuerpo_tecnico)
      ? (sheet.cuerpo_tecnico as Record<string, unknown>)
      : {};

    const firmasMap: MapaFirmas = {
      ...(esObjetoSimple(sheetDataObj.firmas) ? (sheetDataObj.firmas as MapaFirmas) : {}),
      ...(esObjetoSimple(sheet?.firmas) ? (sheet.firmas as MapaFirmas) : {}),
    };

    const segundoOficialRow = (oficialesRaw ?? []).find(
      (o) => o.rol === "segundo_arbitro" && o.designacion_estado === "aceptada"
    );
    const planilleroOficialRow = (oficialesRaw ?? []).find(
      (o) => o.rol === "planillero" && o.designacion_estado === "aceptada"
    );

    const arbitroPrincipalNombre =
      firmasMap.principal?.nombre ||
      (typeof staffArbitral.arbitroPrincipalNombre === "string" &&
      staffArbitral.arbitroPrincipalNombre.trim()
        ? staffArbitral.arbitroPrincipalNombre.trim()
        : null) ||
      (arbitro?.full_name ? String(arbitro.full_name).trim() : null) ||
      (typeof ct.arbitro_principal_nombre === "string" && ct.arbitro_principal_nombre.trim()
        ? ct.arbitro_principal_nombre.trim()
        : null);

    const segundoArbitroNombre =
      firmasMap.segundo_arbitro?.nombre ||
      (segundoOficialRow ? nombrePorOficial.get(segundoOficialRow.user_id as string) || null : null) ||
      (typeof staffArbitral.segundoArbitroNombre === "string" &&
      staffArbitral.segundoArbitroNombre.trim()
        ? staffArbitral.segundoArbitroNombre.trim()
        : null) ||
      (typeof ct.segundo_arbitro === "string" && ct.segundo_arbitro.trim()
        ? ct.segundo_arbitro.trim()
        : null);

    const tieneSegundoArbitro = Boolean(
      segundoArbitroNombre || firmasMap.segundo_arbitro?.firmo
    );

    const planilleroNombre =
      firmasMap.planillero?.nombre ||
      (typeof staffArbitral.planilleroNombre === "string" &&
      staffArbitral.planilleroNombre.trim()
        ? staffArbitral.planilleroNombre.trim()
        : null) ||
      (typeof ct.planillero_nombre === "string" && ct.planillero_nombre.trim()
        ? ct.planillero_nombre.trim()
        : null) ||
      (planilleroOficialRow
        ? nombrePorOficial.get(planilleroOficialRow.user_id as string) || null
        : null);

    // Sets (match_sets + sheet_data.sets)
    let dbSets: Array<{
      set_number: number;
      home_points: number;
      away_points: number;
      finalizado: boolean;
      iniciado_at?: string | null;
      finalizado_at?: string | null;
    }> = [];
    try {
      const { data: rawDbSets } = await admin
        .from("match_sets")
        .select("set_number, home_points, away_points, finalizado, iniciado_at, finalizado_at")
        .eq("match_id", matchId)
        .order("set_number", { ascending: true });
      dbSets = (rawDbSets ?? []) as typeof dbSets;
    } catch {
      dbSets = [];
    }

    const setsBase = normalizarSetsDesdeRaw(sheetDataObj.sets, dbSets);
    const localNombre = String(localObj.name);
    const visitanteNombre = String(visitanteObj.name);

    const setsActa: SetActaOficialVoley[] = setsBase.map((s) => {
      const ganadorSet: GanadorVoley | null =
        s.finalizado && s.home !== s.away ? (s.home > s.away ? "local" : "visitante") : null;
      return {
        numero: s.numero,
        puntosLocal: s.home,
        puntosVisitante: s.away,
        finalizado: s.finalizado,
        ganador: ganadorSet,
        ganadorNombre:
          ganadorSet === "local"
            ? localNombre
            : ganadorSet === "visitante"
              ? visitanteNombre
              : null,
        iniciadoAt: s.iniciadoAt ?? null,
        finalizadoAt: s.finalizadoAt ?? null,
        duracionMin: s.duracionMin ?? calcularDuracionMinutos(s.iniciadoAt, s.finalizadoAt),
      };
    });

    const totalPuntosLocal = setsActa.reduce((acc, s) => acc + s.puntosLocal, 0);
    const totalPuntosVisitante = setsActa.reduce((acc, s) => acc + s.puntosVisitante, 0);

    const setsGanadosL = setsActa.filter((s) => s.finalizado && s.puntosLocal > s.puntosVisitante).length;
    const setsGanadosV = setsActa.filter((s) => s.finalizado && s.puntosVisitante > s.puntosLocal).length;
    const setsLocal =
      setsActa.length > 0 && match.status !== "wo" ? setsGanadosL : (match.home_score ?? 0);
    const setsVisitante =
      setsActa.length > 0 && match.status !== "wo" ? setsGanadosV : (match.away_score ?? 0);

    const formatoRaw =
      match.formato_sets ??
      (typeof sheetDataObj.formatoSets === "number" ? sheetDataObj.formatoSets : null) ??
      (typeof torneoRes?.formato_sets === "number" ? torneoRes.formato_sets : null);
    const formatoSets: FormatoSets = formatoRaw === 3 ? 3 : 5;

    const ganadorGlobal: GanadorVoley | null =
      setsLocal > setsVisitante ? "local" : setsVisitante > setsLocal ? "visitante" : null;

    // Timestamps de inicio y finalización
    const iniciadoAt =
      (typeof sheetDataObj.iniciadoAt === "string" && sheetDataObj.iniciadoAt) ||
      match.en_vivo_desde ||
      setsActa[0]?.iniciadoAt ||
      match.reloj_iniciado_at ||
      match.scheduled_at ||
      null;

    const ultimoSetFin = [...setsActa]
      .reverse()
      .find((s) => Boolean(s.finalizadoAt))?.finalizadoAt;
    const finalizadoAt =
      (typeof sheetDataObj.finalizadoAt === "string" && sheetDataObj.finalizadoAt) ||
      (sheet?.cerrada_at as string | null) ||
      ultimoSetFin ||
      null;

    const duracionTotalMin =
      (typeof sheetDataObj.duracionTotalMin === "number" &&
      Number.isFinite(sheetDataObj.duracionTotalMin)
        ? sheetDataObj.duracionTotalMin
        : null) ??
      calcularDuracionMinutos(iniciadoAt, finalizadoAt) ??
      (setsActa.some((s) => typeof s.duracionMin === "number")
        ? setsActa.reduce((acc, s) => acc + (s.duracionMin ?? 0), 0)
        : null);

    // Jugadores (match_sheet_players + sheet_data + players con DNI)
    type ConvActaRow = {
      player_id: string;
      team_id: string;
      es_titular: boolean | null;
      numero_camiseta: number | null;
      es_libero?: boolean | null;
    };
    let convRows: ConvActaRow[] = [];
    if (sheet?.id) {
      const { data: convFull, error: errConv } = await admin
        .from("match_sheet_players")
        .select("player_id, team_id, es_titular, numero_camiseta, es_libero")
        .eq("sheet_id", sheet.id);
      if (!errConv && convFull) {
        convRows = convFull as unknown as ConvActaRow[];
      } else {
        const { data: convBase } = await admin
          .from("match_sheet_players")
          .select("player_id, team_id, es_titular, numero_camiseta")
          .eq("sheet_id", sheet.id);
        convRows = (convBase ?? []) as unknown as ConvActaRow[];
      }
    }

    const metaSheetJug = new Map<
      string,
      { teamId: string; nombre: string | null; numero: number | null; esLibero: boolean; esCapitan: boolean; esTitular: boolean }
    >();
    const agregarListaSheet = (lista: unknown, teamId: string, esTitular: boolean) => {
      if (!Array.isArray(lista)) return;
      for (const item of lista) {
        if (!esObjetoSimple(item) || typeof item.id !== "string") continue;
        const prev = metaSheetJug.get(item.id);
        metaSheetJug.set(item.id, {
          teamId,
          nombre:
            typeof item.nombre === "string" && item.nombre.trim()
              ? item.nombre.trim()
              : prev?.nombre ?? null,
          numero:
            typeof item.numero === "number" && Number.isFinite(item.numero)
              ? item.numero
              : prev?.numero ?? null,
          esLibero: Boolean(item.esLibero) || Boolean(prev?.esLibero),
          esCapitan: Boolean(item.esCapitan) || Boolean(prev?.esCapitan),
          esTitular: esTitular || Boolean(prev?.esTitular),
        });
      }
    };
    agregarListaSheet(sheetDataObj.posHome, match.home_team_id, true);
    agregarListaSheet(sheetDataObj.benchHome, match.home_team_id, false);
    agregarListaSheet(sheetDataObj.posAway, match.away_team_id, true);
    agregarListaSheet(sheetDataObj.benchAway, match.away_team_id, false);

    const playerIds = new Set<string>();
    for (const c of convRows) playerIds.add(c.player_id);
    for (const pid of metaSheetJug.keys()) playerIds.add(pid);

    type PlayerDniRow = {
      id: string;
      first_name: string | null;
      last_name: string | null;
      dni?: string | null;
      numero_camiseta?: number | null;
      team_id?: string | null;
    };
    const playersById = new Map<string, PlayerDniRow>();

    const cargarPlayers = async (ids: string[]) => {
      if (ids.length === 0) return;
      const { data: pFull, error: errP } = await admin
        .from("players")
        .select("id, first_name, last_name, dni, numero_camiseta, team_id")
        .in("id", ids);
      const rows = !errP && pFull
        ? (pFull as unknown as PlayerDniRow[])
        : (((
            await admin
              .from("players")
              .select("id, first_name, last_name, dni, team_id")
              .in("id", ids)
          ).data ?? []) as unknown as PlayerDniRow[]);
      for (const p of rows) playersById.set(p.id, p);
    };

    await cargarPlayers([...playerIds]);

    const capitanLocalId = (sheet?.capitan_local_id as string | null) ?? null;
    const capitanVisitanteId = (sheet?.capitan_visitante_id as string | null) ?? null;

    const mapJugadoresEquipo = new Map<string, JugadorActaOficialVoley & { teamId: string }>();
    const upsertJugadorActa = (
      pid: string,
      teamId: string,
      opts?: { numero?: number | null; esTitular?: boolean; esLibero?: boolean }
    ) => {
      const dbP = playersById.get(pid);
      const meta = metaSheetJug.get(pid);
      const prev = mapJugadoresEquipo.get(pid);
      const esLocal = teamId === match.home_team_id;
      const capId = esLocal ? capitanLocalId : capitanVisitanteId;

      const nombre =
        (dbP ? `${dbP.first_name ?? ""} ${dbP.last_name ?? ""}`.trim() : "") ||
        meta?.nombre ||
        prev?.nombre ||
        "Jugador";
      const numero =
        opts?.numero ?? meta?.numero ?? dbP?.numero_camiseta ?? prev?.numero ?? null;

      mapJugadoresEquipo.set(pid, {
        id: pid,
        teamId,
        nombre,
        numero,
        dni: dbP?.dni ?? prev?.dni ?? null,
        esCapitan: capId ? capId === pid : Boolean(meta?.esCapitan || prev?.esCapitan),
        esLibero: Boolean(opts?.esLibero || meta?.esLibero || prev?.esLibero),
        esTitular: Boolean(opts?.esTitular || meta?.esTitular || prev?.esTitular),
      });
    };

    for (const c of convRows) {
      upsertJugadorActa(c.player_id, c.team_id, {
        numero: c.numero_camiseta,
        esTitular: Boolean(c.es_titular),
        esLibero: Boolean(c.es_libero),
      });
    }
    for (const [pid, meta] of metaSheetJug.entries()) {
      upsertJugadorActa(pid, meta.teamId, {
        numero: meta.numero,
        esTitular: meta.esTitular,
        esLibero: meta.esLibero,
      });
    }

    // Fallback de plantel base desde players si algún equipo no tuvo filas en match_sheet_players ni sheet_data
    const equiposSinRoster: string[] = [];
    for (const tid of [match.home_team_id, match.away_team_id]) {
      const tiene = [...mapJugadoresEquipo.values()].some((j) => j.teamId === tid);
      if (!tiene) equiposSinRoster.push(tid);
    }
    if (equiposSinRoster.length > 0) {
      const { data: fbFull, error: errFb } = await admin
        .from("players")
        .select("id, first_name, last_name, dni, numero_camiseta, team_id")
        .in("team_id", equiposSinRoster);
      const fbRows = !errFb && fbFull
        ? (fbFull as unknown as PlayerDniRow[])
        : (((
            await admin
              .from("players")
              .select("id, first_name, last_name, dni, team_id")
              .in("team_id", equiposSinRoster)
          ).data ?? []) as unknown as PlayerDniRow[]);
      for (const p of fbRows) {
        if (!p.team_id) continue;
        playersById.set(p.id, p);
        upsertJugadorActa(p.id, p.team_id, {
          numero: p.numero_camiseta ?? null,
          esTitular: false,
          esLibero: false,
        });
      }
    }

    const ordenarJugadoresActa = (a: JugadorActaOficialVoley, b: JugadorActaOficialVoley) => {
      const numDiff = (a.numero ?? 999) - (b.numero ?? 999);
      if (numDiff !== 0) return numDiff;
      return a.nombre.localeCompare(b.nombre, "es");
    };

    const jugadoresLocal: JugadorActaOficialVoley[] = [...mapJugadoresEquipo.values()]
      .filter((j) => j.teamId === match.home_team_id)
      .map(({ teamId: _t, ...rest }) => {
        void _t;
        return rest;
      })
      .sort(ordenarJugadoresActa);

    const jugadoresVisitante: JugadorActaOficialVoley[] = [...mapJugadoresEquipo.values()]
      .filter((j) => j.teamId === match.away_team_id)
      .map(({ teamId: _t, ...rest }) => {
        void _t;
        return rest;
      })
      .sort(ordenarJugadoresActa);

    // Sanciones disciplinarias (sheet_data.sanciones + match_events)
    const { data: evsMatch } = await admin
      .from("match_events")
      .select("id, tipo, team_id, player_id, set_number, created_at")
      .eq("match_id", matchId)
      .order("created_at", { ascending: true });

    const eventosCron = (evsMatch ?? []) as Array<{
      id: string;
      tipo: string;
      team_id: string;
      player_id: string | null;
      set_number?: number | null;
      created_at: string;
    }>;

    // Completar nombres de jugadores sancionados que no estuvieran en el mapa
    const idsSancFaltantes = eventosCron
      .filter((e) => MAPA_DB_A_SANCION[e.tipo] && e.player_id && !playersById.has(e.player_id))
      .map((e) => e.player_id as string);
    if (idsSancFaltantes.length > 0) {
      await cargarPlayers([...new Set(idsSancFaltantes)]);
    }

    const sancionesSheetRaw = Array.isArray(sheetDataObj.sanciones)
      ? (sheetDataObj.sanciones as RegistroSancionVoley[])
      : [];

    const sancionesPorId = new Map<string, SancionActaOficialVoley>();

    for (const s of sancionesSheetRaw) {
      if (!s || !s.sancion) continue;
      const metaSanc = ETIQUETA_SANCION_FIVB[s.sancion] ?? ETIQUETA_SANCION_FIVB.amarilla;
      const esLocal = s.teamId === match.home_team_id || s.lado === "home";
      const jugInfo = s.playerId ? mapJugadoresEquipo.get(s.playerId) : undefined;
      sancionesPorId.set(s.id, {
        id: s.id,
        setNumber: s.setNumber || 1,
        teamId: s.teamId,
        equipoNombre: s.equipoNombre || (esLocal ? localNombre : visitanteNombre),
        lado: esLocal ? "local" : "visitante",
        playerId: s.playerId ?? null,
        jugadorNombre: s.jugadorNombre || jugInfo?.nombre || "Cuerpo Técnico / Equipo",
        jugadorNumero: s.jugadorNumero ?? jugInfo?.numero ?? null,
        sancion: s.sancion,
        etiquetaSancion: metaSanc.titulo,
        codigoSancion: metaSanc.codigo,
        scoreHome: typeof s.scoreHome === "number" ? s.scoreHome : null,
        scoreAway: typeof s.scoreAway === "number" ? s.scoreAway : null,
        marcador:
          s.marcador ||
          (typeof s.scoreHome === "number" && typeof s.scoreAway === "number"
            ? `${s.scoreHome} - ${s.scoreAway}`
            : "—"),
        createdAt: s.createdAt || "",
      });
    }

    // Reconstruir marcador al momento de la sanción para sanciones guardadas solo en match_events
    const puntosPorSet = new Map<number, { home: number; away: number }>();
    for (const ev of eventosCron) {
      const setNum = ev.set_number ?? 1;
      const actualSetScore = puntosPorSet.get(setNum) ?? { home: 0, away: 0 };

      if (TIPOS_EVENTO_PUNTO_DB.includes(ev.tipo)) {
        if (ev.team_id === match.home_team_id) actualSetScore.home += 1;
        else if (ev.team_id === match.away_team_id) actualSetScore.away += 1;
        puntosPorSet.set(setNum, actualSetScore);
        continue;
      }

      const tipoSanc = MAPA_DB_A_SANCION[ev.tipo];
      if (!tipoSanc) continue;
      if (sancionesPorId.has(ev.id)) continue;

      const metaSanc = ETIQUETA_SANCION_FIVB[tipoSanc];
      const esLocal = ev.team_id === match.home_team_id;
      const jugMap = ev.player_id ? mapJugadoresEquipo.get(ev.player_id) : undefined;
      const jugDb = ev.player_id ? playersById.get(ev.player_id) : undefined;
      const jugNombre =
        jugMap?.nombre ||
        (jugDb ? `${jugDb.first_name ?? ""} ${jugDb.last_name ?? ""}`.trim() : "") ||
        "Cuerpo Técnico / Equipo";

      sancionesPorId.set(ev.id, {
        id: ev.id,
        setNumber: setNum,
        teamId: ev.team_id,
        equipoNombre: esLocal ? localNombre : visitanteNombre,
        lado: esLocal ? "local" : "visitante",
        playerId: ev.player_id,
        jugadorNombre: jugNombre,
        jugadorNumero: jugMap?.numero ?? jugDb?.numero_camiseta ?? null,
        sancion: tipoSanc,
        etiquetaSancion: metaSanc.titulo,
        codigoSancion: metaSanc.codigo,
        scoreHome: actualSetScore.home,
        scoreAway: actualSetScore.away,
        marcador: `${actualSetScore.home} - ${actualSetScore.away}`,
        createdAt: ev.created_at,
      });
    }

    const sanciones = [...sancionesPorId.values()].sort(
      (a, b) => a.setNumber - b.setNumber || a.createdAt.localeCompare(b.createdAt)
    );

    // Firmas digitales renderizables (dataURL o signedURL)
    const rolesActa: RolFirma[] = [
      "capitan_local",
      "capitan_visitante",
      "dt_local",
      "dt_visitante",
      "principal",
      ...(tieneSegundoArbitro ? (["segundo_arbitro"] as RolFirma[]) : []),
      "planillero",
    ];

    const capitanLocalObj = jugadoresLocal.find((j) => j.esCapitan);
    const capitanVisitanteObj = jugadoresVisitante.find((j) => j.esCapitan);

    const nombreDefaultRol = (rol: RolFirma): string => {
      switch (rol) {
        case "capitan_local":
          return capitanLocalObj?.nombre ?? "";
        case "capitan_visitante":
          return capitanVisitanteObj?.nombre ?? "";
        case "dt_local":
          return (typeof ct.dt_local === "string" ? ct.dt_local : "") || "";
        case "dt_visitante":
          return (typeof ct.dt_visitante === "string" ? ct.dt_visitante : "") || "";
        case "principal":
          return arbitroPrincipalNombre ?? "";
        case "segundo_arbitro":
          return segundoArbitroNombre ?? "";
        case "planillero":
          return planilleroNombre ?? "";
      }
    };

    const firmasActa: FirmaActaOficialVoley[] = await Promise.all(
      rolesActa.map(async (rol) => {
        const reg = firmasMap[rol];
        const imagenUrl = await resolverImagenFirmaParaActa(admin, reg);
        return {
          rol,
          etiquetaRol: ETIQUETA_ROL[rol],
          nombre: reg?.nombre?.trim() || nombreDefaultRol(rol),
          firmo: Boolean(reg?.firmo && (imagenUrl || reg.path || reg.dataUrl)),
          firmadoAt: reg?.firmadoAt ?? null,
          path: reg?.path ?? null,
          imagenUrl,
          requerida: rol !== "segundo_arbitro" || tieneSegundoArbitro,
        };
      })
    );

    const tieneEventosFutsal = eventosCron.some(
      (e) => e.tipo === "gol" || e.tipo === "gol_en_contra"
    );
    const esVoley =
      setsActa.length > 0 ||
      eventosCron.some((e) => TIPOS_EVENTO_PUNTO_DB.includes(e.tipo)) ||
      match.formato_sets === 3 ||
      match.formato_sets === 5 ||
      !tieneEventosFutsal;

    const temporada = String(torneoRes?.season ?? new Date().getFullYear());
    const codigoActa = `FVF-${temporada}-${matchId.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://liga-futsal-ushuaia.app").replace(
      /\/+$/,
      ""
    );

    const observaciones =
      (sheet?.observaciones as string | null) ||
      (typeof sheetDataObj.observaciones === "string" ? sheetDataObj.observaciones : null) ||
      null;

    const ausenteNombre =
      match.ausente_team_id === match.home_team_id
        ? localNombre
        : match.ausente_team_id === match.away_team_id
          ? visitanteNombre
          : null;

    const datos: DatosActaOficialVoley = {
      matchId,
      codigoActa,
      esVoley,
      urlValidacion: `${siteUrl}/en-vivo/${matchId}`,
      volverHref: esAdmin ? `/admin/planillas/${matchId}` : `/arbitro/planillas/${matchId}`,
      torneo: String(torneoRes?.name ?? "Torneo Oficial FVF"),
      temporada,
      categoria: categoriaNombre,
      rama,
      sede: venue?.name ? String(venue.name) : null,
      sedeDireccion: venue?.address ? String(venue.address) : null,
      fechaProgramada: match.scheduled_at,
      iniciadoAt,
      finalizadoAt,
      duracionTotalMin,
      statusPartido: match.status,
      liveStatus: match.live_status ?? "sin_iniciar",
      motivoEstado: match.motivo_estado,
      ausenteNombre,
      formatoSets,
      homeTeamId: match.home_team_id,
      awayTeamId: match.away_team_id,
      localNombre,
      visitanteNombre,
      setsLocal,
      setsVisitante,
      totalPuntosLocal,
      totalPuntosVisitante,
      ganador: ganadorGlobal,
      ganadorNombre:
        ganadorGlobal === "local"
          ? localNombre
          : ganadorGlobal === "visitante"
            ? visitanteNombre
            : null,
      sets: setsActa,
      jugadoresLocal,
      jugadoresVisitante,
      cuerpoTecnico: {
        dtLocal:
          firmasMap.dt_local?.nombre?.trim() ||
          (typeof ct.dt_local === "string" ? ct.dt_local.trim() : ""),
        ayudanteLocal: typeof ct.ayudante_local === "string" ? ct.ayudante_local.trim() : "",
        dtVisitante:
          firmasMap.dt_visitante?.nombre?.trim() ||
          (typeof ct.dt_visitante === "string" ? ct.dt_visitante.trim() : ""),
        ayudanteVisitante:
          typeof ct.ayudante_visitante === "string" ? ct.ayudante_visitante.trim() : "",
      },
      arbitroPrincipalNombre,
      tieneSegundoArbitro,
      segundoArbitroNombre,
      planilleroNombre,
      sanciones,
      observaciones,
      firmas: firmasActa,
      esAdmin,
    };

    return { ok: true, data: datos };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Error inesperado al cargar la planilla oficial.",
    };
  }
}

export interface DetalleResultadoCompartible {
  matchId: string;
  torneo: string;
  categoria: string;
  rama: "femenino" | "masculino" | "mixto";
  sede: string;
  fechaProgramada: string | null;
  status: string;
  homeTeamId: string;
  awayTeamId: string;
  homeNombre: string;
  awayNombre: string;
  homeEscudo: string | null;
  awayEscudo: string | null;
  homeScore: number;
  awayScore: number;
  setScores: string[];
  firstRefereeName: string;
  secondRefereeName: string | null;
  scorerName: string | null;
  destacados: JugadorDestacadoPartido[];
  homologadoPorAdmin: boolean;
  selloHomologacion: string | null;
}

/**
 * Devuelve todos los datos del partido para el Modal de Resultados y Placa Deportiva Compartible
 * (Designaciones Arbitrales y Portal de Clubes), incluyendo escudos, parciales por set,
 * autoridades y las hasta 4 tarjetas de Jugadores Destacados del encuentro.
 */
export async function obtenerDetalleResultadoCompartibleAction(
  matchId: string
): Promise<{ ok: true; data: DetalleResultadoCompartible } | { ok: false; error: string }> {
  try {
    const supabase = await createLfsServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false, error: "Iniciá sesión para ver el detalle del partido." };

    const admin = createLfsAdminClient();

    const [{ data: match }, { data: setsDb }, { data: sheet }, { data: oficiales }] =
      await Promise.all([
        admin
          .from("matches")
          .select(
            "id, competition_id, home_team_id, away_team_id, home_score, away_score, status, scheduled_at, venue_id, referee_id, sheet_data, competitions(name, rama, categories(name)), venues(name)"
          )
          .eq("id", matchId)
          .single(),
        admin
          .from("match_sets")
          .select("set_number, home_points, away_points")
          .eq("match_id", matchId)
          .order("set_number", { ascending: true }),
        admin
          .from("match_sheets")
          .select("cuerpo_tecnico, firmas")
          .eq("match_id", matchId)
          .maybeSingle(),
        admin
          .from("match_officials")
          .select("rol, designacion_estado, user_id, profiles(full_name)")
          .eq("match_id", matchId),
      ]);

    if (!match) return { ok: false, error: "No se encontró el partido solicitado." };

    const [{ data: equipos }, { data: arbPrincipal }] = await Promise.all([
      admin
        .from("teams")
        .select("id, name, club_id, clubs(name, logo_url)")
        .in("id", [match.home_team_id, match.away_team_id]),
      match.referee_id
        ? admin.from("profiles").select("full_name").eq("id", match.referee_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const eqHome = (equipos ?? []).find((e) => e.id === match.home_team_id);
    const eqAway = (equipos ?? []).find((e) => e.id === match.away_team_id);
    const clubHome = eqHome?.clubs as unknown as { name?: string; logo_url?: string | null } | null;
    const clubAway = eqAway?.clubs as unknown as { name?: string; logo_url?: string | null } | null;

    const homeNombre = eqHome?.name ?? clubHome?.name ?? "Local";
    const awayNombre = eqAway?.name ?? clubAway?.name ?? "Visitante";
    const homeEscudo = clubHome?.logo_url ?? null;
    const awayEscudo = clubAway?.logo_url ?? null;

    const comp = match.competitions as unknown as {
      name?: string;
      rama?: string;
      categories?: { name?: string } | null;
    } | null;
    const venue = match.venues as unknown as { name?: string } | null;
    const ramaRaw = comp?.rama;
    const rama: "femenino" | "masculino" | "mixto" =
      ramaRaw === "femenino" || ramaRaw === "masculino" ? ramaRaw : "mixto";

    const sheetData = esObjetoSimple(match.sheet_data)
      ? (match.sheet_data as Record<string, unknown>)
      : {};
    const staffArb = esObjetoSimple(sheetData.staffArbitral)
      ? (sheetData.staffArbitral as Record<string, unknown>)
      : {};
    const ct = esObjetoSimple(sheet?.cuerpo_tecnico)
      ? (sheet?.cuerpo_tecnico as Record<string, unknown>)
      : {};
    const firmasObj = esObjetoSimple(sheet?.firmas)
      ? (sheet?.firmas as Record<string, { nombre?: string }>)
      : esObjetoSimple(sheetData.firmas)
        ? (sheetData.firmas as Record<string, { nombre?: string }>)
        : {};

    // Parciales por set
    let setScores: string[] = [];
    if (setsDb && setsDb.length > 0) {
      setScores = setsDb.map((s) => `${Number(s.home_points ?? 0)}-${Number(s.away_points ?? 0)}`);
    } else if (Array.isArray(sheetData.sets) && sheetData.sets.length > 0) {
      setScores = (sheetData.sets as Array<{ home?: number; away?: number }>).map(
        (s) => `${Number(s.home ?? 0)}-${Number(s.away ?? 0)}`
      );
    }

    // Resolución prioritaria de autoridades
    const of2 = (oficiales ?? []).find(
      (o) => o.rol === "segundo_arbitro" && o.designacion_estado === "aceptada"
    );
    const ofPlan = (oficiales ?? []).find(
      (o) => o.rol === "planillero" && o.designacion_estado === "aceptada"
    );

    const firstRefereeName =
      firmasObj.principal?.nombre?.trim() ||
      (typeof staffArb.arbitroPrincipalNombre === "string" && staffArb.arbitroPrincipalNombre.trim()) ||
      (typeof ct.arbitro_principal_nombre === "string" && ct.arbitro_principal_nombre.trim()) ||
      arbPrincipal?.full_name?.trim() ||
      "Sin designar";

    const secondRefereeName =
      firmasObj.segundo_arbitro?.nombre?.trim() ||
      ((of2?.profiles as unknown as { full_name?: string } | null)?.full_name?.trim() ?? "") ||
      (typeof staffArb.segundoArbitroNombre === "string" && staffArb.segundoArbitroNombre.trim()) ||
      (typeof ct.segundo_arbitro === "string" && ct.segundo_arbitro.trim()) ||
      null;

    const scorerName =
      firmasObj.planillero?.nombre?.trim() ||
      ((ofPlan?.profiles as unknown as { full_name?: string } | null)?.full_name?.trim() ?? "") ||
      (typeof staffArb.planilleroNombre === "string" && staffArb.planilleroNombre.trim()) ||
      (typeof ct.planillero_nombre === "string" && ct.planillero_nombre.trim()) ||
      null;

    // 4 Jugadores destacados (con fallback automático al Top 4 de anotadores si no fueron marcados manualmente)
    let destacados: JugadorDestacadoPartido[] = [];
    if (Array.isArray(sheetData.destacados) && sheetData.destacados.length > 0) {
      destacados = (sheetData.destacados as JugadorDestacadoPartido[])
        .slice(0, MAX_DESTACADOS_PARTIDO)
        .map((d) => ({
          ...d,
          escudoUrl: d.escudoUrl ?? (d.lado === "home" ? homeEscudo : awayEscudo),
        }));
    } else if (Array.isArray(sheetData.pointEvents) && sheetData.pointEvents.length > 0) {
      const conteo = new Map<string, number>();
      for (const ev of sheetData.pointEvents as Array<{
        scorerPlayerId?: string | null;
        origen?: string;
      }>) {
        if (ev.scorerPlayerId && ev.origen !== "error_rival") {
          conteo.set(ev.scorerPlayerId, (conteo.get(ev.scorerPlayerId) ?? 0) + 1);
        }
      }
      const topIds = Array.from(conteo.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_DESTACADOS_PARTIDO)
        .map(([id]) => id);

      if (topIds.length > 0) {
        const rosters: Array<{ j: JugadorCanchaVoley; lado: LadoEquipo }> = [
          ...((Array.isArray(sheetData.posHome) ? sheetData.posHome : []) as (JugadorCanchaVoley | null)[])
            .filter((p): p is JugadorCanchaVoley => Boolean(p))
            .map((j) => ({ j, lado: "home" as const })),
          ...((Array.isArray(sheetData.benchHome) ? sheetData.benchHome : []) as JugadorCanchaVoley[]).map(
            (j) => ({ j, lado: "home" as const })
          ),
          ...((Array.isArray(sheetData.posAway) ? sheetData.posAway : []) as (JugadorCanchaVoley | null)[])
            .filter((p): p is JugadorCanchaVoley => Boolean(p))
            .map((j) => ({ j, lado: "away" as const })),
          ...((Array.isArray(sheetData.benchAway) ? sheetData.benchAway : []) as JugadorCanchaVoley[]).map(
            (j) => ({ j, lado: "away" as const })
          ),
        ];

        for (const pid of topIds) {
          const enc = rosters.find((r) => r.j.id === pid);
          if (enc) {
            destacados.push({
              playerId: enc.j.id,
              teamId: enc.lado === "home" ? match.home_team_id : match.away_team_id,
              lado: enc.lado,
              equipoNombre: enc.lado === "home" ? homeNombre : awayNombre,
              nombre: enc.j.nombre,
              numero: enc.j.numero,
              fotoUrl: enc.j.fotoUrl ?? null,
              escudoUrl: enc.lado === "home" ? homeEscudo : awayEscudo,
            });
          }
        }
      }
    }

    const closedBy = esObjetoSimple(sheetData.closed_by)
      ? (sheetData.closed_by as Record<string, unknown>)
      : null;

    return {
      ok: true,
      data: {
        matchId: match.id,
        torneo: comp?.name ?? "Torneo Oficial FVF",
        categoria: comp?.categories?.name ?? "Voleibol",
        rama,
        sede: venue?.name ?? "Sin sede",
        fechaProgramada: match.scheduled_at,
        status: match.status,
        homeTeamId: match.home_team_id,
        awayTeamId: match.away_team_id,
        homeNombre,
        awayNombre,
        homeEscudo,
        awayEscudo,
        homeScore: Number(match.home_score ?? 0),
        awayScore: Number(match.away_score ?? 0),
        setScores,
        firstRefereeName,
        secondRefereeName,
        scorerName,
        destacados,
        homologadoPorAdmin: Boolean(closedBy?.method === "admin_override"),
        selloHomologacion: typeof closedBy?.seal === "string" ? closedBy.seal : null,
      },
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "No se pudo cargar el resumen del partido.",
    };
  }
}
