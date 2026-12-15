import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Trophy, Users, CalendarRange, ListOrdered, Ban, GitBranch } from "lucide-react";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import {
  calculateStandings,
  type FilaTablaVoley,
  type PartidoVoleyParaTabla,
} from "@/lib/core/competencias/tabla";
import {
  BADGE_RAMA_CLASE,
  ETIQUETA_RAMA,
  type RamaCompetencia,
} from "@/lib/config/brand";
import { cantidadFechas, cantidadPartidos } from "@/lib/core/competencias/fixture";
import { TablaPosiciones } from "@/components/competencias/TablaPosiciones";
import {
  FixtureEditable,
  type ParcialSetUI,
  type PartidoUI,
} from "@/components/competencias/FixtureEditable";
import { GestionEquiposTorneo } from "@/components/competencias/GestionEquiposTorneo";
import { AccionesTorneo } from "@/components/competencias/AccionesTorneo";
import { BotonGenerarFixture } from "@/components/competencias/BotonGenerarFixture";
import { BotonGenerarPlayoffs } from "@/components/competencias/BotonGenerarPlayoffs";
import { LlavesPlayoff } from "@/components/competencias/LlavesPlayoff";
import type { Etapa } from "@/lib/core/competencias/playoff";

/**
 * DETALLE DE TORNEO FVF (admin)
 * Equipos inscriptos · Fixture editable en sets (Bo3/Bo5) · Tabla federativa FVF 3-2-1-0.
 */

const FORMATO_UI: Record<string, string> = {
  liga: "Liga — todos contra todos",
  eliminacion: "Eliminación directa",
  grupos_playoffs: "Grupos + Play-Offs",
  liga_playoffs: "Liga + Play-Offs",
};

const ETIQUETA_MOTIVO_SANCION: Record<string, string> = {
  descalificacion: "Descalificación (FIVB)",
  expulsion_set: "Expulsión de set (FIVB)",
  roja: "Sanción disciplinaria FIVB",
  amarilla: "Sanción disciplinaria FIVB",
};

