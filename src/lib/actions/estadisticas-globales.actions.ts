"use server";

import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { agruparEnMeses, promedioTexto } from "@/lib/core/rules/estadisticasRules";
import {
  calcularCocienteFederativo,
  puntosFederativosPartido,
} from "@/lib/core/competencias/tabla";
import type { OrigenPuntoVoley } from "@/lib/core/rules/voleyRules";

/**
 * ESTADÍSTICAS GLOBALES FVF — Voleibol (solo admin).
 *
 * · KPIs reales: jugadores, clubes, partidos, sets, puntos anotados (con desglose
 *   por fundamento: remates, bloqueos, saques/aces), sanciones FIVB (advertencias,
 *   castigos, expulsiones de set, descalificaciones), planillas, pases y recaudación.
 * · Filtro por TORNEO y/o TEMPORADA (afecta partidos, sets, puntos, sanciones,
 *   planillas, evolución y rankings; jugadores/clubes/pases/recaudación son
 *   contexto global de la federación).
 * · Rankings: máximos anotadores (con desglose de fundamentos), especialistas
 *   (remates, bloqueos, aces), sanciones FIVB por jugador + equipos más efectivos
 *   (sets / puntos federativos 3-2-1-0), fair play FIVB y sanciones por equipo.
 * · Privacidad estricta: jamás se consultan ni exponen errores individuales de
 *   jugadores (`error_player_id` / `error_team_id`) en rankings globales.
 */

// ---------------------------------------------------------------------------
// Tipos UI
// ---------------------------------------------------------------------------

export interface TorneoFiltro {
  id: string;
  nombre: string;
  categoria: string | null;
  temporada: string;
  rama?: string | null;
  formatoSets?: number | null;
}

export interface FiltrosEstadisticas {
  torneos: TorneoFiltro[];
  temporadas: string[];
}

export interface FiltroEstadisticas {
  competitionId: string | null;
  temporada: string | null;
}

export interface DesglosePuntosVoley {
  remates: number;
  bloqueos: number;
  aces: number;
  deJuego: number;
}

export interface KpisGlobales {
  jugadores: number;
  clubes: number;
  partidosJugados: number;
  setsJugados: number;
  puntosAnotados: number;
  remates: number;
  bloqueos: number;
  aces: number;
  advertencias: number;
  castigos: number;
  expulsionesSet: number;
  descalificaciones: number;
  sancionesTotales: number;
  planillasAprobadas: number;
  pasesCompletados: number;
  recaudacion: number;
}

export interface PuntoEvolucion {
  mes: string;
  etiqueta: string;
  partidos: number;
  sets: number;
  puntos: number;
}

export interface RankingJugador {
  jugadorId: string;
  nombre: string;
  equipo: string;
  valor: number;
  detalle: string;
  desglose?: DesglosePuntosVoley;
}

export interface RankingClub {
  teamId: string;
  equipo: string;
  club: string;
  valor: number;
  detalle: string;
}

export interface EstadisticasGlobales {
  kpis: KpisGlobales;
  evolucion: PuntoEvolucion[];
  maximosAnotadores: RankingJugador[];
  mejoresRematadores: RankingJugador[];
  mejoresBloqueadores: RankingJugador[];
  mejoresSacadores: RankingJugador[];
  sancionesJugadores: RankingJugador[];
  equiposMasEfectivos: RankingClub[];
  clubesFairPlay: RankingClub[];
  sancionesEquipos: RankingClub[];
}

// ---------------------------------------------------------------------------
// Helpers internos
// ---------------------------------------------------------------------------

async function requerirAdmin() {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("No hay una sesión activa.");
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profile?.role !== "admin") throw new Error("Solo la federación puede hacer esto.");
  return { supabase, user };
}

interface FilaMatch {
  id: string;
  competition_id: string;
  home_team_id: string;
  away_team_id: string;
  home_score: number | null;
  away_score: number | null;
  formato_sets?: number | null;
  sheet_data?: Record<string, unknown> | null;
  status: string;
  result_confirmed: boolean;
  scheduled_at: string | null;
  competitions: unknown;
}

