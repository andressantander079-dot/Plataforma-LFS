"use server";

import { createLfsAdminClient } from "@/lib/infrastructure/supabase/admin";
import { obtenerEstadisticasPartidoVoley } from "@/lib/actions/voley.actions";
import {
  calculateStandings,
  type PartidoVoleyParaTabla,
} from "@/lib/core/competencias/tabla";
import type {
  EstadisticaJugadorPartido,
  EstadisticasPartidoCompletas,
  SetVoley,
} from "@/lib/core/rules/voleyRules";

export interface MetricasPublicasFvf {
  clubesActivos: number;
  jugadoresFederados: number;
  torneosActivos: number;
  partidosJugados: number;
}

export interface ResultadoHomeFvf {
  id: string;
  torneo: string;
  categoria: string;
  local: string;
  visitante: string;
  homeScore: number;
  awayScore: number;
  scheduledAt: string | null;
  cancha: string | null;
  sets: SetVoley[];
}

export interface FilaPosicionResumen {
  teamId: string;
  nombre: string;
  pj: number;
  pg: number;
  pp: number;
  pts: number;
  dif: number;
  setsFavor?: number;
  setsContra?: number;
  cocienteSets?: number;
  puntosFavor?: number;
  puntosContra?: number;
  cocienteTantos?: number;
  diferenciaPuntos?: number;
}

export interface DatosHomePublicoFvf {
  metricas: MetricasPublicasFvf;
  ultimosResultados: ResultadoHomeFvf[];
  partidoDestacado: {
    matchId: string;
    torneo: string;
    categoria: string;
    localNombre: string;
    visitanteNombre: string;
    setsLocal: number;
    setsVisitante: number;
    lideres: {
      maximoAnotador: EstadisticaJugadorPartido | null;
      mejorBloqueador: EstadisticaJugadorPartido | null;
      mejorSacador: EstadisticaJugadorPartido | null;
      mejorRematador: EstadisticaJugadorPartido | null;
    };
  } | null;
  tablaResumen: {
    torneoId: string;
    torneoNombre: string;
    categoria: string;
    filas: FilaPosicionResumen[];
  } | null;
}

/**
 * Datos públicos agregados para el Home Ultra-Premium de la FVF.
 * Nunca expone datos sensibles ni errores individuales privados.
 */