export default async function DetalleTorneo({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: torneo } = await supabase
    .from("competitions")
    .select("*, categories(name)")
    .eq("id", id)
    .single();
  if (!torneo) notFound();

  const [
    { data: inscripciones },
    { data: partidos },
    { data: canchas },
    { data: arbitros },
    { data: clubes },
    { data: suspensionesRaw },
  ] = await Promise.all([
    supabase
      .from("competition_teams")
      .select("team_id, teams(id, name, club_id, clubs(name))")
      .eq("competition_id", id)
      .order("created_at"),
    supabase
      .from("matches")
      .select("*")
      .eq("competition_id", id)
      .order("matchday", { ascending: true, nullsFirst: false })
      .order("created_at"),
    supabase.from("venues").select("id, name").order("name"),
    supabase.from("profiles").select("id, full_name").eq("role", "arbitro").order("full_name"),
    supabase.from("clubs").select("id, name").eq("status", "habilitado").order("name"),
    supabase
      .from("player_suspensions")
      .select("id, motivo, partidos_pendientes, players(first_name, last_name), teams(name)")
      .eq("competition_id", id)
      .gt("partidos_pendientes", 0)
      .order("created_at", { ascending: false }),
  ]);

  const ramaRaw = typeof torneo.rama === "string" ? torneo.rama : "mixto";
  const rama: RamaCompetencia =
    ramaRaw === "femenino" || ramaRaw === "masculino" || ramaRaw === "mixto"
      ? ramaRaw
      : "mixto";
  const formatoSetsRegular: 3 | 5 = torneo.formato_sets === 3 ? 3 : 5;
  const formatoSetsPlayoff: 3 | 5 =
    torneo.formato_sets_playoff === 3
      ? 3
      : torneo.formato_sets_playoff === 5
        ? 5
        : formatoSetsRegular;

  // Parciales de sets desde public.match_sets (con fallback a matches.sheet_data.sets)
  const matchIds = (partidos ?? []).map((p) => p.id);
  const setsPorPartido = new Map<string, ParcialSetUI[]>();
  if (matchIds.length > 0) {
    const { data: matchSets } = await supabase
      .from("match_sets")
      .select("match_id, set_number, home_points, away_points, finalizado")
      .in("match_id", matchIds)
      .order("set_number", { ascending: true });

    for (const s of matchSets ?? []) {
      const lista = setsPorPartido.get(s.match_id) ?? [];
      lista.push({
        numero: Number(s.set_number),
        home: Number(s.home_points ?? 0),
        away: Number(s.away_points ?? 0),
        finalizado: Boolean(s.finalizado),
      });
      setsPorPartido.set(s.match_id, lista);
    }
  }

  function obtenerParcialesPartido(matchId: string, sheetDataRaw: unknown): ParcialSetUI[] {
    const deTabla = setsPorPartido.get(matchId);
    if (deTabla && deTabla.length > 0) return deTabla;

    const sheetData = (sheetDataRaw ?? {}) as Record<string, unknown>;
    if (!Array.isArray(sheetData.sets)) return [];

    const parciales: ParcialSetUI[] = [];
    for (let i = 0; i < sheetData.sets.length; i++) {
      const item = sheetData.sets[i] as Record<string, unknown> | null;
      if (!item || typeof item !== "object") continue;
      const home = Number(item.home ?? item.home_points ?? 0);
      const away = Number(item.away ?? item.away_points ?? 0);
      const finalizado = Boolean(item.finalizado);
      if (home === 0 && away === 0 && !finalizado) continue;
      parciales.push({
        numero: Number(item.numero ?? item.set_number ?? i + 1),
        home,
        away,
        finalizado,
      });
    }
    return parciales;
  }

  const equipos = (inscripciones ?? []).map((i) => {
    const team = i.teams as unknown as { id: string; name: string; clubs: { name: string } | null };
    return {
      teamId: team.id,
      nombre: team.name,
      clubNombre: team.clubs?.name ?? "",
    };
  });

  const nombreEquipo = new Map(equipos.map((e) => [e.teamId, e.nombre]));
  const nombreCancha = new Map((canchas ?? []).map((c) => [c.id, c.name]));
  const nombreArbitro = new Map((arbitros ?? []).map((a) => [a.id, a.full_name]));

  const partidosUI: PartidoUI[] = (partidos ?? []).map((p) => {
    const stage = (p.stage ?? "fase_regular") as Etapa;
    const formatoPorDefecto = stage === "fase_regular" ? formatoSetsRegular : formatoSetsPlayoff;
    const formatoPartido: 3 | 5 =
      p.formato_sets === 3 ? 3 : p.formato_sets === 5 ? 5 : formatoPorDefecto;

    return {
      id: p.id,
      matchday: p.matchday,
      round: p.round,
      stage,
      group_name: p.group_name ?? null,
      stage_order: p.stage_order ?? null,
      homeNombre: nombreEquipo.get(p.home_team_id) ?? "—",
      awayNombre: nombreEquipo.get(p.away_team_id) ?? "—",
      scheduled_at: p.scheduled_at,
      venue_id: p.venue_id ?? null,
      venueNombre: p.venue_id ? (nombreCancha.get(p.venue_id) ?? null) : null,
      referee_id: p.referee_id,
      refereeNombre: p.referee_id ? (nombreArbitro.get(p.referee_id) ?? null) : null,
      status: p.status,
      home_score: p.home_score,
      away_score: p.away_score,
      result_confirmed: p.result_confirmed,
      notes: p.notes,
      formato_sets: formatoPartido,
      parciales: obtenerParcialesPartido(p.id, p.sheet_data),
    };
  });

  // Tabla federativa FVF: solo resultados CONFIRMADOS de fase regular (Play-Offs no suman)
  const partidosRegulares = (partidos ?? []).filter(
    (p) => (p.stage ?? "fase_regular") === "fase_regular"
  );
  const confirmados = partidosRegulares.filter(
    (p) => p.result_confirmed && p.home_score !== null && p.away_score !== null
  );

  function aPartidoVoleyParaTabla(p: (typeof confirmados)[number]): PartidoVoleyParaTabla {
    const formatoSets: 3 | 5 =
      p.formato_sets === 3 ? 3 : p.formato_sets === 5 ? 5 : formatoSetsRegular;
    const parciales = obtenerParcialesPartido(p.id, p.sheet_data);

    let homePoints = 0;
    let awayPoints = 0;
    if (parciales.length > 0) {
      const finalizados = parciales.filter((s) => s.finalizado);
      const aSumar = finalizados.length > 0 ? finalizados : parciales;
      for (const s of aSumar) {
        homePoints += s.home;
        awayPoints += s.away;
      }
    } else if (p.status === "wo") {
      homePoints = (p.home_score ?? 0) * 25;
      awayPoints = (p.away_score ?? 0) * 25;
    }

    return {
      homeTeamId: p.home_team_id,
      awayTeamId: p.away_team_id,
      homeSets: p.home_score ?? 0,
      awaySets: p.away_score ?? 0,
      homePoints,
      awayPoints,
      formatoSets,
    };
  }

  const armarTablaFederativa = (teamIds: string[], lista: typeof confirmados): FilaTablaVoley[] => {
    const equiposBase = teamIds.map((teamId) => ({
      teamId,
      nombre: nombreEquipo.get(teamId) ?? "—",
    }));
    return calculateStandings(equiposBase, lista.map(aPartidoVoleyParaTabla));
  };

  let seccionesTabla: { titulo: string | null; filas: FilaTablaVoley[] }[];
  if (torneo.format === "grupos_playoffs") {
    const grupos = [
      ...new Set(partidosRegulares.map((p) => p.group_name).filter(Boolean)),
    ].sort() as string[];
    seccionesTabla = grupos.map((g) => {
      const todosDelGrupo = partidosRegulares.filter((p) => p.group_name === g);
      const confirmadosGrupo = confirmados.filter((p) => p.group_name === g);
      const equiposGrupo = [
        ...new Set(todosDelGrupo.flatMap((p) => [p.home_team_id, p.away_team_id])),
      ];
      return {
        titulo: `Grupo ${g}`,
        filas: armarTablaFederativa(equiposGrupo, confirmadosGrupo),
      };
    });
    if (seccionesTabla.length === 0) {
      seccionesTabla = [
        {
          titulo: null,
          filas: armarTablaFederativa(
            equipos.map((e) => e.teamId),
            []
          ),
        },
      ];
    }
  } else {
    seccionesTabla = [
      {
        titulo: null,
        filas: armarTablaFederativa(
          equipos.map((e) => e.teamId),
          confirmados
        ),
      },
    ];
  }

  const categoria = (torneo.categories as unknown as { name: string } | null)?.name ?? "—";
  const hayFixture = (partidos ?? []).length > 0;

  // Play-Offs: llaves generadas, formato con play-off y fase regular completa
  const partidosPlayoff = partidosUI.filter((p) => p.stage !== "fase_regular");
  const formatoConPlayoff =
    torneo.format === "liga_playoffs" || torneo.format === "grupos_playoffs";
  const faseRegularCompleta =
    partidosRegulares.length > 0 && partidosRegulares.every((p) => p.result_confirmed);

  // Campeón: ganador de la final confirmada
  const final = (partidos ?? []).find(
    (p) => p.stage === "final" && p.result_confirmed && p.home_score !== null && p.away_score !== null
  );
  const campeon = final
    ? nombreEquipo.get(
        final.home_score > final.away_score ? final.home_team_id : final.away_team_id
      )
    : null;

  const resumenPuntaje =
    formatoSetsRegular === 3
      ? "2-0 → 3 pts / 0 pts · 2-1 → 2 pts / 1 pt"
      : "3-0 o 3-1 → 3 pts / 0 pts · 3-2 → 2 pts / 1 pt";

  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto">
      {/* Encabezado del torneo FVF */}
      <div className="border-b border-slate-200 pb-4 flex flex-col gap-3">
        <Link
          href="/admin/competencias"
          className="text-xs font-bold text-slate-400 hover:text-[#F97316] transition flex items-center gap-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Volver a Competencias
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-2xl font-black text-[#1A2A44] flex items-center gap-2">
                <Trophy className="w-7 h-7 text-[#F97316]" />
                {torneo.name}
              </h1>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${BADGE_RAMA_CLASE[rama]}`}
              >
                Rama {ETIQUETA_RAMA[rama]}
              </span>
            </div>

            <p className="text-slate-500 text-xs">
              {categoria} · Temporada {torneo.season} · {FORMATO_UI[torneo.format] ?? torneo.format} ·{" "}
              {torneo.rounds === 2 ? "Ida y vuelta" : "Solo ida"}
              {torneo.format === "liga_playoffs" &&
                ` · Clasifican ${torneo.playoff_qualifiers} a Play-Offs`}
              {torneo.format === "grupos_playoffs" &&
                ` · ${torneo.groups_count} grupos · Clasifican 2 por grupo`}
            </p>

            {/* Resumen técnico de Voleibol FVF: formatos de sets y puntaje 3-2-1-0 */}
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A2A44]/5 border border-[#1A2A44]/15 px-2.5 py-1 font-bold text-[#1A2A44]">
                Fase Regular:{" "}
                <strong className="text-[#F97316]">
                  Al mejor de {formatoSetsRegular} sets (Bo{formatoSetsRegular})
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A2A44]/5 border border-[#1A2A44]/15 px-2.5 py-1 font-bold text-[#1A2A44]">
                Play-Offs:{" "}
                <strong className="text-[#F97316]">
                  Al mejor de {formatoSetsPlayoff} sets (Bo{formatoSetsPlayoff})
                </strong>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-orange-50 border border-orange-200 px-2.5 py-1 font-semibold text-[#1A2A44]">
                Puntaje FVF 3-2-1-0: <span className="text-slate-600">{resumenPuntaje}</span>
              </span>
            </div>
          </div>
          <AccionesTorneo competitionId={id} estado={torneo.status} />
        </div>
      </div>

      {/* Equipos */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col gap-3">
        <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
          <Users className="w-4 h-4 text-[#F97316]" />
          Equipos inscriptos ({equipos.length})
        </h2>
        <GestionEquiposTorneo
          competitionId={id}
          equipos={equipos}
          clubesDisponibles={(clubes ?? []).map((c) => ({ id: c.id, nombre: c.name }))}
        />
      </section>

      {/* Fixture */}
      <section className="flex flex-col gap-3">
        <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
          <CalendarRange className="w-4 h-4 text-[#F97316]" />
          Fixture y Resultados en Sets
        </h2>

        {!hayFixture && (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm flex flex-col items-center gap-3 text-center">
            {torneo.format === "eliminacion" ? (
              <p className="text-sm text-slate-500 max-w-md">
                Se sortea la primera ronda de la llave con los {equipos.length} equipos. Los que
                sobran pasan de ronda automáticamente.
              </p>
            ) : torneo.format === "grupos_playoffs" ? (
              <p className="text-sm text-slate-500 max-w-md">
                Se reparten los {equipos.length} equipos en {torneo.groups_count} grupos parejos
                (serpiente) y cada grupo juega todos contra todos.
              </p>
            ) : (
              <p className="text-sm text-slate-500 max-w-md">
                Con {equipos.length} equipos a {torneo.rounds === 2 ? "ida y vuelta" : "una vuelta"}{" "}
                el torneo tendrá <strong>{cantidadPartidos(equipos.length, torneo.rounds)}</strong>{" "}
                partidos en <strong>{cantidadFechas(equipos.length, torneo.rounds)}</strong> fechas.
              </p>
            )}
            <BotonGenerarFixture competitionId={id} cantidadEquipos={equipos.length} />
          </div>
        )}

        {hayFixture && (
          <FixtureEditable
            competitionId={id}
            partidos={partidosUI}
            canchas={(canchas ?? []).map((c) => ({ id: c.id, nombre: c.name }))}
            arbitros={(arbitros ?? []).map((a) => ({ id: a.id, nombre: a.full_name }))}
            formatoSetsRegular={formatoSetsRegular}
            formatoSetsPlayoff={formatoSetsPlayoff}
          />
        )}
      </section>

      {/* Campeón */}
      {campeon && (
        <section className="bg-gradient-to-r from-[#1A2A44] to-[#2A3A5C] rounded-2xl p-6 shadow-md text-center flex flex-col items-center gap-1">
          <Trophy className="w-8 h-8 text-[#F97316]" />
          <p className="text-[10px] font-bold uppercase tracking-widest text-white/60">
            Campeón del torneo · Rama {ETIQUETA_RAMA[rama]}
          </p>
          <p className="font-serif text-2xl font-black text-white">{campeon}</p>
        </section>
      )}

      {/* Llaves de Play-Offs */}
      {(partidosPlayoff.length > 0 || (formatoConPlayoff && hayFixture)) && (
        <section className="flex flex-col gap-3">
          <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-[#F97316]" />
            Llaves de Play-Offs
          </h2>
          {partidosPlayoff.length > 0 ? (
            <LlavesPlayoff
              formatoSetsPlayoff={formatoSetsPlayoff}
              partidos={partidosPlayoff.map((p) => ({
                id: p.id,
                stage: p.stage,
                stage_order: p.stage_order,
                homeNombre: p.homeNombre,
                awayNombre: p.awayNombre,
                home_score: p.home_score,
                away_score: p.away_score,
                result_confirmed: p.result_confirmed,
                formato_sets: p.formato_sets,
                parciales: (p.parciales ?? []).map((s) => ({
                  numero: s.numero,
                  home: s.home,
                  away: s.away,
                })),
              }))}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm flex flex-col items-center gap-3 text-center">
              <p className="text-sm text-slate-500 max-w-md">
                Cuando termine la fase regular se generan los cruces eliminatorios aplicando la
                tabla federativa FVF y su jerarquía oficial de desempate.
              </p>
              <BotonGenerarPlayoffs
                competitionId={id}
                faseRegularCompleta={faseRegularCompleta}
                formatoSetsPlayoff={formatoSetsPlayoff}
              />
            </div>
          )}
        </section>
      )}

      {/* Tabla de posiciones federativa FVF */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
            <ListOrdered className="w-4 h-4 text-[#F97316]" />
            Tabla de posiciones federativa FVF
          </h2>
          <span className="text-[11px] font-bold text-slate-500">
            Solo fase regular confirmada
            {formatoConPlayoff && " · Los partidos de Play-Offs no suman puntos"}
          </span>
        </div>
        {seccionesTabla.map((s) => (
          <div key={s.titulo ?? "tabla"} className="flex flex-col gap-2">
            {s.titulo && (
              <p className="text-xs font-black text-[#1A2A44] uppercase tracking-wide">
                {s.titulo}
              </p>
            )}
            <TablaPosiciones filasFederativas={s.filas} formatoSets={formatoSetsRegular} />
          </div>
        ))}
      </section>

      {/* Disciplina FIVB: suspensiones activas del torneo */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col gap-3">
        <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
          <Ban className="w-4 h-4 text-red-600" />
          Suspensiones activas ({(suspensionesRaw ?? []).length})
        </h2>
        <p className="text-[10px] text-slate-400 -mt-2">
          Registro disciplinario FIVB: las suspensiones vigentes por descalificación o resolución
          federativa se descuentan automáticamente al confirmarse cada partido del equipo. El/la
          jugador/a no puede ser convocado/a mientras cumpla sanción.
        </p>

        {(suspensionesRaw ?? []).length === 0 ? (
          <p className="text-xs text-slate-400 py-2">No hay jugadores suspendidos en este torneo.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {(suspensionesRaw ?? []).map((s) => {
              const jugador = s.players as unknown as { first_name: string; last_name: string } | null;
              const equipo = s.teams as unknown as { name: string } | null;
              const motivoLabel =
                ETIQUETA_MOTIVO_SANCION[s.motivo] ?? s.motivo ?? "Sanción disciplinaria FIVB";
              return (
                <li
                  key={s.id}
                  className="border border-red-100 bg-red-50/50 rounded-xl px-3 py-2 flex items-center gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-[#1A2A44] text-sm truncate">
                      {jugador ? `${jugador.last_name}, ${jugador.first_name}` : "—"}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {equipo?.name ?? "—"} · {motivoLabel}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] font-black text-red-700 bg-red-100 rounded-full px-2.5 py-1">
                    {s.partidos_pendientes} fecha{s.partidos_pendientes > 1 ? "s" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
