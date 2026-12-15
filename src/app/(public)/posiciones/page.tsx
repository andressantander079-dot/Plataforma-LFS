import Link from "next/link";
import { ListOrdered, Trophy } from "lucide-react";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import {
  calculateStandings,
  type FilaTablaVoley,
  type PartidoVoleyParaTabla,
} from "@/lib/core/competencias/tabla";
import {
  BADGE_RAMA_CLASE,
  BRAND_FVF,
  ETIQUETA_RAMA,
  type RamaCompetencia,
} from "@/lib/config/brand";
import { TablaPosiciones } from "@/components/competencias/TablaPosiciones";

/**
 * POSICIONES PÚBLICAS — FEDERACIÓN DE VOLEIBOL FUEGUINA (FVF)
 * Abierto a todo el mundo (sin login). Tabla federativa 3-2-1-0 por torneo,
 * calculada con sets y tantos oficiales de resultados confirmados.
 */

function normalizarRama(rama: unknown): RamaCompetencia {
  if (rama === "femenino" || rama === "masculino" || rama === "mixto") return rama;
  return "mixto";
}

function normalizarFormatoSets(val: unknown): 3 | 5 {
  return val === 3 ? 3 : 5;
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

export default async function PosicionesPublico({
  searchParams,
}: {
  searchParams: Promise<{ torneo?: string }>;
}) {
  const { torneo: torneoParam } = await searchParams;
  const supabase = await createLfsServerClient();

  const { data: torneos } = await supabase
    .from("competitions")
    .select("id, name, season, status, format, rama, formato_sets, formato_sets_playoff, categories(name)")
    .order("created_at", { ascending: false });

  const seleccionado =
    (torneos ?? []).find((t) => t.id === torneoParam) ??
    (torneos ?? []).find((t) => t.status === "en_curso") ??
    (torneos ?? [])[0];

  const ramaSeleccionada: RamaCompetencia = seleccionado
    ? normalizarRama(seleccionado.rama)
    : "mixto";
  const formatoSeleccionado: 3 | 5 = seleccionado
    ? normalizarFormatoSets(seleccionado.formato_sets)
    : 5;

  let secciones: { titulo: string | null; filas: FilaTablaVoley[] }[] = [];
  let campeon: string | null = null;

  if (seleccionado) {
    const [{ data: insc }, { data: confirmados }] = await Promise.all([
      supabase
        .from("competition_teams")
        .select("team_id, teams(name)")
        .eq("competition_id", seleccionado.id),
      // La tabla se alimenta SOLO de la fase regular (los playoffs no suman puntos)
      supabase
        .from("matches")
        .select(
          "id, home_team_id, away_team_id, home_score, away_score, stage, group_name, status, formato_sets, sheet_data"
        )
        .eq("competition_id", seleccionado.id)
        .eq("result_confirmed", true),
    ]);

    const nombreEquipo = new Map(
      (insc ?? []).map((i) => [
        i.team_id,
        (i.teams as unknown as { name: string } | null)?.name ?? "—",
      ])
    );

    const regulares = (confirmados ?? []).filter(
      (p) =>
        (p.stage ?? "fase_regular") === "fase_regular" &&
        p.home_score !== null &&
        p.away_score !== null
    );

    const setsPorPartido = new Map<string, Array<{ home_points: number; away_points: number }>>();
    const regularIds = regulares.map((p) => p.id);
    if (regularIds.length > 0) {
      const { data: matchSets } = await supabase
        .from("match_sets")
        .select("match_id, home_points, away_points")
        .in("match_id", regularIds);
      for (const s of matchSets ?? []) {
        const lista = setsPorPartido.get(s.match_id) ?? [];
        lista.push({
          home_points: s.home_points ?? 0,
          away_points: s.away_points ?? 0,
        });
        setsPorPartido.set(s.match_id, lista);
      }
    }

    const armarSeccion = (
      titulo: string | null,
      teamIds: string[],
      partidos: typeof regulares
    ) => {
      const equipos = teamIds.map((teamId) => ({
        teamId,
        nombre: nombreEquipo.get(teamId) ?? "—",
      }));
      const partidosVoley: PartidoVoleyParaTabla[] = partidos.map((p) => {
        const { homePoints, awayPoints } = extraerTantosPartido(p, setsPorPartido);
        const formatoPartido: 3 | 5 =
          p.formato_sets === 3 || p.formato_sets === 5 ? p.formato_sets : formatoSeleccionado;
        return {
          homeTeamId: p.home_team_id,
          awayTeamId: p.away_team_id,
          homeSets: p.home_score!,
          awaySets: p.away_score!,
          homePoints,
          awayPoints,
          formatoSets: formatoPartido,
        };
      });

      return {
        titulo,
        filas: calculateStandings(equipos, partidosVoley),
      };
    };

    if (seleccionado.format === "grupos_playoffs") {
      const grupos = [
        ...new Set(regulares.map((p) => p.group_name).filter(Boolean)),
      ].sort() as string[];
      secciones = grupos.map((g) => {
        const delGrupo = regulares.filter((p) => p.group_name === g);
        const equipos = [...new Set(delGrupo.flatMap((p) => [p.home_team_id, p.away_team_id]))];
        return armarSeccion(`Grupo ${g}`, equipos, delGrupo);
      });
      if (secciones.length === 0) {
        secciones = [armarSeccion(null, (insc ?? []).map((i) => i.team_id), [])];
      }
    } else {
      secciones = [armarSeccion(null, (insc ?? []).map((i) => i.team_id), regulares)];
    }

    // Campeón: ganador de la final confirmada
    const final = (confirmados ?? []).find(
      (p) => p.stage === "final" && p.home_score !== null && p.away_score !== null
    );
    if (final) {
      campeon =
        nombreEquipo.get(
          final.home_score! > final.away_score! ? final.home_team_id : final.away_team_id
        ) ?? null;
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 flex flex-col gap-6">
      <div className="text-center flex flex-col gap-1">
        <h1 className="font-serif text-3xl font-black text-[#1A2A44] flex items-center justify-center gap-2">
          <ListOrdered className="w-7 h-7 text-[#F97316]" />
          Posiciones
        </h1>
        <p className="text-slate-500 text-sm">
          Tablas oficiales de Voleibol — {BRAND_FVF.nombreOficial} ({BRAND_FVF.sigla})
        </p>
      </div>

      {/* Selector de torneo con badges de Rama y Formato de sets */}
      <div className="flex flex-wrap justify-center gap-2">
        {(torneos ?? []).map((t) => {
          const activo = seleccionado?.id === t.id;
          const categoria = (t.categories as unknown as { name: string } | null)?.name;
          const rama = normalizarRama(t.rama);
          const formato = normalizarFormatoSets(t.formato_sets);

          return (
            <Link
              key={t.id}
              href={`/posiciones?torneo=${t.id}`}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition border flex flex-wrap items-center gap-1.5 ${
                activo
                  ? "bg-[#1A2A44] text-white border-[#1A2A44] shadow-sm"
                  : "bg-white text-[#1A2A44] border-slate-300 hover:border-[#F97316]"
              }`}
            >
              <span>
                {t.name}
                {categoria ? ` · ${categoria}` : ""}
              </span>
              <span
                className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md border ${
                  activo
                    ? "bg-white/15 text-white border-white/25"
                    : BADGE_RAMA_CLASE[rama]
                }`}
              >
                {ETIQUETA_RAMA[rama]}
              </span>
              <span
                title={formato === 3 ? "Al mejor de 3 sets" : "Al mejor de 5 sets"}
                className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                  activo
                    ? "bg-[#F97316] text-white"
                    : "bg-orange-50 text-[#F97316] border border-orange-200"
                }`}
              >
                Bo{formato}
              </span>
            </Link>
          );
        })}
      </div>

      {(torneos ?? []).length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center shadow-sm">
          <Trophy className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="font-serif text-lg font-bold text-[#1A2A44]">
            La temporada todavía no comenzó
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Cuando la federación publique el primer torneo, la tabla aparece acá.
          </p>
        </div>
      )}

      {/* Campeón */}
      {campeon && (
        <div className="bg-gradient-to-r from-[#1A2A44] to-[#2A3A5C] rounded-2xl p-6 shadow-md text-center flex flex-col items-center gap-1">
          <Trophy className="w-8 h-8 text-[#F97316]" />
          <p className="text-[10px] font-bold uppercase tracking-widest text-white/60">
            Campeón del torneo
          </p>
          <p className="font-serif text-2xl font-black text-white">{campeon}</p>
        </div>
      )}

      {seleccionado &&
        secciones.map((seccion, idx) => (
          <div
            key={seccion.titulo ?? "tabla"}
            className="bg-white border border-slate-200 rounded-2xl shadow-sm p-4 sm:p-6 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-lg font-black text-[#1A2A44]">
                  {seccion.titulo ? `${seleccionado.name} · ${seccion.titulo}` : seleccionado.name}
                </h2>
                <span
                  className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border ${BADGE_RAMA_CLASE[ramaSeleccionada]}`}
                >
                  {ETIQUETA_RAMA[ramaSeleccionada]}
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-orange-50 text-[#F97316] border border-orange-200">
                  Bo{formatoSeleccionado} · Al mejor de {formatoSeleccionado} sets
                </span>
              </div>
              {seleccionado.season && (
                <span className="text-[11px] font-bold text-slate-400">
                  Temporada {seleccionado.season}
                </span>
              )}
            </div>

            <TablaPosiciones
              filasFederativas={seccion.filas}
              formatoSets={formatoSeleccionado}
              mostrarLeyenda={idx === secciones.length - 1}
            />

            {idx === secciones.length - 1 && (
              <p className="text-[10px] text-slate-400">
                Se actualiza automáticamente con los resultados confirmados por la {BRAND_FVF.sigla}.
                Los partidos de Play-Offs no suman puntos en la tabla general.
              </p>
            )}
          </div>
        ))}
    </div>
  );
}
