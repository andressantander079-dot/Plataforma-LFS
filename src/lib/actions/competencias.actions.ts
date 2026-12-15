"use server";

import { revalidatePath } from "next/cache";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { generarCruces } from "@/lib/core/competencias/fixture";
import {
  asignarGrupos,
  crucesEntreGrupos,
  crucesSembrados,
  emparejarSiguienteRonda,
  etapaParaCantidad,
  primeraRondaEliminacion,
  siguienteEtapa,
  type Etapa,
} from "@/lib/core/competencias/playoff";
import {
  AbsoluteTieException,
  calculateStandings,
  type EquipoBaseVoley,
  type PartidoVoleyParaTabla,
} from "@/lib/core/competencias/tabla";
import { RAMAS_COMPETENCIA, type RamaCompetencia } from "@/lib/config/brand";
import { setsParaGanar, type FormatoSets } from "@/lib/core/rules/voleyRules";
import { crearMultaAutomatica } from "@/lib/actions/tesoreria.actions";

/**
 * COMPETENCIAS FVF — Acciones de servidor (núcleo Voleibol)
 * Torneos por categoría y rama, canchas, equipos, fixture automático,
 * programación, formato de sets (Bo3/Bo5), designación arbitral,
 * resultados en sets, W.O. reglamentario y llaves de Play-Offs.
 */

function esErrorColumnaFaltante(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = (error.message ?? "").toLowerCase();
  return msg.includes("column") && (msg.includes("does not exist") || msg.includes("schema cache"));
}

function normalizarFormatoSets(valor: unknown, fallback: FormatoSets = 5): FormatoSets {
  const n = Number(valor);
  return n === 3 || n === 5 ? n : fallback;
}