interface CompEmbed {
  name: string;
  season: string;
  categories: { name: string } | null;
}

interface EventoMinimo {
  tipo: string;
  origen_punto?: string | null;
  team_id: string;
  player_id: string | null;
  match_id: string;
}

interface SetRow {
  match_id: string;
  set_number: number;
  home_points: number;
  away_points: number;
  finalizado: boolean;
}

function compDe(m: FilaMatch): CompEmbed | null {
  const c = m.competitions as CompEmbed | CompEmbed[] | null;
  if (!c) return null;
  return Array.isArray(c) ? (c[0] ?? null) : c;
}

const esJugado = (m: FilaMatch) =>
  m.result_confirmed || m.status === "jugado" || m.status === "wo" || m.status === "finalizado";

type OrigenClasificado = OrigenPuntoVoley | "legacy_punto" | null;

function clasificarOrigenPunto(ev: EventoMinimo): OrigenClasificado {
  if (
    ev.origen_punto === "saque_ace" ||
    ev.origen_punto === "bloqueo" ||
    ev.origen_punto === "remate" ||
    ev.origen_punto === "de_juego" ||
    ev.origen_punto === "error_rival"
  ) {
    return ev.origen_punto;
  }
  switch (ev.tipo) {
    case "punto_saque":
      return "saque_ace";
    case "punto_bloqueo":
      return "bloqueo";
    case "punto_remate":
      return "remate";
    case "punto_juego":
      return "de_juego";
    case "punto_error_rival":
      return "error_rival";
    case "gol":
      return "legacy_punto";
    default:
      return null;
  }
}

type CategoriaSancion = "advertencia" | "castigo" | "expulsion_set" | "descalificacion" | null;

function clasificarSancionFivb(tipo: string): CategoriaSancion {
  switch (tipo) {
    case "tarjeta_amarilla":
    case "amarilla":
      return "advertencia";
    case "tarjeta_roja":
    case "roja":
      return "castigo";
    case "expulsion_set":
      return "expulsion_set";
    case "descalificacion":
      return "descalificacion";
    default:
      return null;
  }
}

interface AcumuladoSanciones {
  advertencias: number;
  castigos: number;
  expulsionesSet: number;
  descalificaciones: number;
}

function puntajeSancionFivb(s: AcumuladoSanciones): number {
  return s.advertencias * 1 + s.castigos * 2 + s.expulsionesSet * 3 + s.descalificaciones * 4;
}

function totalSancionesFivb(s: AcumuladoSanciones): number {
  return s.advertencias + s.castigos + s.expulsionesSet + s.descalificaciones;
}

function textoSancionesFivb(s: AcumuladoSanciones): string {
  const partes: string[] = [];
  if (s.advertencias > 0) partes.push(`${s.advertencias} Adv`);
  if (s.castigos > 0) partes.push(`${s.castigos} Cast`);
  if (s.expulsionesSet > 0) partes.push(`${s.expulsionesSet} Exp. set`);
  if (s.descalificaciones > 0) partes.push(`${s.descalificaciones} Desc`);
  return partes.length > 0 ? partes.join(" · ") : "Sin sanciones";
}

function textoDesglosePuntos(d: DesglosePuntosVoley, total: number): string {
  const partes: string[] = [];
  if (d.remates > 0) partes.push(`${d.remates} Rem`);
  if (d.bloqueos > 0) partes.push(`${d.bloqueos} Bloq`);
  if (d.aces > 0) partes.push(`${d.aces} Ace`);
  if (d.deJuego > 0) partes.push(`${d.deJuego} Jue`);
  if (partes.length > 0) return partes.join(" · ");
  return `${total} ${total === 1 ? "punto" : "puntos"}`;
}

