import { redirect } from "next/navigation";
import Link from "next/link";
import {
  Trophy,
  Calendar,
  MapPin,
  ShieldCheck,
  AlertCircle,
  FileDown,
  BarChart3,
} from "lucide-react";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import {
  calculateStandings,
  type PartidoVoleyParaTabla,
} from "@/lib/core/competencias/tabla";
import {
  BADGE_RAMA_CLASE,
  ETIQUETA_RAMA,
  type RamaCompetencia,
} from "@/lib/config/brand";
import { TablaPosiciones } from "@/components/competencias/TablaPosiciones";
import { GestionPlantelClub } from "@/components/planilla/GestionPlantelClub";
import { BotonResultadoCompartibleClub } from "@/components/club/BotonResultadoCompartibleClub";
import { obtenerEstadosPlanilla } from "@/lib/actions/planilla.actions";

/**
 * PARTIDOS DEL CLUB — FEDERACIÓN DE VOLEIBOL FUEGUINA (FVF)
 * Por cada torneo en que participa: métricas de voleibol (Sets a Favor, Sets en Contra,
 * Cociente de Sets y Puntos 3-2-1-0), próximos partidos, resultados y tabla oficial FVF.
 */

function fechaLinda(iso: string | null): string {
  if (!iso) return "A definir";
  return new Intl.DateTimeFormat("es-AR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function normalizarRama(rama: unknown): RamaCompetencia {
  if (rama === "femenino" || rama === "masculino" || rama === "mixto") return rama;
  return "mixto";
}

function normalizarFormatoSets(val: unknown): 3 | 5 {
  return val === 3 ? 3 : 5;
}

function formatearCocienteSets(favor: number, contra: number, cociente: number): string {
  if (contra === 0) return favor > 0 ? "MAX" : "—";
  if (cociente >= 999999) return "MAX";
  return cociente.toFixed(3);
}

function extraerTantosPartido(
  partido: {
    id: string;
    home_score: number | null;
    away_score: number | null;
    status?: string | null;
    sheet_data?: unknown;
  },
  setsPorPartido: Map<string, Array<{ home_points: number; away_points: number }>>
): { homePoints: number; awayPoints: number } {
  const dbSets = setsPorPartido.get(partido.id);
  if (dbSets && dbSets.length > 0) {
    return dbSets.reduce(
      (acc, s) => ({
        homePoints: acc.homePoints + (s.home_points ?? 0),
        awayPoints: acc.awayPoints + (s.away_points ?? 0),
      }),
      { homePoints: 0, awayPoints: 0 }
    );
  }

  const sheet = (partido.sheet_data ?? {}) as Record<string, unknown>;
  if (Array.isArray(sheet.sets) && sheet.sets.length > 0) {
    return (sheet.sets as Array<{ home?: number; away?: number }>).reduce(
      (acc, s) => ({
        homePoints: acc.homePoints + Number(s?.home ?? 0),
        awayPoints: acc.awayPoints + Number(s?.away ?? 0),
      }),
      { homePoints: 0, awayPoints: 0 }
    );
  }

  if (partido.status === "wo") {
    const hs = partido.home_score ?? 0;
    const as_ = partido.away_score ?? 0;
    return {
      homePoints: hs > as_ ? hs * 25 : 0,
      awayPoints: as_ > hs ? as_ * 25 : 0,
    };
  }

  return { homePoints: 0, awayPoints: 0 };
}

export default async function ClubPartidos() {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("club_id")
    .eq("id", user.id)
    .single();
  if (!profile?.club_id) redirect("/club/dashboard");

  const { data: club } = await supabase
    .from("clubs")
    .select("id, name")
    .eq("id", profile.club_id)
    .single();
  if (!club) redirect("/login");

  // Mis equipos (puedo tener varios por categoría y rama)
  const { data: misEquipos } = await supabase
    .from("teams")
    .select("id, name, category_id")
    .eq("club_id", club.id);
  const misTeamIds = (misEquipos ?? []).map((t) => t.id);

  // Torneos en los que participo
  const { data: inscripciones } = misTeamIds.length
    ? await supabase
        .from("competition_teams")
        .select("competition_id, team_id")
        .in("team_id", misTeamIds)
    : { data: [] };

  const competitionIds = [...new Set((inscripciones ?? []).map((i) => i.competition_id))];

  const { data: torneos } = competitionIds.length
    ? await supabase
        .from("competitions")
        .select("*, categories(name)")
        .in("id", competitionIds)
        .order("created_at", { ascending: false })
    : { data: [] };

  return (
    <div className="max-w-5xl mx-auto flex flex-col gap-6">
      {/* Encabezado */}
      <div className="border-b border-slate-200 pb-4">
        <h2 className="font-serif text-2xl font-black text-[#1A2A44] flex items-center gap-2">
          <Trophy className="w-7 h-7 text-[#F97316]" />
          Partidos y Competencias
        </h2>
        <p className="text-slate-500 text-xs mt-0.5">
          Cronogramas, resultados en sets, planillas oficiales y tablas federativas de tus equipos.
        </p>
      </div>

      {(torneos ?? []).length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center shadow-sm flex flex-col items-center gap-2">
          <Trophy className="w-8 h-8 text-slate-300" />
          <p className="font-serif text-lg font-bold text-[#1A2A44]">
            Tu club todavía no participa de ningún torneo
          </p>
          <p className="text-xs text-slate-500 max-w-sm">
            Cuando la federación cree un torneo y tu club esté habilitado, los partidos y la tabla
            aparecen acá automáticamente.
          </p>
        </div>
      )}

      {await Promise.all(
        (torneos ?? []).map(async (torneo) => {
          const [{ data: partidos }, { data: insc }, { data: canchas }] = await Promise.all([
            supabase
              .from("matches")
              .select("*")
              .eq("competition_id", torneo.id)
              .order("matchday", { ascending: true, nullsFirst: false }),
            supabase
              .from("competition_teams")
              .select("team_id, teams(name)")
              .eq("competition_id", torneo.id),
            supabase.from("venues").select("id, name"),
          ]);

          const nombreEquipo = new Map(
            (insc ?? []).map((i) => [
              i.team_id,
              (i.teams as unknown as { name: string } | null)?.name ?? "—",
            ])
          );
          const nombreCancha = new Map((canchas ?? []).map((c) => [c.id, c.name]));

          const ramaTorneo = normalizarRama(torneo.rama);
          const formatoTorneo = normalizarFormatoSets(torneo.formato_sets);

          // Solo partidos confirmados de fase regular suman para la tabla federativa
          const confirmados = (partidos ?? []).filter(
            (p) =>
              (p.stage ?? "fase_regular") === "fase_regular" &&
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
            const { data: matchSets } = await supabase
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
          }

          const equiposBase = (insc ?? []).map((i) => ({
            teamId: i.team_id,
            nombre: nombreEquipo.get(i.team_id) ?? "—",
          }));

          const partidosVoley: PartidoVoleyParaTabla[] = confirmados.map((p) => {
            const { homePoints, awayPoints } = extraerTantosPartido(p, setsPorPartido);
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

          const tabla = calculateStandings(equiposBase, partidosVoley);

          const misEquiposTorneo = (inscripciones ?? [])
            .filter((i) => i.competition_id === torneo.id)
            .map((i) => i.team_id);

          const mios = (partidos ?? []).filter(
            (p) =>
              misEquiposTorneo.includes(p.home_team_id) ||
              misEquiposTorneo.includes(p.away_team_id)
          );
          const proximos = mios.filter((p) => p.status === "programado").slice(0, 6);
          const jugadosMios = mios
            .filter((p) => p.status === "jugado" || p.status === "wo")
            .slice(-6)
            .reverse();

          // Estado de planilla de cada partido (botón Gestionar Plantel / descarga)
          const estadosPlanilla = await obtenerEstadosPlanilla(mios.map((p) => p.id));

          const categoria = (torneo.categories as unknown as { name: string } | null)?.name ?? "";

          return (
            <section key={torneo.id} className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Trophy className="w-5 h-5 text-[#F97316]" />
                <h2 className="font-serif text-lg font-black text-[#1A2A44]">{torneo.name}</h2>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {categoria} · {torneo.season}
                </span>
                <span
                  className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border ${BADGE_RAMA_CLASE[ramaTorneo]}`}
                >
                  {ETIQUETA_RAMA[ramaTorneo]}
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-orange-50 text-[#F97316] border border-orange-200">
                  Bo{formatoTorneo}
                </span>
              </div>

              {/* Métricas de mis equipos (Voleibol FVF: Sets a Favor / Sets en Contra / Cociente / PTS) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {misEquiposTorneo.map((teamId) => {
                  const fila = tabla.find((f) => f.teamId === teamId);
                  const posicion = tabla.findIndex((f) => f.teamId === teamId) + 1;
                  const cocienteSetsLabel = fila
                    ? formatearCocienteSets(fila.setsFavor, fila.setsContra, fila.cocienteSets)
                    : "—";

                  return (
                    <div
                      key={teamId}
                      className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col gap-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm text-[#1A2A44]">
                            {nombreEquipo.get(teamId)}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {fila?.pj ?? 0} PJ · {fila?.pg ?? 0}G / {fila?.pp ?? 0}P
                          </p>
                        </div>
                        <span className="text-[11px] font-black text-[#F97316] bg-orange-50 border border-orange-200 px-2.5 py-0.5 rounded-full">
                          {posicion > 0 ? `${posicion}° puesto` : "—"}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                        {[
                          { label: "Sets a Favor", valor: fila?.setsFavor ?? 0, destacado: false },
                          { label: "Sets en Contra", valor: fila?.setsContra ?? 0, destacado: false },
                          { label: "Cociente", valor: cocienteSetsLabel, destacado: false },
                          { label: "PTS", valor: fila?.puntos ?? 0, destacado: true },
                        ].map((m) => (
                          <div
                            key={m.label}
                            className={`rounded-xl py-2 px-1.5 ${
                              m.destacado
                                ? "bg-[#1A2A44] text-white"
                                : "bg-slate-50 text-[#1A2A44]"
                            }`}
                          >
                            <p
                              className={`text-lg font-mono font-black ${
                                m.destacado ? "text-[#F97316]" : "text-[#1A2A44]"
                              }`}
                            >
                              {m.valor}
                            </p>
                            <p
                              className={`text-[9px] font-bold uppercase tracking-wider ${
                                m.destacado ? "text-white/80" : "text-slate-400"
                              }`}
                            >
                              {m.label}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Próximos partidos */}
              <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                <p className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-xs text-[#1A2A44] uppercase tracking-wider">
                  Próximos partidos
                </p>
                {proximos.length === 0 && (
                  <p className="text-xs text-slate-400 px-4 py-4">No hay partidos programados.</p>
                )}
                <ul className="divide-y divide-slate-100">
                  {proximos.map((p) => {
                    const miTeamId = misEquiposTorneo.includes(p.home_team_id)
                      ? p.home_team_id
                      : p.away_team_id;
                    const rivalId = miTeamId === p.home_team_id ? p.away_team_id : p.home_team_id;
                    return (
                      <li key={p.id} className="px-4 py-3 flex flex-col gap-1.5">
                        <p className="text-sm font-bold text-[#1A2A44]">
                          {nombreEquipo.get(p.home_team_id)} vs {nombreEquipo.get(p.away_team_id)}
                          {p.matchday !== null && (
                            <span className="text-[10px] font-bold text-slate-400">
                              {" "}
                              · Fecha {p.matchday}
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 flex flex-wrap gap-x-3">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" /> {fechaLinda(p.scheduled_at)}
                          </span>
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3" />{" "}
                            {p.venue_id ? (nombreCancha.get(p.venue_id) ?? "A definir") : "A definir"}
                          </span>
                        </p>
                        <div>
                          <GestionPlantelClub
                            matchId={p.id}
                            teamId={miTeamId}
                            equipoNombre={nombreEquipo.get(miTeamId) ?? "Mi equipo"}
                            rivalNombre={nombreEquipo.get(rivalId) ?? "Rival"}
                            estado={estadosPlanilla[p.id]}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Resultados recientes */}
              {jugadosMios.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                  <p className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-xs text-[#1A2A44] uppercase tracking-wider">
                    Resultados (Sets)
                  </p>
                  <ul className="divide-y divide-slate-100">
                    {jugadosMios.map((p) => (
                      <li
                        key={p.id}
                        className="px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2 text-sm"
                      >
                        <span className="flex-1 text-right font-bold text-[#1A2A44] truncate">
                          {nombreEquipo.get(p.home_team_id)}
                        </span>
                        <span className="shrink-0 font-mono font-black bg-slate-100 rounded-lg px-2.5 py-0.5 text-[#1A2A44]">
                          {p.home_score} - {p.away_score}
                        </span>
                        <span className="flex-1 font-bold text-[#1A2A44] truncate">
                          {nombreEquipo.get(p.away_team_id)}
                        </span>
                        {!p.result_confirmed && (
                          <span className="text-[9px] font-bold text-orange-600 flex items-center gap-0.5 shrink-0">
                            <AlertCircle className="w-3 h-3" /> A confirmar
                          </span>
                        )}
                        {estadosPlanilla[p.id]?.status === "aprobada" && (
                          <Link
                            href={`/club/partidos/${p.id}`}
                            title="Abrir y descargar la Planilla Oficial del partido"
                            className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold text-green-700 bg-green-50 hover:bg-green-100 border border-green-200 rounded-lg px-2 py-1 transition-colors"
                          >
                            <FileDown className="w-3 h-3" /> Planilla
                          </Link>
                        )}
                        <BotonResultadoCompartibleClub matchId={p.id} />
                        <Link
                          href={`/club/partidos/${p.id}?tab=estadisticas`}
                          title="Ver estadísticas individuales con fotos del partido, de mi equipo y del rival"
                          className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold text-[#F97316] bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-lg px-2 py-1 transition-colors"
                        >
                          <BarChart3 className="w-3 h-3" /> Estadísticas
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Tabla de posiciones federativa FVF */}
              <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-4">
                <p className="font-bold text-xs text-[#1A2A44] uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#F97316]" /> Tabla de posiciones oficial
                  FVF
                </p>
                <TablaPosiciones filasFederativas={tabla} formatoSets={formatoTorneo} />
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