async function requireAdmin() {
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

function revalidarCompetencias(competitionId?: string) {
  revalidatePath("/admin/competencias");
  if (competitionId) revalidatePath(`/admin/competencias/${competitionId}`);
  revalidatePath("/fixture");
  revalidatePath("/posiciones");
  revalidatePath("/estadisticas");
  revalidatePath("/club/partidos");
  revalidatePath("/arbitro/designaciones");
}

/**
 * DISCIPLINA AUTOMÁTICA (Paso 7B)
 * Cuando un partido queda confirmado (resultado o W.O.), los jugadores
 * suspendidos de esos dos equipos descuentan UNA fecha de su sanción.
 * Solo se descuenta en la transición a confirmado (si el admin corrige
 * el marcador después, no vuelve a descontar).
 */
async function descontarSuspensionesDelPartido(
  supabase: Awaited<ReturnType<typeof createLfsServerClient>>,
  partidoId: string
) {
  const { data: partido } = await supabase
    .from("matches")
    .select("competition_id, home_team_id, away_team_id")
    .eq("id", partidoId)
    .single();
  if (!partido) return;

  const { data: activas } = await supabase
    .from("player_suspensions")
    .select("id, partidos_pendientes")
    .eq("competition_id", partido.competition_id)
    .in("team_id", [partido.home_team_id, partido.away_team_id])
    .gt("partidos_pendientes", 0);

  for (const s of activas ?? []) {
    await supabase
      .from("player_suspensions")
      .update({ partidos_pendientes: s.partidos_pendientes - 1 })
      .eq("id", s.id);
  }
}

// ============================================================================
// CANCHAS
// ============================================================================

export async function crearCancha(formData: FormData) {
  const { supabase } = await requireAdmin();

  const name = (formData.get("name") as string)?.trim();
  const address = (formData.get("address") as string)?.trim() || null;

  if (!name) return { error: "El nombre de la cancha es obligatorio." };

  const { error } = await supabase.from("venues").insert({ name, address });
  if (error) return { error: "No se pudo crear la cancha." };

  revalidatePath("/admin/competencias/canchas");
  return { ok: true };
}

export async function eliminarCancha(canchaId: string) {
  const { supabase } = await requireAdmin();

  const { error } = await supabase.from("venues").delete().eq("id", canchaId);
  if (error) return { error: "No se pudo eliminar (puede estar en uso por algún partido)." };

  revalidatePath("/admin/competencias/canchas");
  return { ok: true };
}

// ============================================================================
// TORNEOS
// ============================================================================

const FORMATOS = ["liga", "eliminacion", "grupos_playoffs", "liga_playoffs"] as const;

export async function crearTorneo(formData: FormData) {
  const { supabase } = await requireAdmin();

  const name = (formData.get("name") as string)?.trim();
  const season = (formData.get("season") as string)?.trim() || new Date().getFullYear().toString();
  const category_id = formData.get("category_id") as string;
  const ramaRaw = ((formData.get("rama") as string) || "").trim().toLowerCase();
  const rama = (ramaRaw || "mixto") as RamaCompetencia;
  const format = (formData.get("format") as string) || "liga";
  const rounds = Number(formData.get("rounds") || 1);
  const formatoSetsRaw = Number(formData.get("formato_sets") ?? 5);
  const formatoSetsPlayoffRaw = Number(formData.get("formato_sets_playoff") ?? formatoSetsRaw);
  const playoff_qualifiers = Number(formData.get("playoff_qualifiers") ?? 4);
  const groups_count = Number(formData.get("groups_count") ?? 2);

  if (!name) return { error: "El nombre del torneo es obligatorio." };
  if (!category_id) return { error: "Elegí una categoría." };
  if (!RAMAS_COMPETENCIA.includes(rama)) {
    return { error: "Elegí una rama válida (Femenino, Masculino o Mixto)." };
  }
  if (!FORMATOS.includes(format as (typeof FORMATOS)[number])) {
    return { error: "Formato inválido." };
  }
  if (![1, 2].includes(rounds)) return { error: "Las vueltas deben ser 1 (ida) o 2 (ida y vuelta)." };
  if (formatoSetsRaw !== 3 && formatoSetsRaw !== 5) {
    return { error: "El formato de sets de fase regular debe ser 3 (Bo3) o 5 (Bo5)." };
  }
  if (formatoSetsPlayoffRaw !== 3 && formatoSetsPlayoffRaw !== 5) {
    return { error: "El formato de sets de Play-Offs debe ser 3 (Bo3) o 5 (Bo5)." };
  }
  if (![2, 4, 8].includes(playoff_qualifiers)) {
    return { error: "Los clasificados al playoff deben ser 2, 4 u 8." };
  }
  if (![2, 4].includes(groups_count)) {
    return { error: "La cantidad de grupos debe ser 2 o 4." };
  }

  const formato_sets: FormatoSets = formatoSetsRaw;
  const formato_sets_playoff: FormatoSets = formatoSetsPlayoffRaw;

  // Reglamento oficial FVF Voleibol: sistema 3-2-1-0 sin empates,
  // W.O. en sets según formato (3-0 en Bo5 o 2-0 en Bo3) y disciplina FIVB.
  const payloadBase = {
    name,
    season,
    category_id,
    format,
    rounds,
    points_win: 3,
    points_draw: 0,
    points_loss: 0,
    tiebreaker: "diferencia_gol",
    wo_home_goals: formato_sets === 5 ? 3 : 2,
    wo_away_goals: 0,
    yellow_cards_suspension: 0,
    playoff_qualifiers,
    groups_count,
  };

  let { data: torneo, error } = await supabase
    .from("competitions")
    .insert({
      ...payloadBase,
      rama,
      formato_sets,
      formato_sets_playoff,
    })
    .select("id")
    .single();

  let soportaColumnasFvf = true;
  if (error && esErrorColumnaFaltante(error)) {
    soportaColumnasFvf = false;
    const retry = await supabase
      .from("competitions")
      .insert(payloadBase)
      .select("id")
      .single();
    torneo = retry.data;
    error = retry.error;
  }

  if (error || !torneo) return { error: "No se pudo crear el torneo." };

  // Inscripción automática: un equipo por cada club HABILITADO en esa categoría
  const { data: clubes } = await supabase
    .from("clubs")
    .select("id, name")
    .eq("status", "habilitado")
    .order("name");

  for (const club of clubes ?? []) {
    let equipo: { id: string } | null = null;

    if (soportaColumnasFvf) {
      const resTeam = await supabase
        .from("teams")
        .upsert(
          { club_id: club.id, category_id, name: club.name, rama },
          { onConflict: "club_id,category_id,name", ignoreDuplicates: true }
        )
        .select("id")
        .single();

      if (resTeam.error && esErrorColumnaFaltante(resTeam.error)) {
        const retryTeam = await supabase
          .from("teams")
          .upsert(
            { club_id: club.id, category_id, name: club.name },
            { onConflict: "club_id,category_id,name", ignoreDuplicates: true }
          )
          .select("id")
          .single();
        equipo = retryTeam.data;
      } else {
        equipo = resTeam.data;
      }
    } else {
      const resTeam = await supabase
        .from("teams")
        .upsert(
          { club_id: club.id, category_id, name: club.name },
          { onConflict: "club_id,category_id,name", ignoreDuplicates: true }
        )
        .select("id")
        .single();
      equipo = resTeam.data;
    }

    let teamId = equipo?.id;
    if (!teamId) {
      const { data: existente } = await supabase
        .from("teams")
        .select("id")
        .eq("club_id", club.id)
        .eq("category_id", category_id)
        .eq("name", club.name)
        .single();
      teamId = existente?.id;
    }

    if (teamId) {
      await supabase
        .from("competition_teams")
        .upsert(
          { competition_id: torneo.id, team_id: teamId },
          { onConflict: "competition_id,team_id", ignoreDuplicates: true }
        );
    }
  }

  revalidarCompetencias(torneo.id);
  return { id: torneo.id };
}

export async function cambiarEstadoTorneo(competitionId: string, estado: string) {
  const { supabase } = await requireAdmin();

  if (!["borrador", "en_curso", "finalizado"].includes(estado)) {
    return { error: "Estado inválido." };
  }

  const { error } = await supabase
    .from("competitions")
    .update({ status: estado })
    .eq("id", competitionId);

  if (error) return { error: "No se pudo cambiar el estado." };

  revalidarCompetencias(competitionId);
  return { ok: true };
}

export async function eliminarTorneo(competitionId: string) {
  const { supabase } = await requireAdmin();

  const { error } = await supabase.from("competitions").delete().eq("id", competitionId);
  if (error) return { error: "No se pudo eliminar el torneo." };

  revalidarCompetencias();
  return { ok: true };
}

// ============================================================================
// EQUIPOS (varios por club en la misma categoría)
// ============================================================================

const SUFIJOS = ["B", "C", "D", "E"];

export async function agregarEquipo(competitionId: string, clubId: string) {
  const { supabase } = await requireAdmin();

  const { data: torneo } = await supabase
    .from("competitions")
    .select("category_id")
    .eq("id", competitionId)
    .single();
  if (!torneo) return { error: "El torneo no existe." };

  const { data: club } = await supabase
    .from("clubs")
    .select("id, name, status")
    .eq("id", clubId)
    .single();
  if (!club) return { error: "El club no existe." };

  // ¿Ya tiene equipos en esta categoría? El primero lleva el nombre del club,
  // los siguientes llevan sufijo: "Club B", "Club C"…
  const { data: equiposDelClub } = await supabase
    .from("teams")
    .select("id, name")
    .eq("club_id", clubId)
    .eq("category_id", torneo.category_id)
    .order("created_at");

  let nombreEquipo = club.name;
  if ((equiposDelClub?.length ?? 0) > 0) {
    const sufijo = SUFIJOS[(equiposDelClub?.length ?? 1) - 1] ?? "Z";
    nombreEquipo = `${club.name} ${sufijo}`;
  }

  const { data: equipo, error: errorEquipo } = await supabase
    .from("teams")
    .upsert(
      { club_id: clubId, category_id: torneo.category_id, name: nombreEquipo },
      { onConflict: "club_id,category_id,name", ignoreDuplicates: true }
    )
    .select("id")
    .single();

  let teamId = equipo?.id;
  if (!teamId) {
    const { data: existente } = await supabase
      .from("teams")
      .select("id")
      .eq("club_id", clubId)
      .eq("category_id", torneo.category_id)
      .eq("name", nombreEquipo)
      .single();
    teamId = existente?.id;
  }
  if (!teamId) return { error: errorEquipo?.message ?? "No se pudo crear el equipo." };

  const { error } = await supabase
    .from("competition_teams")
    .upsert(
      { competition_id: competitionId, team_id: teamId },
      { onConflict: "competition_id,team_id", ignoreDuplicates: true }
    );

  if (error) return { error: "El equipo ya estaba inscripto en el torneo." };

  revalidarCompetencias(competitionId);
  return { ok: true };
}

export async function quitarEquipo(competitionId: string, teamId: string) {
  const { supabase } = await requireAdmin();

  // No se puede quitar un equipo que ya jugó partidos confirmados
  const { data: jugados } = await supabase
    .from("matches")
    .select("id")
    .eq("competition_id", competitionId)
    .eq("result_confirmed", true)
    .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`)
    .limit(1);

  if ((jugados?.length ?? 0) > 0) {
    return { error: "Ese equipo ya tiene resultados confirmados en este torneo." };
  }

  // Borrar sus partidos sin confirmar y la inscripción
  await supabase
    .from("matches")
    .delete()
    .eq("competition_id", competitionId)
    .or(`home_team_id.eq.${teamId},away_team_id.eq.${teamId}`);

  const { error } = await supabase
    .from("competition_teams")
    .delete()
    .eq("competition_id", competitionId)
    .eq("team_id", teamId);

  if (error) return { error: "No se pudo quitar el equipo." };

  revalidarCompetencias(competitionId);
  return { ok: true };
}

// ============================================================================
// FIXTURE
// ============================================================================

export async function generarFixture(competitionId: string) {
  const { supabase } = await requireAdmin();

  let formatoSetsRegular: FormatoSets = 5;
  let formatoSetsPlayoff: FormatoSets = 5;

  const { data: torneoExt, error: errorTorneoExt } = await supabase
    .from("competitions")
    .select("rounds, format, groups_count, formato_sets, formato_sets_playoff")
    .eq("id", competitionId)
    .single();

  let torneo: { rounds: number; format: string; groups_count: number } | null = torneoExt;
  if (errorTorneoExt && esErrorColumnaFaltante(errorTorneoExt)) {
    const { data: torneoBase } = await supabase
      .from("competitions")
      .select("rounds, format, groups_count")
      .eq("id", competitionId)
      .single();
    torneo = torneoBase;
  } else if (torneoExt) {
    formatoSetsRegular = normalizarFormatoSets(torneoExt.formato_sets, 5);
    formatoSetsPlayoff = normalizarFormatoSets(torneoExt.formato_sets_playoff, formatoSetsRegular);
  }

  if (!torneo) return { error: "El torneo no existe." };

  const { data: inscripciones } = await supabase
    .from("competition_teams")
    .select("team_id")
    .eq("competition_id", competitionId)
    .order("created_at");

  const teamIds = (inscripciones ?? []).map((i) => i.team_id);
  if (teamIds.length < 2) {
    return { error: "Se necesitan al menos 2 equipos inscriptos para generar el fixture." };
  }

  // ¿Ya hay resultados cargados? Entonces no se puede regenerar
  const { data: conResultados } = await supabase
    .from("matches")
    .select("id")
    .eq("competition_id", competitionId)
    .not("home_score", "is", null)
    .limit(1);

  if ((conResultados?.length ?? 0) > 0) {
    return { error: "Ya hay partidos con resultados. No se puede regenerar el fixture." };
  }

  // Borrar fixture anterior (si existía) y generar el nuevo
  await supabase.from("matches").delete().eq("competition_id", competitionId);

  // Sorteo: mezclar el orden de los equipos antes de armar los cruces
  const mezclados = [...teamIds];
  for (let i = mezclados.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mezclados[i], mezclados[j]] = [mezclados[j], mezclados[i]];
  }

  let partidos: Record<string, unknown>[] = [];

  if (torneo.format === "eliminacion") {
    // Eliminación directa: se sortea la primera ronda de la llave.
    // Los equipos que sobran (bye) pasan de ronda automáticamente.
    if (mezclados.length < 3) {
      return { error: "La eliminación directa necesita al menos 3 equipos." };
    }
    const ronda = primeraRondaEliminacion(mezclados);
    partidos = ronda.cruces.map((c) => ({
      competition_id: competitionId,
      stage: ronda.etapa,
      stage_order: c.orden,
      home_team_id: c.home,
      away_team_id: c.away,
      formato_sets: formatoSetsPlayoff,
    }));
  } else if (torneo.format === "grupos_playoffs") {
    // Grupos: reparto serpiente + todos contra todos dentro de cada grupo
    const grupos = asignarGrupos(mezclados, torneo.groups_count);
    for (const grupo of grupos) {
      if (grupo.teamIds.length < 2) {
        return { error: "Hay muy pocos equipos para la cantidad de grupos elegida." };
      }
      const cruces = generarCruces(grupo.teamIds.length, torneo.rounds as 1 | 2);
      partidos.push(
        ...cruces.map((c) => ({
          competition_id: competitionId,
          matchday: c.matchday,
          round: c.round,
          group_name: grupo.nombre,
          home_team_id: grupo.teamIds[c.homeIndex],
          away_team_id: grupo.teamIds[c.awayIndex],
          formato_sets: formatoSetsRegular,
        }))
      );
    }
  } else {
    // Liga y Liga + Playoffs: todos contra todos (el playoff se genera después)
    const cruces = generarCruces(mezclados.length, torneo.rounds as 1 | 2);
    partidos = cruces.map((c) => ({
      competition_id: competitionId,
      matchday: c.matchday,
      round: c.round,
      home_team_id: mezclados[c.homeIndex],
      away_team_id: mezclados[c.awayIndex],
      formato_sets: formatoSetsRegular,
    }));
  }

  let { error } = await supabase.from("matches").insert(partidos);
  if (error && esErrorColumnaFaltante(error)) {
    const partidosSinFormato = partidos.map((p) => {
      const copia = { ...p };
      delete copia.formato_sets;
      return copia;
    });
    const retry = await supabase.from("matches").insert(partidosSinFormato);
    error = retry.error;
  }
  if (error) return { error: "No se pudo guardar el fixture generado." };

  revalidarCompetencias(competitionId);
  return { ok: true, partidos: partidos.length };
}

// ============================================================================
// LLAVES DE PLAYOFF (Voleibol FVF — Desempate federativo estricto)
// ============================================================================

/** Extrae tantos acumulados de un partido a partir de match_sets, sheet_data o W.O. */
function extraerTantosPartido(
  matchId: string,
  setsPorPartido: Map<string, { homePoints: number; awayPoints: number }>,
  sheetData: unknown,
  status: string | null | undefined,
  homeSets: number,
  awaySets: number
): { homePoints: number; awayPoints: number } {
  const deTabla = setsPorPartido.get(matchId);
  if (deTabla && (deTabla.homePoints > 0 || deTabla.awayPoints > 0)) {
    return deTabla;
  }

  if (sheetData && typeof sheetData === "object") {
    const setsArr = (sheetData as { sets?: unknown }).sets;
    if (Array.isArray(setsArr) && setsArr.length > 0) {
      let homePoints = 0;
      let awayPoints = 0;
      for (const s of setsArr) {
        if (s && typeof s === "object") {
          const obj = s as { home?: unknown; away?: unknown };
          homePoints += Number(obj.home ?? 0) || 0;
          awayPoints += Number(obj.away ?? 0) || 0;
        }
      }
      if (homePoints > 0 || awayPoints > 0) {
        return { homePoints, awayPoints };
      }
    }
  }

  if (status === "wo") {
    return { homePoints: homeSets * 25, awayPoints: awaySets * 25 };
  }

  return { homePoints: 0, awayPoints: 0 };
}

/**
 * Genera la primera llave de playoff de un torneo con formato
 * "liga_playoffs" o "grupos_playoffs", usando la tabla federativa oficial FVF
 * (`calculateStandings` con `paraPlayoffs: true`). Si existe un empate absoluto
 * tras los 6 criterios deportivos, devuelve el detalle de los equipos empatados
 * para definición manual de Administración.
 */
export async function generarPlayoffs(competitionId: string) {
  const { supabase } = await requireAdmin();

  let formatoSetsRegular: FormatoSets = 5;
  let formatoSetsPlayoff: FormatoSets = 5;

  const { data: torneoExt, error: errorTorneoExt } = await supabase
    .from("competitions")
    .select("format, playoff_qualifiers, groups_count, formato_sets, formato_sets_playoff")
    .eq("id", competitionId)
    .single();

  let torneo: { format: string; playoff_qualifiers: number; groups_count: number } | null =
    torneoExt;
  if (errorTorneoExt && esErrorColumnaFaltante(errorTorneoExt)) {
    const { data: torneoBase } = await supabase
      .from("competitions")
      .select("format, playoff_qualifiers, groups_count")
      .eq("id", competitionId)
      .single();
    torneo = torneoBase;
  } else if (torneoExt) {
    formatoSetsRegular = normalizarFormatoSets(torneoExt.formato_sets, 5);
    formatoSetsPlayoff = normalizarFormatoSets(torneoExt.formato_sets_playoff, formatoSetsRegular);
  }

  if (!torneo) return { error: "El torneo no existe." };
  if (torneo.format !== "liga_playoffs" && torneo.format !== "grupos_playoffs") {
    return { error: "Este formato no tiene llave de playoff aparte." };
  }

  // ¿Ya se generaron?
  const { data: yaHay } = await supabase
    .from("matches")
    .select("id")
    .eq("competition_id", competitionId)
    .neq("stage", "fase_regular")
    .limit(1);
  if ((yaHay?.length ?? 0) > 0) {
    return { error: "Las llaves de playoff ya fueron generadas." };
  }

  // Toda la fase regular tiene que estar confirmada
  type MatchRegularRow = {
    id: string;
    home_team_id: string;
    away_team_id: string;
    home_score: number | null;
    away_score: number | null;
    result_confirmed: boolean;
    group_name: string | null;
    status?: string | null;
    formato_sets?: number | null;
    sheet_data?: unknown;
  };

  let regulares: MatchRegularRow[] | null = null;
  const resRegExt = await supabase
    .from("matches")
    .select(
      "id, home_team_id, away_team_id, home_score, away_score, result_confirmed, group_name, status, formato_sets, sheet_data"
    )
    .eq("competition_id", competitionId)
    .eq("stage", "fase_regular");

  if (resRegExt.error && esErrorColumnaFaltante(resRegExt.error)) {
    const resRegBase = await supabase
      .from("matches")
      .select("id, home_team_id, away_team_id, home_score, away_score, result_confirmed, group_name, status")
      .eq("competition_id", competitionId)
      .eq("stage", "fase_regular");
    regulares = (resRegBase.data as MatchRegularRow[] | null) ?? null;
  } else {
    regulares = (resRegExt.data as MatchRegularRow[] | null) ?? null;
  }

  if (!regulares || regulares.length === 0) {
    return { error: "Primero generá el fixture de la fase regular." };
  }
  const pendientes = regulares.filter((p) => !p.result_confirmed).length;
  if (pendientes > 0) {
    return {
      error: `Todavía hay ${pendientes} partido${pendientes > 1 ? "s" : ""} sin confirmar. Las llaves se generan cuando termina la fase regular.`,
    };
  }

  // Cargar nombres de equipos y parciales de match_sets para el cálculo exacto de cociente de tantos
  const allTeamIds = [...new Set(regulares.flatMap((p) => [p.home_team_id, p.away_team_id]))];
  const allMatchIds = regulares.map((p) => p.id);

  const [{ data: equiposRows }, { data: setsRows }] = await Promise.all([
    supabase.from("teams").select("id, name").in("id", allTeamIds),
    supabase.from("match_sets").select("match_id, home_points, away_points").in("match_id", allMatchIds),
  ]);

  const nombrePorEquipo = new Map<string, string>(
    (equiposRows ?? []).map((e) => [e.id, e.name])
  );

  const setsPorPartido = new Map<string, { homePoints: number; awayPoints: number }>();
  for (const s of setsRows ?? []) {
    const actual = setsPorPartido.get(s.match_id) ?? { homePoints: 0, awayPoints: 0 };
    actual.homePoints += Number(s.home_points ?? 0) || 0;
    actual.awayPoints += Number(s.away_points ?? 0) || 0;
    setsPorPartido.set(s.match_id, actual);
  }

  const mapearPartidosVoley = (lista: MatchRegularRow[]): PartidoVoleyParaTabla[] =>
    lista.map((p) => {
      const homeSets = Number(p.home_score ?? 0);
      const awaySets = Number(p.away_score ?? 0);
      const { homePoints, awayPoints } = extraerTantosPartido(
        p.id,
        setsPorPartido,
        p.sheet_data,
        p.status,
        homeSets,
        awaySets
      );
      return {
        homeTeamId: p.home_team_id,
        awayTeamId: p.away_team_id,
        homeSets,
        awaySets,
        homePoints,
        awayPoints,
        formatoSets: normalizarFormatoSets(p.formato_sets, formatoSetsRegular),
      };
    });

  let cruces: { home: string; away: string; orden: number }[];
  let etapa: Etapa;

  try {
    if (torneo.format === "liga_playoffs") {
      if (allTeamIds.length < torneo.playoff_qualifiers) {
        return { error: "Hay menos equipos que clasificados al playoff configurados." };
      }
      const equiposBase: EquipoBaseVoley[] = allTeamIds.map((teamId) => ({
        teamId,
        nombre: nombrePorEquipo.get(teamId) ?? teamId,
      }));
      const tabla = calculateStandings(equiposBase, mapearPartidosVoley(regulares), {
        paraPlayoffs: true,
      });
      const clasificados = tabla.slice(0, torneo.playoff_qualifiers).map((f) => f.teamId);
      etapa = etapaParaCantidad(clasificados.length);
      cruces = crucesSembrados(clasificados.length).map((c) => ({
        home: clasificados[c.homeIndex],
        away: clasificados[c.awayIndex],
        orden: c.orden,
      }));
    } else {
      // Grupos: tabla federativa por grupo, clasifican los 2 primeros de cada uno
      const nombresGrupos = [
        ...new Set(regulares.map((p) => p.group_name).filter(Boolean)),
      ].sort() as string[];
      const clasificados: { grupo: string; posicion: number; teamId: string }[] = [];

      for (const nombre of nombresGrupos) {
        const delGrupo = regulares.filter((p) => p.group_name === nombre);
        const idsGrupo = [...new Set(delGrupo.flatMap((p) => [p.home_team_id, p.away_team_id]))];
        const equiposGrupo: EquipoBaseVoley[] = idsGrupo.map((teamId) => ({
          teamId,
          nombre: nombrePorEquipo.get(teamId) ?? teamId,
        }));
        const tabla = calculateStandings(equiposGrupo, mapearPartidosVoley(delGrupo), {
          paraPlayoffs: true,
        });
        tabla.slice(0, 2).forEach((f, i) => {
          clasificados.push({ grupo: nombre, posicion: i + 1, teamId: f.teamId });
        });
      }

      if (clasificados.length < 4) {
        return { error: "No hay suficientes equipos clasificados desde los grupos." };
      }
      etapa = etapaParaCantidad(clasificados.length);
      cruces = crucesEntreGrupos(clasificados);
    }
  } catch (err) {
    if (err instanceof AbsoluteTieException) {
      const nombres = err.tiedTeams.map((t) => t.nombre).join(", ");
      return {
        error: `Empate absoluto en la tabla federativa FVF entre: ${nombres}. Administración debe definir manualmente el desempate antes de generar los Play-Offs.`,
        empateAbsoluto: true,
        equiposEmpatados: err.tiedTeams.map((t) => ({
          teamId: t.teamId,
          nombre: t.nombre,
        })),
      };
    }
    throw err;
  }

  const partidos = cruces.map((c) => ({
    competition_id: competitionId,
    stage: etapa,
    stage_order: c.orden,
    home_team_id: c.home,
    away_team_id: c.away,
    formato_sets: formatoSetsPlayoff,
  }));

  let { error } = await supabase.from("matches").insert(partidos);
  if (error && esErrorColumnaFaltante(error)) {
    const partidosSinFormato = partidos.map((p) => {
      const copia: Record<string, unknown> = { ...p };
      delete copia.formato_sets;
      return copia;
    });
    const retry = await supabase.from("matches").insert(partidosSinFormato);
    error = retry.error;
  }
  if (error) return { error: "No se pudieron guardar las llaves." };

  revalidarCompetencias(competitionId);
  return { ok: true, partidos: partidos.length };
}

/**
 * AVANCE AUTOMÁTICO DE LLAVE.
 * Se llama cada vez que un partido de playoff queda confirmado:
 * si era el último pendiente de su etapa, arma la siguiente ronda
 * (ganadores cruzados por stage_order + equipos con bye) o, si era
 * la final, marca el torneo como finalizado.
 */
async function avanzarLlaveSiCorresponde(
  supabase: Awaited<ReturnType<typeof createLfsServerClient>>,
  partidoId: string
) {
  const { data: partido } = await supabase
    .from("matches")
    .select("competition_id, stage")
    .eq("id", partidoId)
    .single();
  if (!partido || partido.stage === "fase_regular") return;

  const { data: deLaEtapa } = await supabase
    .from("matches")
    .select(
      "id, home_team_id, away_team_id, home_score, away_score, result_confirmed, stage_order"
    )
    .eq("competition_id", partido.competition_id)
    .eq("stage", partido.stage)
    .order("stage_order");

  if (!deLaEtapa || deLaEtapa.some((p) => !p.result_confirmed)) return; // todavía falta

  // La final confirmada => torneo terminado
  if (partido.stage === "final") {
    await supabase
      .from("competitions")
      .update({ status: "finalizado" })
      .eq("id", partido.competition_id);
    return;
  }

  const ganadores = deLaEtapa.map((p) =>
    p.home_score > p.away_score ? p.home_team_id : p.away_team_id
  );

  // Equipos con bye: inscriptos que NO jugaron esta etapa (solo pasa en la
  // primera ronda de eliminación directa)
  const { data: inscripciones } = await supabase
    .from("competition_teams")
    .select("team_id")
    .eq("competition_id", partido.competition_id);
  const jugaron = new Set(deLaEtapa.flatMap((p) => [p.home_team_id, p.away_team_id]));
  const { data: rondasAnteriores } = await supabase
    .from("matches")
    .select("home_team_id, away_team_id, home_score, away_score")
    .eq("competition_id", partido.competition_id)
    .neq("stage", "fase_regular")
    .neq("stage", partido.stage);
  const eliminados = new Set(
    (rondasAnteriores ?? []).map((p) =>
      p.home_score > p.away_score ? p.away_team_id : p.home_team_id
    )
  );
  const byes = (inscripciones ?? [])
    .map((i) => i.team_id)
    .filter((id) => !jugaron.has(id) && !eliminados.has(id));

  const participantes = [...ganadores, ...byes];
  if (participantes.length < 2) return;

  const proxima = siguienteEtapa(partido.stage as Etapa) ?? etapaParaCantidad(participantes.length);
  const cruces = emparejarSiguienteRonda(participantes);

  let formatoSetsPlayoff: FormatoSets = 5;
  const { data: torneoFormato } = await supabase
    .from("competitions")
    .select("formato_sets_playoff, formato_sets")
    .eq("id", partido.competition_id)
    .single();
  if (torneoFormato) {
    formatoSetsPlayoff = normalizarFormatoSets(
      torneoFormato.formato_sets_playoff,
      normalizarFormatoSets(torneoFormato.formato_sets, 5)
    );
  }

  const nuevosPartidos = cruces.map((c) => ({
    competition_id: partido.competition_id,
    stage: proxima,
    stage_order: c.orden,
    home_team_id: c.home,
    away_team_id: c.away,
    formato_sets: formatoSetsPlayoff,
  }));

  let { error } = await supabase.from("matches").insert(nuevosPartidos);
  if (error && esErrorColumnaFaltante(error)) {
    const sinFormato = nuevosPartidos.map((p) => {
      const copia: Record<string, unknown> = { ...p };
      delete copia.formato_sets;
      return copia;
    });
    const retry = await supabase.from("matches").insert(sinFormato);
    error = retry.error;
  }

  if (!error && proxima === "final" && cruces.length === 0) {
    await supabase
      .from("competitions")
      .update({ status: "finalizado" })
      .eq("id", partido.competition_id);
  }
}

/** En voleibol no existen los empates: todo partido debe definirse en sets. */
async function validarEmpateVoley(
  homeScore: number,
  awayScore: number
): Promise<string | null> {
  if (homeScore === awayScore) {
    return "En voleibol no existen los empates: cargá el resultado final en sets (ej: 3-1 o 3-2 en Bo5; 2-0 o 2-1 en Bo3).";
  }
  return null;
}

// ============================================================================
// PROGRAMACIÓN DE PARTIDOS (día, hora, cancha, árbitro, formato sets, suspender)
// ============================================================================

/**
 * Permite a Administración adaptar cualquier partido individual (ej. Primera o Play-Offs)
 * entre Al mejor de 3 sets (Bo3) y Al mejor de 5 sets (Bo5).
 */
export async function actualizarFormatoSetsPartido(matchId: string, formatoSets: 3 | 5) {
  const { supabase } = await requireAdmin();

  if (formatoSets !== 3 && formatoSets !== 5) {
    return { error: "El formato de sets debe ser 3 (Al mejor de 3) o 5 (Al mejor de 5)." };
  }

  const { data: partido } = await supabase
    .from("matches")
    .select("competition_id, result_confirmed")
    .eq("id", matchId)
    .single();

  if (!partido) return { error: "El partido no existe." };
  if (partido.result_confirmed) {
    return { error: "No se puede cambiar el formato de sets de un partido ya confirmado." };
  }

  const { error } = await supabase
    .from("matches")
    .update({ formato_sets: formatoSets })
    .eq("id", matchId);

  if (error) {
    return { error: "No se pudo actualizar el formato de sets del partido." };
  }

  revalidarCompetencias(partido.competition_id);
  revalidatePath(`/arbitro/planilla/${matchId}`);
  revalidatePath(`/partido/${matchId}`);
  return { ok: true, formatoSets };
}

export async function actualizarPartido(partidoId: string, formData: FormData) {
  const { supabase } = await requireAdmin();

  const competitionId = formData.get("competitionId") as string;
  const matchdayRaw = (formData.get("matchday") as string)?.trim();
  const scheduledRaw = (formData.get("scheduled_at") as string)?.trim();
  const venueId = (formData.get("venue_id") as string) || null;
  const refereeId = (formData.get("referee_id") as string) || null;
  const status = (formData.get("status") as string) || "programado";
  const notes = (formData.get("notes") as string)?.trim() || null;

  if (!["programado", "suspendido"].includes(status)) {
    return { error: "Estado inválido." };
  }

  const { error } = await supabase
    .from("matches")
    .update({
      matchday: matchdayRaw ? Number(matchdayRaw) : null,
      scheduled_at: scheduledRaw ? new Date(scheduledRaw).toISOString() : null,
      venue_id: venueId,
      referee_id: refereeId,
      status,
      notes,
    })
    .eq("id", partidoId);

  if (error) return { error: "No se pudo actualizar el partido." };

  revalidarCompetencias(competitionId);
  return { ok: true };
}

// ============================================================================
// RESULTADOS EN SETS (VOLEIBOL FVF)
// ============================================================================

function parsearSets(valor: FormDataEntryValue | null): number | null {
  const n = Number(valor);
  if (valor === null || valor === "" || !Number.isInteger(n) || n < 0 || n > 5) return null;
  return n;
}

/** El árbitro designado carga el resultado en sets → queda PENDIENTE de confirmación. */
export async function cargarResultadoArbitro(partidoId: string, formData: FormData) {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No hay una sesión activa." };

  const homeScore = parsearSets(formData.get("home_score"));
  const awayScore = parsearSets(formData.get("away_score"));
  if (homeScore === null || awayScore === null) {
    return { error: "Los sets deben ser números enteros entre 0 y 5." };
  }

  const errorEmpate = await validarEmpateVoley(homeScore, awayScore);
  if (errorEmpate) return { error: errorEmpate };

  // RLS garantiza que solo el árbitro designado puede actualizar este partido
  const { data, error } = await supabase
    .from("matches")
    .update({
      home_score: homeScore,
      away_score: awayScore,
      status: "jugado",
      result_confirmed: false,
    })
    .eq("id", partidoId)
    .eq("status", "programado")
    .select("competition_id");

  if (error || !data || data.length === 0) {
    return { error: "No se pudo cargar (¿estás designado en este partido?)." };
  }

  revalidarCompetencias(data[0].competition_id);
  return { ok: true };
}

/** La federación carga el resultado en sets directamente → queda CONFIRMADO. */
export async function cargarResultadoAdmin(partidoId: string, formData: FormData) {
  const { supabase } = await requireAdmin();

  const competitionId = formData.get("competitionId") as string;
  const homeScore = parsearSets(formData.get("home_score"));
  const awayScore = parsearSets(formData.get("away_score"));
  if (homeScore === null || awayScore === null) {
    return { error: "Los sets deben ser números enteros entre 0 y 5." };
  }

  const errorEmpate = await validarEmpateVoley(homeScore, awayScore);
  if (errorEmpate) return { error: errorEmpate };

  // estado previo: solo se descuentan suspensiones al pasar a confirmado
  const { data: previo } = await supabase
    .from("matches")
    .select("result_confirmed")
    .eq("id", partidoId)
    .single();

  const { error } = await supabase
    .from("matches")
    .update({
      home_score: homeScore,
      away_score: awayScore,
      status: "jugado",
      result_confirmed: true,
    })
    .eq("id", partidoId);

  if (error) return { error: "No se pudo cargar el resultado." };

  if (!previo?.result_confirmed) {
    await descontarSuspensionesDelPartido(supabase, partidoId);
    await avanzarLlaveSiCorresponde(supabase, partidoId);
  }

  revalidarCompetencias(competitionId);
  return { ok: true };
}

/** La federación confirma lo que cargó el árbitro → entra a la tabla federativa. */
export async function confirmarResultado(partidoId: string, competitionId: string) {
  const { supabase } = await requireAdmin();

  const { data: previo } = await supabase
    .from("matches")
    .select("result_confirmed, home_score, away_score, stage")
    .eq("id", partidoId)
    .single();

  if (previo && previo.home_score !== null && previo.home_score === previo.away_score) {
    return {
      error: "En voleibol no puede haber empate: corregí el marcador en sets antes de confirmar.",
    };
  }

  const { error } = await supabase
    .from("matches")
    .update({ result_confirmed: true })
    .eq("id", partidoId);

  if (error) return { error: "No se pudo confirmar el resultado." };

  if (!previo?.result_confirmed) {
    await descontarSuspensionesDelPartido(supabase, partidoId);
    await avanzarLlaveSiCorresponde(supabase, partidoId);
  }

  revalidarCompetencias(competitionId);
  return { ok: true };
}

/**
 * W.O. reglamentario FVF (Voleibol):
 * - En Bo5: 3-0 en sets con parciales 25-0, 25-0, 25-0 (75-0 tantos).
 * - En Bo3: 2-0 en sets con parciales 25-0, 25-0 (50-0 tantos).
 * Registra los parciales en `match_sets` y `sheet_data`, y genera multa automática.
 */
export async function marcarWO(partidoId: string, competitionId: string, ganador: "home" | "away") {
  const { supabase } = await requireAdmin();

  let torneoFormatoSets: FormatoSets = 5;
  let torneoFormatoPlayoff: FormatoSets = 5;

  const { data: torneoExt, error: errorTorneoExt } = await supabase
    .from("competitions")
    .select("id, formato_sets, formato_sets_playoff")
    .eq("id", competitionId)
    .single();

  if (errorTorneoExt && esErrorColumnaFaltante(errorTorneoExt)) {
    const { data: torneoBase } = await supabase
      .from("competitions")
      .select("id")
      .eq("id", competitionId)
      .single();
    if (!torneoBase) return { error: "El torneo no existe." };
  } else if (!torneoExt) {
    return { error: "El torneo no existe." };
  } else {
    torneoFormatoSets = normalizarFormatoSets(torneoExt.formato_sets, 5);
    torneoFormatoPlayoff = normalizarFormatoSets(torneoExt.formato_sets_playoff, torneoFormatoSets);
  }

  type PrevioMatch = {
    result_confirmed: boolean;
    home_team_id: string;
    away_team_id: string;
    stage?: string | null;
    formato_sets?: number | null;
  };

  let previo: PrevioMatch | null = null;
  const resPrevExt = await supabase
    .from("matches")
    .select("result_confirmed, home_team_id, away_team_id, stage, formato_sets")
    .eq("id", partidoId)
    .single();

  if (resPrevExt.error && esErrorColumnaFaltante(resPrevExt.error)) {
    const resPrevBase = await supabase
      .from("matches")
      .select("result_confirmed, home_team_id, away_team_id, stage")
      .eq("id", partidoId)
      .single();
    previo = (resPrevBase.data as PrevioMatch | null) ?? null;
  } else {
    previo = (resPrevExt.data as PrevioMatch | null) ?? null;
  }

  if (!previo) return { error: "El partido no existe." };

  const esPlayoff = (previo.stage ?? "fase_regular") !== "fase_regular";
  const formatoEfectivo = normalizarFormatoSets(
    previo.formato_sets,
    esPlayoff ? torneoFormatoPlayoff : torneoFormatoSets
  );
  const setsGanador = setsParaGanar(formatoEfectivo); // 3 en Bo5, 2 en Bo3
  const homeScore = ganador === "home" ? setsGanador : 0;
  const awayScore = ganador === "away" ? setsGanador : 0;
  const winnerTeamId = ganador === "home" ? previo.home_team_id : previo.away_team_id;

  const setsWO = Array.from({ length: setsGanador }, (_, idx) => ({
    numero: idx + 1,
    home: ganador === "home" ? 25 : 0,
    away: ganador === "away" ? 25 : 0,
    finalizado: true,
  }));

  let { error } = await supabase
    .from("matches")
    .update({
      home_score: homeScore,
      away_score: awayScore,
      status: "wo",
      result_confirmed: true,
      sheet_data: {
        wo: true,
        formatoSets: formatoEfectivo,
        sets: setsWO,
      },
    })
    .eq("id", partidoId);

  if (error && esErrorColumnaFaltante(error)) {
    const retry = await supabase
      .from("matches")
      .update({
        home_score: homeScore,
        away_score: awayScore,
        status: "wo",
        result_confirmed: true,
      })
      .eq("id", partidoId);
    error = retry.error;
  }

  if (error) return { error: "No se pudo marcar el W.O." };

  // Guardar parciales oficiales 25-0 por set en match_sets (best-effort si la tabla existe)
  const ahoraIso = new Date().toISOString();
  await supabase.from("match_sets").delete().eq("match_id", partidoId);
  await supabase.from("match_sets").upsert(
    setsWO.map((s) => ({
      match_id: partidoId,
      set_number: s.numero,
      home_points: s.home,
      away_points: s.away,
      winner_team_id: winnerTeamId,
      finalizado: true,
      finalizado_at: ahoraIso,
    })),
    { onConflict: "match_id,set_number" }
  );

  if (!previo.result_confirmed) {
    await descontarSuspensionesDelPartido(supabase, partidoId);
    await avanzarLlaveSiCorresponde(supabase, partidoId);

    // MULTA AUTOMÁTICA POR W.O. (Tesorería FVF): multa al club del equipo ausente.
    const perdedorId = ganador === "home" ? previo.away_team_id : previo.home_team_id;
    if (perdedorId) {
      const { data: equipoPerdedor } = await supabase
        .from("teams")
        .select("club_id, name")
        .eq("id", perdedorId)
        .single();
      if (equipoPerdedor?.club_id) {
        await crearMultaAutomatica({
          clubId: equipoPerdedor.club_id,
          competitionId,
          tipo: "multa_wo",
          descripcion: `${equipoPerdedor.name} — W.O. (${setsGanador}-0 sets · 25-0 por set)`,
          eventoOrigenId: null,
        });
      }
    }
  }

  revalidarCompetencias(competitionId);
  return { ok: true, setsGanador, formatoSets: formatoEfectivo };
}