function extraerSetsDeSheetData(
  sheetData: Record<string, unknown> | null | undefined
): Array<{ home: number; away: number; finalizado: boolean }> {
  if (!sheetData || !Array.isArray(sheetData.sets)) return [];
  const res: Array<{ home: number; away: number; finalizado: boolean }> = [];
  for (const item of sheetData.sets) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const home = Number(obj.home ?? obj.home_points ?? 0);
    const away = Number(obj.away ?? obj.away_points ?? 0);
    const finalizado = Boolean(obj.finalizado);
    if (finalizado || home > 0 || away > 0) {
      res.push({ home, away, finalizado });
    }
  }
  return res;
}

// ---------------------------------------------------------------------------
// Filtros disponibles (torneos + temporadas)
// ---------------------------------------------------------------------------

export async function obtenerFiltrosEstadisticas(): Promise<FiltrosEstadisticas> {
  const { supabase } = await requerirAdmin();

  let rows: Array<{
    id: string;
    name: string;
    season: string;
    rama?: string | null;
    formato_sets?: number | null;
    categories: unknown;
  }> = [];

  const { data, error } = await supabase
    .from("competitions")
    .select("id, name, season, rama, formato_sets, categories(name)")
    .order("season", { ascending: false })
    .order("name");

  if (error) {
    const fallback = await supabase
      .from("competitions")
      .select("id, name, season, categories(name)")
      .order("season", { ascending: false })
      .order("name");
    if (fallback.error) {
      throw new Error(`No se pudieron cargar los torneos: ${fallback.error.message}`);
    }
    rows = (fallback.data ?? []) as typeof rows;
  } else {
    rows = (data ?? []) as typeof rows;
  }

  const torneos: TorneoFiltro[] = rows.map((c) => {
    const cat = c.categories as { name: string } | { name: string }[] | null;
    const categoria = Array.isArray(cat) ? (cat[0]?.name ?? null) : (cat?.name ?? null);
    return {
      id: c.id,
      nombre: c.name,
      categoria,
      temporada: c.season,
      rama: c.rama ?? null,
      formatoSets: c.formato_sets ?? null,
    };
  });
  const temporadas = Array.from(new Set(torneos.map((t) => t.temporada))).sort().reverse();
  return { torneos, temporadas };
}

// ---------------------------------------------------------------------------
// Estadísticas globales (con filtro opcional torneo/temporada)
// ---------------------------------------------------------------------------