export async function obtenerDatosHomePublicoFvf(): Promise<DatosHomePublicoFvf> {
  const admin = createLfsAdminClient();

  const [clubesRes, jugadoresRes, torneosRes, jugadosCountRes, ultimosRes] = await Promise.all([
    admin.from("clubs").select("id", { count: "exact", head: true }),
    admin.from("players").select("id", { count: "exact", head: true }),
    admin
      .from("competitions")
      .select("id, name, status, formato_sets, categories(name)")
      .order("created_at", { ascending: false }),
    admin
      .from("matches")
      .select("id", { count: "exact", head: true })
      .eq("status", "jugado"),
    admin
      .from("matches")
      .select(
        `
        id, home_score, away_score, scheduled_at, sheet_data,
        competitions ( name, categories ( name ) ),
        venues ( name ),
        home_team:teams!matches_home_team_id_fkey ( name ),
        away_team:teams!matches_away_team_id_fkey ( name )
        `
      )
      .eq("status", "jugado")
      .order("scheduled_at", { ascending: false, nullsFirst: false })
      .limit(8),
  ]);

  const torneos = (torneosRes.data ?? []) as Array<{
    id: string;
    name: string;
    status: string;
    formato_sets?: number | null;
    categories?: { name?: string } | { name?: string }[] | null;
  }>;

  const torneosActivosCount = torneos.filter((t) => t.status === "en_curso").length || torneos.length;

  const metricas: MetricasPublicasFvf = {
    clubesActivos: clubesRes.count ?? 0,
    jugadoresFederados: jugadoresRes.count ?? 0,
    torneosActivos: torneosActivosCount,
    partidosJugados: jugadosCountRes.count ?? 0,
  };

  // Mapear últimos resultados con parciales de sets si existen
  const ultimosResultados: ResultadoHomeFvf[] = (ultimosRes.data ?? []).map((m) => {
    const comp = (Array.isArray(m.competitions) ? m.competitions[0] : m.competitions) as {
      name?: string;
      categories?: { name?: string } | { name?: string }[] | null;
    } | null;
    const cat = Array.isArray(comp?.categories) ? comp?.categories[0] : comp?.categories;
    const venue = (Array.isArray(m.venues) ? m.venues[0] : m.venues) as { name?: string } | null;
    const home = (Array.isArray(m.home_team) ? m.home_team[0] : m.home_team) as {
      name?: string;
    } | null;
    const away = (Array.isArray(m.away_team) ? m.away_team[0] : m.away_team) as {
      name?: string;
    } | null;
    const sheetData = (m.sheet_data ?? {}) as Record<string, unknown>;
    const sets = Array.isArray(sheetData.sets) ? (sheetData.sets as SetVoley[]) : [];

    return {
      id: m.id,
      torneo: comp?.name ?? "Torneo FVF",
      categoria: cat?.name ?? "Primera",
      local: home?.name ?? "Local",
      visitante: away?.name ?? "Visitante",
      homeScore: m.home_score ?? 0,
      awayScore: m.away_score ?? 0,
      scheduledAt: m.scheduled_at ?? null,
      cancha: venue?.name ?? null,
      sets,
    };
  });

  // Buscar el partido más reciente con estadísticas en UNA sola consulta previa (evita N+1)
  let partidoDestacado: DatosHomePublicoFvf["partidoDestacado"] = null;
  const candidatos = ultimosResultados.slice(0, 6);
  if (candidatos.length > 0) {
    try {
      const { data: conEventos } = await admin
        .from("match_events")
        .select("match_id")
        .in(
          "match_id",
          candidatos.map((c) => c.id)
        )
        .limit(50);

      const idsConEventos = new Set((conEventos ?? []).map((e) => e.match_id));
      const elegido =
        candidatos.find((c) => idsConEventos.has(c.id)) ?? candidatos[0];

      if (elegido) {
        const st = await obtenerEstadisticasPartidoVoley(elegido.id);
        if (st.ok && st.partido && st.estadisticas) {
          const lid = st.estadisticas.lideresPartido;
          partidoDestacado = {
            matchId: st.partido.matchId,
            torneo: st.partido.torneo,
            categoria: st.partido.categoria,
            localNombre: st.partido.localNombre,
            visitanteNombre: st.partido.visitanteNombre,
            setsLocal: st.partido.setsLocal,
            setsVisitante: st.partido.setsVisitante,
            lideres: {
              maximoAnotador: lid.maximoAnotador,
              mejorBloqueador: lid.mejorBloqueador,
              mejorSacador: lid.mejorSacador,
              mejorRematador: lid.mejorRematador,
            },
          };
        }
      }
    } catch {
      // continuar sin bloquear la carga del Home
    }
  }

  // Mini tabla de posiciones federativa FVF (3-2-1-0) del torneo activo principal
  let tablaResumen: DatosHomePublicoFvf["tablaResumen"] = null;
  const torneoPrincipal = torneos.find((t) => t.status === "en_curso") ?? torneos[0];
  if (torneoPrincipal) {
    const [{ data: insc }, { data: partidosTorneo }] = await Promise.all([
      admin
        .from("competition_teams")
        .select("team_id, teams(name)")
        .eq("competition_id", torneoPrincipal.id),
      admin
        .from("matches")
        .select(
          "id, home_team_id, away_team_id, home_score, away_score, status, result_confirmed, stage, formato_sets, sheet_data"
        )
        .eq("competition_id", torneoPrincipal.id),
    ]);

    const nombres = new Map(
      (insc ?? []).map((i) => [
        i.team_id,
        (i.teams as unknown as { name: string } | null)?.name ?? "Equipo",
      ])
    );
    const equiposBase = Array.from(nombres.entries()).map(([teamId, nombre]) => ({
      teamId,
      nombre,
    }));

    if (equiposBase.length > 0) {
      const formatoTorneo: 3 | 5 = torneoPrincipal.formato_sets === 3 ? 3 : 5;

      const confirmados = (partidosTorneo ?? []).filter(
        (p) =>
          (p.stage ?? "fase_regular") === "fase_regular" &&
          (p.status === "jugado" || p.status === "wo") &&
          p.result_confirmed &&
          p.home_score !== null &&
          p.away_score !== null
      );

      const setsPorPartido = new Map<
        string,
        Array<{ home_points: number; away_points: number }>
      >();
      const confirmadosIds = confirmados.map((p) => p.id);
      if (confirmadosIds.length > 0) {
        try {
          const { data: matchSets } = await admin
            .from("match_sets")
            .select("match_id, home_points, away_points")
            .in("match_id", confirmadosIds);
          for (const s of matchSets ?? []) {
            const lista = setsPorPartido.get(s.match_id) ?? [];
            lista.push({
              home_points: s.home_points ?? 0,
              away_points: s.away_points ?? 0,
            });
            setsPorPartido.set(s.match_id, lista);
          }
        } catch {
          // fallback a sheet_data.sets
        }
      }

      const partidosVoley: PartidoVoleyParaTabla[] = confirmados.map((p) => {
        let homePoints = 0;
        let awayPoints = 0;
        const dbSets = setsPorPartido.get(p.id);

        if (dbSets && dbSets.length > 0) {
          for (const s of dbSets) {
            homePoints += s.home_points ?? 0;
            awayPoints += s.away_points ?? 0;
          }
        } else {
          const sheet = (p.sheet_data ?? {}) as Record<string, unknown>;
          if (Array.isArray(sheet.sets) && sheet.sets.length > 0) {
            for (const s of sheet.sets as Array<{ home?: number; away?: number }>) {
              homePoints += Number(s?.home ?? 0);
              awayPoints += Number(s?.away ?? 0);
            }
          } else if (p.status === "wo") {
            const hs = p.home_score as number;
            const as_ = p.away_score as number;
            homePoints = hs > as_ ? hs * 25 : 0;
            awayPoints = as_ > hs ? as_ * 25 : 0;
          }
        }

        const formatoPartido: 3 | 5 =
          p.formato_sets === 3 || p.formato_sets === 5 ? p.formato_sets : formatoTorneo;

        return {
          homeTeamId: p.home_team_id,
          awayTeamId: p.away_team_id,
          homeSets: p.home_score as number,
          awaySets: p.away_score as number,
          homePoints,
          awayPoints,
          formatoSets: formatoPartido,
        };
      });

      const filasTabla = calculateStandings(equiposBase, partidosVoley);

      const catObj = Array.isArray(torneoPrincipal.categories)
        ? torneoPrincipal.categories[0]
        : torneoPrincipal.categories;

      tablaResumen = {
        torneoId: torneoPrincipal.id,
        torneoNombre: torneoPrincipal.name,
        categoria: catObj?.name ?? "Primera",
        filas: filasTabla.slice(0, 6).map((f) => ({
          teamId: f.teamId,
          nombre: f.nombre,
          pj: f.pj,
          pg: f.pg,
          pp: f.pp,
          pts: f.puntos,
          dif: f.setsFavor - f.setsContra,
          setsFavor: f.setsFavor,
          setsContra: f.setsContra,
          cocienteSets: f.cocienteSets,
          puntosFavor: f.puntosFavor,
          puntosContra: f.puntosContra,
          cocienteTantos: f.cocienteTantos,
          diferenciaPuntos: f.diferenciaPuntos,
        })),
      };
    }
  }

  return {
    metricas,
    ultimosResultados,
    partidoDestacado,
    tablaResumen,
  };
}

