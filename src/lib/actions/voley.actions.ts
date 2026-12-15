"use server";

import { revalidatePath } from "next/cache";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { createLfsAdminClient } from "@/lib/infrastructure/supabase/admin";
import {
  calcularEstadisticasPartidoVoley,
  filtrarEstadisticasPorPermiso,
  type EventoPuntoVoley,
  type EstadisticasPartidoCompletas,
  type FormatoSets,
  type OrigenPuntoVoley,
  type PerfilJugadorEstadistica,
  type SetVoley,
  type TipoSancionFivb,
} from "@/lib/core/rules/voleyRules";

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

async function verificarPermisoEscrituraPartido(matchId: string) {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Sesión expirada. Iniciá sesión nuevamente." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role === "admin") {
    return { ok: true as const, supabase, user };
  }

  const { data: match } = await supabase
    .from("matches")
    .select("referee_id")
    .eq("id", matchId)
    .single();

  if (match?.referee_id === user.id) {
    return { ok: true as const, supabase, user };
  }

  const { data: oficial } = await supabase
    .from("match_officials")
    .select("id")
    .eq("match_id", matchId)
    .eq("user_id", user.id)
    .eq("designacion_estado", "aceptada")
    .maybeSingle();

  if (oficial) {
    return { ok: true as const, supabase, user };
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

  // Mapear statusPartido respetando CHECK de DB:
  // matches.status IN ('programado', 'suspendido', 'jugado', 'wo')
  // matches.live_status IN ('sin_iniciar', 'pre_partido', 'primer_tiempo', 'entretiempo', 'segundo_tiempo', 'finalizado')
  let nextStatusDb: "programado" | "suspendido" | "jugado" | "wo" | undefined;
  let nextLiveStatus: "primer_tiempo" | "finalizado" | undefined;
  let nextEnVivoDesde: string | undefined;

  if (params.statusPartido === "en_curso") {
    nextLiveStatus = "primer_tiempo";
    if (!currentEnVivoDesde) nextEnVivoDesde = ahoraIso;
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
      finalizado_at: s.finalizado ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }));
    if (filasSets.length > 0) {
      await admin.from("match_sets").upsert(filasSets, { onConflict: "match_id,set_number" });
    }
  } catch {
    // La migración SQL puede aplicarse después sin romper el guardado
  }

  revalidatePath(`/arbitro/planillas/${params.matchId}`);
  revalidatePath(`/admin/planillas/${params.matchId}`);
  revalidatePath(`/club/partidos/${params.matchId}`);
  revalidatePath(`/en-vivo/${params.matchId}`);
  revalidatePath("/en-vivo");
  revalidatePath("/");
  revalidatePath("/fixture");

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
}) {
  const perm = await verificarPermisoEscrituraPartido(input.matchId);
  if (!perm.ok) return { ok: false, error: perm.error };

  const mapa: Record<TipoSancionFivb, string> = {
    amarilla: "tarjeta_amarilla",
    roja: "tarjeta_roja",
    expulsion_set: "expulsion_set",
    descalificacion: "descalificacion",
  };

  const admin = createLfsAdminClient();
  await admin.from("match_events").insert({
    match_id: input.matchId,
    team_id: input.teamId,
    player_id: input.playerId,
    tipo: mapa[input.sancion],
    set_number: input.setNumber,
    created_by: perm.user.id,
  });

  revalidatePath(`/arbitro/planillas/${input.matchId}`);
  return { ok: true };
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

/**
 * Lee `matches.sheet_data` (y fallback en `match_sheets.cuerpo_tecnico`) de forma segura
 * para hidratar `staffConfirmado`, `staffArbitral`, `teamColors` y `formatoSets` al recargar
 * `/arbitro/planillas/[matchId]`.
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

    const { data: matchRow, error: errMatch } = await admin
      .from("matches")
      .select("sheet_data, formato_sets")
      .eq("id", matchId)
      .maybeSingle();

    if (!errMatch && matchRow) {
      if (
        matchRow.sheet_data &&
        typeof matchRow.sheet_data === "object" &&
        !Array.isArray(matchRow.sheet_data)
      ) {
        sheetData = matchRow.sheet_data as Record<string, unknown>;
      }
      if (matchRow.formato_sets === 3 || matchRow.formato_sets === 5) {
        formatoSets = matchRow.formato_sets;
      }
    }

    if (!formatoSets && (sheetData.formatoSets === 3 || sheetData.formatoSets === 5)) {
      formatoSets = sheetData.formatoSets;
    }

    const { data: sheet } = await admin
      .from("match_sheets")
      .select("staff_confirmado, cuerpo_tecnico")
      .eq("match_id", matchId)
      .maybeSingle();

    const ct =
      sheet?.cuerpo_tecnico &&
      typeof sheet.cuerpo_tecnico === "object" &&
      !Array.isArray(sheet.cuerpo_tecnico)
        ? (sheet.cuerpo_tecnico as Record<string, unknown>)
        : {};

    const rawStaff =
      sheetData.staffArbitral &&
      typeof sheetData.staffArbitral === "object" &&
      !Array.isArray(sheetData.staffArbitral)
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
      typeof rawStaff.segundoArbitroNombre === "string"
        ? rawStaff.segundoArbitroNombre
        : typeof ct.segundo_arbitro === "string"
          ? ct.segundo_arbitro
          : undefined;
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

    const rawColors =
      sheetData.teamColors &&
      typeof sheetData.teamColors === "object" &&
      !Array.isArray(sheetData.teamColors)
        ? (sheetData.teamColors as Record<string, unknown>)
        : {};

    const homeColors = esParColoresHex(rawColors.home)
      ? ([rawColors.home[0], rawColors.home[1]] as [string, string])
      : undefined;
    const awayColors = esParColoresHex(rawColors.away)
      ? ([rawColors.away[0], rawColors.away[1]] as [string, string])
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
