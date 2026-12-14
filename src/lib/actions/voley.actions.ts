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

  const updateMatch: Record<string, unknown> = {
    home_score: homeSetsWon,
    away_score: awaySetsWon,
    formato_sets: params.formatoSets,
    set_actual: Math.min(5, Math.max(1, params.setActual)),
    saque_team_id: params.saqueTeamId,
    sheet_data: params.sheetData,
  };
  if (params.statusPartido) {
    updateMatch.status = params.statusPartido;
  }

  const { error: errMatch } = await admin
    .from("matches")
    .update(updateMatch)
    .eq("id", params.matchId);

  if (errMatch) {
    // Fallback si aún no ejecutaron el SQL de columnas nuevas: guardar solo marcador
    await admin
      .from("matches")
      .update({ home_score: homeSetsWon, away_score: awaySetsWon })
      .eq("id", params.matchId);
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

  return { ok: true, eventId: data?.id as string };
}

export async function eliminarEventoVoleyAction(matchId: string, eventId: string) {
  const perm = await verificarPermisoEscrituraPartido(matchId);
  if (!perm.ok) return { ok: false, error: perm.error };

  const admin = createLfsAdminClient();
  await admin.from("match_events").delete().eq("id", eventId).eq("match_id", matchId);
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