export async function obtenerEstadisticasGlobales(
  filtro: FiltroEstadisticas
): Promise<EstadisticasGlobales> {
  const { supabase } = await requerirAdmin();

  // --- Partidos (con fallback si las columnas nuevas de vóley aún no se migraron)
  let rawMatches: FilaMatch[] = [];
  const resMatches = await supabase
    .from("matches")
    .select(
      "id, competition_id, home_team_id, away_team_id, home_score, away_score, formato_sets, sheet_data, status, result_confirmed, scheduled_at, competitions(name, season, categories(name))"
    )
    .limit(5000);

  if (resMatches.error) {
    const fallbackMatches = await supabase
      .from("matches")
      .select(
        "id, competition_id, home_team_id, away_team_id, home_score, away_score, status, result_confirmed, scheduled_at, competitions(name, season, categories(name))"
      )
      .limit(5000);
    if (fallbackMatches.error) {
      throw new Error(`No se pudieron cargar los partidos: ${fallbackMatches.error.message}`);
    }
    rawMatches = (fallbackMatches.data ?? []) as FilaMatch[];
  } else {
    rawMatches = (resMatches.data ?? []) as FilaMatch[];
  }

  const matches = rawMatches.filter((m) => {
    if (filtro.competitionId && m.competition_id !== filtro.competitionId) return false;
    if (filtro.temporada && compDe(m)?.season !== filtro.temporada) return false;
    return true;
  });
  const matchIds = matches.map((m) => m.id);
  const jugados = matches.filter(esJugado);
  const fechaPartido = new Map(
    matches.map((m) => [m.id, (m.scheduled_at ?? "").slice(0, 10)] as const)
  );

  // --- Parciales de sets (match_sets) si existe la tabla
  const setsPorMatch = new Map<string, SetRow[]>();
  if (matchIds.length > 0) {
    try {
      const { data: setRows } = await supabase
        .from("match_sets")
        .select("match_id, set_number, home_points, away_points, finalizado")
        .in("match_id", matchIds)
        .limit(20000);
      for (const s of (setRows ?? []) as SetRow[]) {
        const arr = setsPorMatch.get(s.match_id) ?? [];
        arr.push(s);
        setsPorMatch.set(s.match_id, arr);
      }
    } catch {
      // Fallback silencioso a sheet_data / marcador
    }
  }

  // --- Eventos (puntos de voleibol + sanciones FIVB).
  // PRIVACIDAD: jamás se seleccionan `error_player_id` ni `error_team_id`.
  let eventos: EventoMinimo[] = [];
  if (matchIds.length > 0) {
    const resEv = await supabase
      .from("match_events")
      .select("tipo, origen_punto, team_id, player_id, match_id")
      .in("match_id", matchIds)
      .limit(20000);
    if (resEv.error) {
      const fallbackEv = await supabase
        .from("match_events")
        .select("tipo, team_id, player_id, match_id")
        .in("match_id", matchIds)
        .limit(20000);
      eventos = (fallbackEv.data ?? []) as EventoMinimo[];
    } else {
      eventos = (resEv.data ?? []) as EventoMinimo[];
    }
  }

  // Clasificar eventos en puntos por fundamento y sanciones FIVB
  let totalRemates = 0;
  let totalBloqueos = 0;
  let totalAces = 0;
  let totalEventosPunto = 0;

  const sancionesGlobales: AcumuladoSanciones = {
    advertencias: 0,
    castigos: 0,
    expulsionesSet: 0,
    descalificaciones: 0,
  };

  const eventosPuntoPorMatch = new Map<string, number>();

  for (const e of eventos) {
    const origen = clasificarOrigenPunto(e);
    if (origen) {
      totalEventosPunto++;
      eventosPuntoPorMatch.set(e.match_id, (eventosPuntoPorMatch.get(e.match_id) ?? 0) + 1);
      if (origen === "remate") totalRemates++;
      else if (origen === "bloqueo") totalBloqueos++;
      else if (origen === "saque_ace") totalAces++;
      continue;
    }
    const sancion = clasificarSancionFivb(e.tipo);
    if (sancion === "advertencia") sancionesGlobales.advertencias++;
    else if (sancion === "castigo") sancionesGlobales.castigos++;
    else if (sancion === "expulsion_set") sancionesGlobales.expulsionesSet++;
    else if (sancion === "descalificacion") sancionesGlobales.descalificaciones++;
  }

  // --- Planillas aprobadas
  let planillasAprobadas = 0;
  if (matchIds.length > 0) {
    const { data: sheets } = await supabase
      .from("match_sheets")
      .select("match_id, status")
      .in("match_id", matchIds)
      .eq("status", "aprobada");
    planillasAprobadas = (sheets ?? []).length;
  }

  // --- Contexto global de la federación (no se filtran por torneo)
  const [
    { count: jugadores },
    { count: clubes },
    { count: pasesCompletados },
    { data: pagos },
  ] = await Promise.all([
    supabase.from("players").select("id", { count: "exact", head: true }).eq("status", "activo"),
    supabase.from("clubs").select("id", { count: "exact", head: true }).eq("status", "habilitado"),
    supabase
      .from("transfers")
      .select("id", { count: "exact", head: true })
      .eq("status", "7_COMPLETED"),
    supabase.from("treasury_payments").select("monto").eq("status", "aprobado"),
  ]);
  const recaudacion = (pagos ?? []).reduce(
    (acc, p) => acc + Number((p as { monto: number }).monto ?? 0),
    0
  );

  // --- Mapas de nombres (equipos, clubes, jugadores)
  const teamIds = new Set<string>();
  for (const m of matches) {
    teamIds.add(m.home_team_id);
    teamIds.add(m.away_team_id);
  }
  for (const e of eventos) teamIds.add(e.team_id);

  const { data: teamRows } = await supabase
    .from("teams")
    .select("id, name, club_id")
    .in("id", teamIds.size > 0 ? Array.from(teamIds) : ["sin-equipos"]);
  const equipos = (teamRows ?? []) as Array<{ id: string; name: string; club_id: string }>;
  const nombreEquipo = new Map(equipos.map((t) => [t.id, t.name]));

  const clubIds = Array.from(new Set(equipos.map((t) => t.club_id)));
  const { data: clubRows } = await supabase
    .from("clubs")
    .select("id, name")
    .in("id", clubIds.length > 0 ? clubIds : ["sin-clubes"]);
  const nombreClub = new Map(
    ((clubRows ?? []) as Array<{ id: string; name: string }>).map((c) => [c.id, c.name])
  );
  const clubDeEquipo = new Map(equipos.map((t) => [t.id, nombreClub.get(t.club_id) ?? "—"]));

  const playerIds = Array.from(
    new Set(eventos.map((e) => e.player_id).filter((id): id is string => Boolean(id)))
  );
  const { data: playerRows } = await supabase
    .from("players")
    .select("id, first_name, last_name")
    .in("id", playerIds.length > 0 ? playerIds : ["sin-jugadores"]);
  const nombreJugador = new Map(
    ((playerRows ?? []) as Array<{ id: string; first_name: string; last_name: string }>).map(
      (p) => [p.id, `${p.first_name} ${p.last_name}`.trim()]
    )
  );

  // --- Acumulación por partido jugado: sets, tantos y rendimiento por equipo (sistema 3-2-1-0)
  interface StatsEquipo {
    pj: number;
    pg: number;
    pp: number;
    ptsFederativos: number;
    setsFavor: number;
    setsContra: number;
    puntosFavor: number;
    puntosContra: number;
  }
  const statsEquipos = new Map<string, StatsEquipo>();
  const ensureEquipo = (id: string): StatsEquipo => {
    let s = statsEquipos.get(id);
    if (!s) {
      s = {
        pj: 0,
        pg: 0,
        pp: 0,
        ptsFederativos: 0,
        setsFavor: 0,
        setsContra: 0,
        puntosFavor: 0,
        puntosContra: 0,
      };
      statsEquipos.set(id, s);
    }
    return s;
  };

  let setsJugadosTotales = 0;
  let tantosDesdeSetsTotales = 0;
  const setsPorMes = new Map<string, number>();
  const puntosPorMes = new Map<string, number>();

  for (const m of jugados) {
    const setsDb = setsPorMatch.get(m.id) ?? [];
    const setsJson = setsDb.length === 0 ? extraerSetsDeSheetData(m.sheet_data) : [];

    let homeSets = m.home_score ?? 0;
    let awaySets = m.away_score ?? 0;
    let homePts = 0;
    let awayPts = 0;

    if (setsDb.length > 0) {
      for (const s of setsDb) {
        homePts += s.home_points;
        awayPts += s.away_points;
      }
      if (homeSets === 0 && awaySets === 0) {
        homeSets = setsDb.filter((s) => s.finalizado && s.home_points > s.away_points).length;
        awaySets = setsDb.filter((s) => s.finalizado && s.away_points > s.home_points).length;
      }
    } else if (setsJson.length > 0) {
      for (const s of setsJson) {
        homePts += s.home;
        awayPts += s.away;
      }
      if (homeSets === 0 && awaySets === 0) {
        homeSets = setsJson.filter((s) => s.finalizado && s.home > s.away).length;
        awaySets = setsJson.filter((s) => s.finalizado && s.away > s.home).length;
      }
    }

    const setsPartido = homeSets + awaySets;
    const tantosPartido = homePts + awayPts;
    setsJugadosTotales += setsPartido;
    tantosDesdeSetsTotales += tantosPartido;

    const fecha = (m.scheduled_at ?? "").slice(0, 7);
    if (fecha.length === 7) {
      setsPorMes.set(fecha, (setsPorMes.get(fecha) ?? 0) + setsPartido);
      const ptsMes = tantosPartido > 0 ? tantosPartido : (eventosPuntoPorMatch.get(m.id) ?? 0);
      puntosPorMes.set(fecha, (puntosPorMes.get(fecha) ?? 0) + ptsMes);
    }

    const formato = m.formato_sets === 3 || m.formato_sets === 5 ? m.formato_sets : undefined;
    const { puntosFavor: ptsHome, puntosContra: ptsAway } = puntosFederativosPartido(
      homeSets,
      awaySets,
      formato
    );

    const loc = ensureEquipo(m.home_team_id);
    const vis = ensureEquipo(m.away_team_id);

    loc.pj++;
    vis.pj++;
    loc.setsFavor += homeSets;
    loc.setsContra += awaySets;
    vis.setsFavor += awaySets;
    vis.setsContra += homeSets;
    loc.puntosFavor += homePts;
    loc.puntosContra += awayPts;
    vis.puntosFavor += awayPts;
    vis.puntosContra += homePts;
    loc.ptsFederativos += ptsHome;
    vis.ptsFederativos += ptsAway;

    if (homeSets > awaySets) {
      loc.pg++;
      vis.pp++;
    } else if (awaySets > homeSets) {
      vis.pg++;
      loc.pp++;
    }
  }

  const puntosAnotadosTotales =
    tantosDesdeSetsTotales > 0 ? tantosDesdeSetsTotales : totalEventosPunto;

  // --- KPIs
  const kpis: KpisGlobales = {
    jugadores: jugadores ?? 0,
    clubes: clubes ?? 0,
    partidosJugados: jugados.length,
    setsJugados: setsJugadosTotales,
    puntosAnotados: puntosAnotadosTotales,
    remates: totalRemates,
    bloqueos: totalBloqueos,
    aces: totalAces,
    advertencias: sancionesGlobales.advertencias,
    castigos: sancionesGlobales.castigos,
    expulsionesSet: sancionesGlobales.expulsionesSet,
    descalificaciones: sancionesGlobales.descalificaciones,
    sancionesTotales: totalSancionesFivb(sancionesGlobales),
    planillasAprobadas,
    pasesCompletados: pasesCompletados ?? 0,
    recaudacion,
  };

  // --- Evolución 6 meses (partidos, sets y puntos por mes)
  const fechasPartidos = jugados
    .map((m) => (m.scheduled_at ?? "").slice(0, 10))
    .filter((f) => f.length === 10);
  const bucketPartidos = agruparEnMeses(fechasPartidos, 6);

  // Fallback si hay eventos en partidos aún no marcados como jugados
  const fechasPuntosFallback = eventos
    .filter((e) => clasificarOrigenPunto(e) !== null)
    .map((e) => fechaPartido.get(e.match_id) ?? "")
    .filter((f) => f.length === 10);
  const bucketPuntosEv = agruparEnMeses(fechasPuntosFallback, 6);

  const evolucion: PuntoEvolucion[] = bucketPartidos.map((p, i) => ({
    mes: p.mes,
    etiqueta: p.etiqueta,
    partidos: p.cantidad,
    sets: setsPorMes.get(p.mes) ?? 0,
    puntos: puntosPorMes.get(p.mes) ?? bucketPuntosEv[i]?.cantidad ?? 0,
  }));

  // --- Ranking Máximos Anotadores y Especialistas (Remates, Bloqueos, Saques Ace)
  // Nota privacidad: `error_rival` NUNCA se asigna a ningún jugador individual.
  const puntosPorJugador = new Map<
    string,
    { total: number; teamId: string; desglose: DesglosePuntosVoley }
  >();
  for (const e of eventos) {
    const origen = clasificarOrigenPunto(e);
    if (!origen || origen === "error_rival" || !e.player_id) continue;
    const prev = puntosPorJugador.get(e.player_id) ?? {
      total: 0,
      teamId: e.team_id,
      desglose: { remates: 0, bloqueos: 0, aces: 0, deJuego: 0 },
    };
    prev.total += 1;
    prev.teamId = e.team_id;
    if (origen === "remate") prev.desglose.remates += 1;
    else if (origen === "bloqueo") prev.desglose.bloqueos += 1;
    else if (origen === "saque_ace") prev.desglose.aces += 1;
    else if (origen === "de_juego") prev.desglose.deJuego += 1;
    puntosPorJugador.set(e.player_id, prev);
  }

  const entradasAnotadores = Array.from(puntosPorJugador.entries());

  const maximosAnotadores: RankingJugador[] = entradasAnotadores
    .map(([jugadorId, v]) => ({
      jugadorId,
      nombre: nombreJugador.get(jugadorId) ?? "Jugador",
      equipo: nombreEquipo.get(v.teamId) ?? "—",
      valor: v.total,
      detalle: textoDesglosePuntos(v.desglose, v.total),
      desglose: v.desglose,
    }))
    .sort((a, b) => b.valor - a.valor || a.nombre.localeCompare(b.nombre, "es"))
    .slice(0, 10);

  const construirEspecialistas = (
    selector: (d: DesglosePuntosVoley) => number,
    etiquetaSingular: string,
    etiquetaPlural: string
  ): RankingJugador[] =>
    entradasAnotadores
      .filter(([, v]) => selector(v.desglose) > 0)
      .map(([jugadorId, v]) => {
        const cant = selector(v.desglose);
        return {
          jugadorId,
          nombre: nombreJugador.get(jugadorId) ?? "Jugador",
          equipo: nombreEquipo.get(v.teamId) ?? "—",
          valor: cant,
          detalle: `${cant} ${cant === 1 ? etiquetaSingular : etiquetaPlural} · ${v.total} pts`,
          desglose: v.desglose,
        };
      })
      .sort((a, b) => b.valor - a.valor || a.nombre.localeCompare(b.nombre, "es"))
      .slice(0, 10);

  const mejoresRematadores = construirEspecialistas((d) => d.remates, "remate", "remates");
  const mejoresBloqueadores = construirEspecialistas((d) => d.bloqueos, "bloqueo", "bloqueos");
  const mejoresSacadores = construirEspecialistas((d) => d.aces, "ace", "aces");

  // --- Ranking Sanciones FIVB (jugadores)
  const sancionesPorJugador = new Map<string, AcumuladoSanciones & { teamId: string }>();
  for (const e of eventos) {
    const cat = clasificarSancionFivb(e.tipo);
    if (!cat || !e.player_id) continue;
    const prev = sancionesPorJugador.get(e.player_id) ?? {
      advertencias: 0,
      castigos: 0,
      expulsionesSet: 0,
      descalificaciones: 0,
      teamId: e.team_id,
    };
    if (cat === "advertencia") prev.advertencias += 1;
    else if (cat === "castigo") prev.castigos += 1;
    else if (cat === "expulsion_set") prev.expulsionesSet += 1;
    else if (cat === "descalificacion") prev.descalificaciones += 1;
    sancionesPorJugador.set(e.player_id, prev);
  }

  const sancionesJugadores: RankingJugador[] = Array.from(sancionesPorJugador.entries())
    .map(([jugadorId, v]) => ({
      jugadorId,
      nombre: nombreJugador.get(jugadorId) ?? "Jugador",
      equipo: nombreEquipo.get(v.teamId) ?? "—",
      valor: puntajeSancionFivb(v),
      detalle: textoSancionesFivb(v),
    }))
    .sort((a, b) => b.valor - a.valor || a.nombre.localeCompare(b.nombre, "es"))
    .slice(0, 10);

  // --- Rankings por equipo
  const sancionesPorEquipo = new Map<string, AcumuladoSanciones>();
  for (const e of eventos) {
    const cat = clasificarSancionFivb(e.tipo);
    if (!cat) continue;
    const prev = sancionesPorEquipo.get(e.team_id) ?? {
      advertencias: 0,
      castigos: 0,
      expulsionesSet: 0,
      descalificaciones: 0,
    };
    if (cat === "advertencia") prev.advertencias += 1;
    else if (cat === "castigo") prev.castigos += 1;
    else if (cat === "expulsion_set") prev.expulsionesSet += 1;
    else if (cat === "descalificacion") prev.descalificaciones += 1;
    sancionesPorEquipo.set(e.team_id, prev);
  }

  const infoEquipo = (teamId: string) => ({
    equipo: nombreEquipo.get(teamId) ?? "—",
    club: clubDeEquipo.get(teamId) ?? "—",
  });

  // Equipos más efectivos (Sets / Puntos federativos 3-2-1-0)
  const equiposMasEfectivos: RankingClub[] = Array.from(statsEquipos.entries())
    .map(([teamId, s]) => {
      const cocSets = calcularCocienteFederativo(s.setsFavor, s.setsContra);
      const cocTexto =
        s.setsContra === 0 && s.setsFavor > 0 ? "MAX" : cocSets.toFixed(2).replace(".", ",");
      const tantosTexto = s.puntosFavor > 0 ? ` · ${s.puntosFavor} pts` : "";
      return {
        teamId,
        ...infoEquipo(teamId),
        valor: s.ptsFederativos,
        detalle: `${s.setsFavor}-${s.setsContra} sets (Coc. ${cocTexto})${tantosTexto}`,
        _sort: {
          pts: s.ptsFederativos,
          pg: s.pg,
          cocSets,
          pf: s.puntosFavor,
        },
      };
    })
    .sort(
      (a, b) =>
        b._sort.pts - a._sort.pts ||
        b._sort.pg - a._sort.pg ||
        b._sort.cocSets - a._sort.cocSets ||
        b._sort.pf - a._sort.pf ||
        a.equipo.localeCompare(b.equipo, "es")
    )
    .slice(0, 10)
    .map(({ teamId, equipo, club, valor, detalle }) => ({
      teamId,
      equipo,
      club,
      valor,
      detalle,
    }));

  // Fair play FIVB: índice de sanciones por partido (MENOR es mejor; mínimo 3 partidos jugados).
  const equiposFairPlayCandidatos = Array.from(statsEquipos.entries())
    .filter(([, s]) => s.pj >= 3)
    .map(([teamId, s]) => {
      const san = sancionesPorEquipo.get(teamId) ?? {
        advertencias: 0,
        castigos: 0,
        expulsionesSet: 0,
        descalificaciones: 0,
      };
      const indice = puntajeSancionFivb(san);
      return { teamId, pj: s.pj, indice, san };
    });

  const clubesFairPlay: RankingClub[] = equiposFairPlayCandidatos
    .sort(
      (a, b) =>
        a.indice / a.pj - b.indice / b.pj ||
        b.pj - a.pj ||
        (nombreEquipo.get(a.teamId) ?? "").localeCompare(nombreEquipo.get(b.teamId) ?? "", "es")
    )
    .slice(0, 10)
    .map((v) => ({
      teamId: v.teamId,
      ...infoEquipo(v.teamId),
      valor: v.indice,
      detalle: `${promedioTexto(v.indice, v.pj)} pts/partido (${textoSancionesFivb(v.san)})`,
    }));

  // Sanciones FIVB acumuladas por equipo (de mayor a menor)
  const sancionesEquipos: RankingClub[] = Array.from(sancionesPorEquipo.entries())
    .map(([teamId, san]) => ({
      teamId,
      ...infoEquipo(teamId),
      valor: totalSancionesFivb(san),
      detalle: textoSancionesFivb(san),
    }))
    .sort((a, b) => b.valor - a.valor || a.equipo.localeCompare(b.equipo, "es"))
    .slice(0, 10);

  return {
    kpis,
    evolucion,
    maximosAnotadores,
    mejoresRematadores,
    mejoresBloqueadores,
    mejoresSacadores,
    sancionesJugadores,
    equiposMasEfectivos,
    clubesFairPlay,
    sancionesEquipos,
  };
}