/**
 * Wrapper público seguro para abrir estadísticas de un resultado en el drawer/página pública.
 * Fuerza siempre modo público (sin errores privados de ningún jugador).
 */
export async function obtenerResultadoPublicoConTarjetas(matchId: string): Promise<{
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
    setsLocal: number;
    setsVisitante: number;
    sets: SetVoley[];
  };
  estadisticas?: EstadisticasPartidoCompletas;
}> {
  const res = await obtenerEstadisticasPartidoVoley(matchId);
  if (!res.ok || !res.partido || !res.estadisticas) {
    return { ok: false, error: res.error ?? "No se encontraron estadísticas para este partido." };
  }

  // Blindaje adicional explícito en modo público: NUNCA devolver errores individuales
  const limpiarLideres = (
    l: EstadisticasPartidoCompletas["lideresPartido"]
  ): EstadisticasPartidoCompletas["lideresPartido"] => ({
    ...l,
    masErrores: null,
  });

  const estadisticasPublicas: EstadisticasPartidoCompletas = {
    ...res.estadisticas,
    jugadores: res.estadisticas.jugadores.map((j) => ({ ...j, erroresPropios: null })),
    lideresPartido: limpiarLideres(res.estadisticas.lideresPartido),
    lideresLocal: limpiarLideres(res.estadisticas.lideresLocal),
    lideresVisitante: limpiarLideres(res.estadisticas.lideresVisitante),
  };

  return {
    ok: true,
    partido: {
      matchId: res.partido.matchId,
      torneo: res.partido.torneo,
      categoria: res.partido.categoria,
      localNombre: res.partido.localNombre,
      visitanteNombre: res.partido.visitanteNombre,
      homeTeamId: res.partido.homeTeamId,
      awayTeamId: res.partido.awayTeamId,
      setsLocal: res.partido.setsLocal,
      setsVisitante: res.partido.setsVisitante,
      sets: res.partido.sets,
    },
    estadisticas: estadisticasPublicas,
  };
}
