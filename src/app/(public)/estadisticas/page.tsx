import Link from "next/link";
import { BarChart3, Trophy, Medal, ShieldAlert, Ban, Flame, Target, Zap } from "lucide-react";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { createLfsAdminClient } from "@/lib/infrastructure/supabase/admin";
import { BADGE_RAMA_CLASE, ETIQUETA_RAMA, type RamaCompetencia } from "@/lib/config/brand";

/**
 * ESTADÍSTICAS PÚBLICAS — Voleibol FVF
 * Abierto a todo el mundo (sin login). Máximos anotadores (con desglose de
 * remates, bloqueos y saques ace), sanciones FIVB y suspensiones activas por torneo.
 *
 * PRIVACIDAD ESTRICTA:
 * - Jamás se expone DNI ni datos personales sensibles de jugadores (solo nombre y equipo).
 * - Jamás se consultan ni publican errores individuales (`error_player_id` / `error_team_id`).
 */

interface FilaAnotador {
  player_id: string;
  jugador: string;
  equipo: string;
  puntos: number;
  remates: number;
  bloqueos: number;
  aces: number;
  deJuego: number;
}

interface FilaSancionFivb {
  player_id: string;
  jugador: string;
  equipo: string;
  advertencias: number;
  castigos: number;
  expulsionesSet: number;
  descalificaciones: number;
}

interface FilaSuspension {
  player_id: string;
  jugador: string;
  equipo: string;
  motivo: string;
  partidos_pendientes: number;
}

interface TorneoPublico {
  id: string;
  name: string;
  season: string;
  status: string;
  rama?: string | null;
  formato_sets?: number | null;
  categories: unknown;
}

function clasificarOrigenPublico(tipo: string, origenPunto?: string | null) {
  if (
    origenPunto === "saque_ace" ||
    origenPunto === "bloqueo" ||
    origenPunto === "remate" ||
    origenPunto === "de_juego"
  ) {
    return origenPunto;
  }
  switch (tipo) {
    case "punto_saque":
      return "saque_ace" as const;
    case "punto_bloqueo":
      return "bloqueo" as const;
    case "punto_remate":
      return "remate" as const;
    case "punto_juego":
      return "de_juego" as const;
    case "gol":
      return "legacy" as const;
    default:
      return null;
  }
}

function etiquetaMotivoSuspension(motivo: string): string {
  switch (motivo) {
    case "descalificacion":
      return "Descalificación FIVB";
    case "expulsion_set":
      return "Expulsión de set";
    case "roja":
    case "tarjeta_roja":
      return "Castigo / Descalificación FIVB";
    case "acumulacion_amarillas":
      return "Resolución disciplinaria / Acumulación";
    default:
      return motivo;
  }
}

export default async function EstadisticasPublico({
  searchParams,
}: {
  searchParams: Promise<{ torneo?: string }>;
}) {
  const { torneo: torneoParam } = await searchParams;
  const supabase = await createLfsServerClient();

  let torneos: TorneoPublico[] = [];
  const resTorneos = await supabase
    .from("competitions")
    .select("id, name, season, status, rama, formato_sets, categories(name)")
    .order("created_at", { ascending: false });

  if (resTorneos.error) {
    const fallbackTorneos = await supabase
      .from("competitions")
      .select("id, name, season, status, categories(name)")
      .order("created_at", { ascending: false });
    torneos = (fallbackTorneos.data ?? []) as TorneoPublico[];
  } else {
    torneos = (resTorneos.data ?? []) as TorneoPublico[];
  }

  const seleccionado =
    torneos.find((t) => t.id === torneoParam) ??
    torneos.find((t) => t.status === "en_curso") ??
    torneos[0];

  let anotadores: FilaAnotador[] = [];
  let sanciones: FilaSancionFivb[] = [];
  let suspensiones: FilaSuspension[] = [];

  if (seleccionado) {
    // Suspensiones activas (RPC pública)
    const resSus = await supabase.rpc("suspensiones_publicas", {
      p_competition: seleccionado.id,
    });
    suspensiones = (resSus.data ?? []) as FilaSuspension[];

    // Lectura segura de eventos de voleibol (puntos + sanciones FIVB) sin exponer PII ni errores individuales
    let cargoEventosVoley = false;
    try {
      const admin = createLfsAdminClient();
      const { data: compMatches } = await admin
        .from("matches")
        .select("id")
        .eq("competition_id", seleccionado.id)
        .limit(2000);
      const matchIds = (compMatches ?? []).map((m) => m.id as string);

      if (matchIds.length > 0) {
        let rawEv: Array<{
          tipo: string;
          origen_punto?: string | null;
          player_id: string | null;
          team_id: string;
        }> = [];

        const evRes = await admin
          .from("match_events")
          .select("tipo, origen_punto, player_id, team_id")
          .in("match_id", matchIds)
          .limit(20000);

        if (evRes.error) {
          const evFallback = await admin
            .from("match_events")
            .select("tipo, player_id, team_id")
            .in("match_id", matchIds)
            .limit(20000);
          rawEv = (evFallback.data ?? []) as typeof rawEv;
        } else {
          rawEv = (evRes.data ?? []) as typeof rawEv;
        }

        const pIds = Array.from(
          new Set(rawEv.map((e) => e.player_id).filter((id): id is string => Boolean(id)))
        );
        const tIds = Array.from(new Set(rawEv.map((e) => e.team_id).filter(Boolean)));

        const [{ data: pRows }, { data: tRows }] = await Promise.all([
          pIds.length > 0
            ? admin.from("players").select("id, first_name, last_name").in("id", pIds)
            : Promise.resolve({ data: [] }),
          tIds.length > 0
            ? admin.from("teams").select("id, name").in("id", tIds)
            : Promise.resolve({ data: [] }),
        ]);

        const nombreJug = new Map(
          ((pRows ?? []) as Array<{ id: string; first_name: string; last_name: string }>).map(
            (p) => [p.id, `${p.last_name}, ${p.first_name}`.trim()]
          )
        );
        const nombreEq = new Map(
          ((tRows ?? []) as Array<{ id: string; name: string }>).map((t) => [t.id, t.name])
        );

        const mapaPuntos = new Map<string, FilaAnotador>();
        const mapaSanciones = new Map<string, FilaSancionFivb>();

        for (const e of rawEv) {
          if (!e.player_id) continue;
          const key = `${e.player_id}-${e.team_id}`;

          // Puntos propios del jugador (nunca error_rival)
          const origen = clasificarOrigenPublico(e.tipo, e.origen_punto);
          if (origen) {
            const prev = mapaPuntos.get(key) ?? {
              player_id: e.player_id,
              jugador: nombreJug.get(e.player_id) ?? "Jugador",
              equipo: nombreEq.get(e.team_id) ?? "—",
              puntos: 0,
              remates: 0,
              bloqueos: 0,
              aces: 0,
              deJuego: 0,
            };
            prev.puntos += 1;
            if (origen === "remate") prev.remates += 1;
            else if (origen === "bloqueo") prev.bloqueos += 1;
            else if (origen === "saque_ace") prev.aces += 1;
            else if (origen === "de_juego") prev.deJuego += 1;
            mapaPuntos.set(key, prev);
            continue;
          }

          // Sanciones FIVB
          if (
            e.tipo === "tarjeta_amarilla" ||
            e.tipo === "amarilla" ||
            e.tipo === "tarjeta_roja" ||
            e.tipo === "roja" ||
            e.tipo === "expulsion_set" ||
            e.tipo === "descalificacion"
          ) {
            const prev = mapaSanciones.get(key) ?? {
              player_id: e.player_id,
              jugador: nombreJug.get(e.player_id) ?? "Jugador",
              equipo: nombreEq.get(e.team_id) ?? "—",
              advertencias: 0,
              castigos: 0,
              expulsionesSet: 0,
              descalificaciones: 0,
            };
            if (e.tipo === "tarjeta_amarilla" || e.tipo === "amarilla") prev.advertencias += 1;
            else if (e.tipo === "tarjeta_roja" || e.tipo === "roja") prev.castigos += 1;
            else if (e.tipo === "expulsion_set") prev.expulsionesSet += 1;
            else if (e.tipo === "descalificacion") prev.descalificaciones += 1;
            mapaSanciones.set(key, prev);
          }
        }

        anotadores = Array.from(mapaPuntos.values())
          .sort((a, b) => b.puntos - a.puntos || a.jugador.localeCompare(b.jugador, "es"))
          .slice(0, 50);

        sanciones = Array.from(mapaSanciones.values())
          .sort(
            (a, b) =>
              b.descalificaciones * 4 +
              b.expulsionesSet * 3 +
              b.castigos * 2 +
              b.advertencias -
              (a.descalificaciones * 4 +
                a.expulsionesSet * 3 +
                a.castigos * 2 +
                a.advertencias) || a.jugador.localeCompare(b.jugador, "es")
          )
          .slice(0, 50);

        cargoEventosVoley = true;
      }
    } catch {
      // Fallback a RPCs públicas si el cliente admin no está configurado
    }

    if (!cargoEventosVoley) {
      const [resPuntos, resSan] = await Promise.all([
        supabase.rpc("goleadores_publicos", { p_competition: seleccionado.id }),
        supabase.rpc("disciplina_publica", { p_competition: seleccionado.id }),
      ]);
      anotadores = (
        (resPuntos.data ?? []) as Array<{
          player_id: string;
          jugador: string;
          equipo: string;
          goles: number;
        }>
      ).map((r) => ({
        player_id: r.player_id,
        jugador: r.jugador,
        equipo: r.equipo,
        puntos: Number(r.goles ?? 0),
        remates: 0,
        bloqueos: 0,
        aces: 0,
        deJuego: 0,
      }));
      sanciones = (
        (resSan.data ?? []) as Array<{
          player_id: string;
          jugador: string;
          equipo: string;
          amarillas: number;
          rojas: number;
        }>
      ).map((d) => ({
        player_id: d.player_id,
        jugador: d.jugador,
        equipo: d.equipo,
        advertencias: Number(d.amarillas ?? 0),
        castigos: Number(d.rojas ?? 0),
        expulsionesSet: 0,
        descalificaciones: 0,
      }));
    }
  }

  const tieneDesglose = anotadores.some(
    (a) => a.remates > 0 || a.bloqueos > 0 || a.aces > 0 || a.deJuego > 0
  );

  const liderPor = (selector: (a: FilaAnotador) => number): FilaAnotador | null => {
    let mejor: FilaAnotador | null = null;
    for (const a of anotadores) {
      const val = selector(a);
      if (val <= 0) continue;
      if (
        !mejor ||
        val > selector(mejor) ||
        (val === selector(mejor) && a.puntos > mejor.puntos)
      ) {
        mejor = a;
      }
    }
    return mejor;
  };

  const mejorRematador = tieneDesglose ? liderPor((a) => a.remates) : null;
  const mejorBloqueador = tieneDesglose ? liderPor((a) => a.bloqueos) : null;
  const mejorSacador = tieneDesglose ? liderPor((a) => a.aces) : null;

  const medalla = (rank: number) =>
    rank === 1
      ? "text-yellow-500"
      : rank === 2
        ? "text-slate-400"
        : rank === 3
          ? "text-amber-700"
          : "text-slate-300";

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 flex flex-col gap-6">
      <div className="text-center flex flex-col gap-1">
        <h1 className="font-serif text-3xl font-black text-[#1A2A44] flex items-center justify-center gap-2">
          <BarChart3 className="w-7 h-7 text-[#F97316]" />
          Estadísticas
        </h1>
        <p className="text-slate-500 text-sm">
          Máximos anotadores, fundamentos y sanciones FIVB en tiempo real — Federación de Voleibol
          Fueguina
        </p>
      </div>

      {/* Selector de torneo */}
      <div className="flex flex-wrap justify-center gap-2">
        {torneos.map((t) => {
          const activo = seleccionado?.id === t.id;
          const catRaw = t.categories as { name: string } | { name: string }[] | null;
          const categoria = Array.isArray(catRaw) ? catRaw[0]?.name : catRaw?.name;
          const ramaKey = (t.rama ?? "") as RamaCompetencia;
          const etiquetaRama = ETIQUETA_RAMA[ramaKey];
          const badgeRama = BADGE_RAMA_CLASE[ramaKey];

          return (
            <Link
              key={t.id}
              href={`/estadisticas?torneo=${t.id}`}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition border flex items-center gap-2 ${
                activo
                  ? "bg-[#1A2A44] text-white border-[#1A2A44]"
                  : "bg-white text-[#1A2A44] border-slate-300 hover:border-[#F97316]"
              }`}
            >
              <span>
                {t.name} {categoria ? `· ${categoria}` : ""}
              </span>
              {etiquetaRama && (
                <span
                  className={`text-[10px] font-black px-1.5 py-0.5 rounded-md border ${
                    activo ? "bg-white/15 text-white border-white/25" : badgeRama
                  }`}
                >
                  {etiquetaRama}
                </span>
              )}
              {t.formato_sets && (
                <span
                  className={`text-[10px] font-black ${
                    activo ? "text-orange-300" : "text-slate-400"
                  }`}
                >
                  Bo{t.formato_sets}
                </span>
              )}
            </Link>
          );
        })}
      </div>

      {torneos.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center shadow-sm">
          <Trophy className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="font-serif text-lg font-bold text-[#1A2A44]">
            La temporada todavía no comenzó
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Cuando la federación publique el primer torneo, las estadísticas aparecen acá.
          </p>
        </div>
      )}

      {seleccionado && (
        <>
          {/* Líderes por fundamento (cuando existen eventos tipados de voleibol) */}
          {(mejorRematador || mejorBloqueador || mejorSacador) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {mejorRematador && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <Flame className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 block">
                      Mejor Rematador
                    </span>
                    <p className="text-sm font-black text-[#1A2A44] truncate">
                      {mejorRematador.jugador}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {mejorRematador.equipo} ·{" "}
                      <strong className="text-emerald-700">{mejorRematador.remates} remates</strong>
                    </p>
                  </div>
                </div>
              )}
              {mejorBloqueador && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Target className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 block">
                      Mejor Bloqueador
                    </span>
                    <p className="text-sm font-black text-[#1A2A44] truncate">
                      {mejorBloqueador.jugador}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {mejorBloqueador.equipo} ·{" "}
                      <strong className="text-blue-700">{mejorBloqueador.bloqueos} bloqueos</strong>
                    </p>
                  </div>
                </div>
              )}
              {mejorSacador && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
                    <Zap className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 block">
                      Mejor Sacador (Ace)
                    </span>
                    <p className="text-sm font-black text-[#1A2A44] truncate">
                      {mejorSacador.jugador}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {mejorSacador.equipo} ·{" "}
                      <strong className="text-[#F97316]">{mejorSacador.aces} aces</strong>
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Máximos Anotadores */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col gap-3">
            <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
              <Medal className="w-4 h-4 text-[#F97316]" />
              Tabla de Máximos Anotadores
            </h2>

            {anotadores.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">
                Todavía no se registraron puntos individuales en este torneo. Aparecen
                automáticamente cuando el cuerpo arbitral los carga en la planilla digital.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
                      <th className="text-left py-2 pr-2 w-8">#</th>
                      <th className="text-left py-2">Jugador</th>
                      <th className="text-left py-2">Equipo</th>
                      {tieneDesglose && (
                        <>
                          <th className="text-right py-2 px-2 hidden sm:table-cell">Rem</th>
                          <th className="text-right py-2 px-2 hidden sm:table-cell">Bloq</th>
                          <th className="text-right py-2 px-2 hidden sm:table-cell">Ace</th>
                        </>
                      )}
                      <th className="text-right py-2 pl-2">Puntos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {anotadores.map((a, i) => (
                      <tr
                        key={`${a.player_id}-${a.equipo}`}
                        className={`border-b border-slate-50 ${i < 3 ? "bg-orange-50/40" : ""}`}
                      >
                        <td className="py-2 pr-2">
                          <span className={`font-black ${medalla(i + 1)}`}>{i + 1}</span>
                        </td>
                        <td className="py-2 font-bold text-[#1A2A44]">{a.jugador}</td>
                        <td className="py-2 text-slate-500 text-xs">{a.equipo}</td>
                        {tieneDesglose && (
                          <>
                            <td className="py-2 px-2 text-right text-xs font-semibold text-slate-600 hidden sm:table-cell">
                              {a.remates > 0 ? a.remates : "—"}
                            </td>
                            <td className="py-2 px-2 text-right text-xs font-semibold text-slate-600 hidden sm:table-cell">
                              {a.bloqueos > 0 ? a.bloqueos : "—"}
                            </td>
                            <td className="py-2 px-2 text-right text-xs font-semibold text-slate-600 hidden sm:table-cell">
                              {a.aces > 0 ? a.aces : "—"}
                            </td>
                          </>
                        )}
                        <td className="py-2 pl-2 text-right">
                          <span className="inline-block min-w-7 text-center font-black text-[#F97316] bg-orange-50 rounded-lg px-2 py-0.5">
                            {a.puntos}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid md:grid-cols-2 gap-6">
            {/* Sanciones FIVB */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col gap-3">
              <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#F97316]" />
                Sanciones FIVB
              </h2>
              <p className="text-[10px] text-slate-400 -mt-2">
                Escala FIVB: Advertencia (Amarilla), Castigo (Roja · punto y saque rival),
                Expulsión de set y Descalificación.
              </p>

              {sanciones.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center">
                  Sin sanciones FIVB registradas en este torneo.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
                        <th className="text-left py-2">Jugador</th>
                        <th className="text-center py-2 w-10" title="Advertencia (Amarilla)">
                          <span className="inline-block w-3 h-4 bg-yellow-400 rounded-[2px] align-middle" />
                        </th>
                        <th className="text-center py-2 w-10" title="Castigo (Roja)">
                          <span className="inline-block w-3 h-4 bg-red-600 rounded-[2px] align-middle" />
                        </th>
                        <th className="text-center py-2 w-10" title="Expulsión de set">
                          Exp
                        </th>
                        <th className="text-center py-2 w-10" title="Descalificación">
                          Desc
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sanciones.map((d) => (
                        <tr key={`${d.player_id}-${d.equipo}`} className="border-b border-slate-50">
                          <td className="py-2">
                            <p className="font-bold text-[#1A2A44] leading-tight">{d.jugador}</p>
                            <p className="text-[10px] text-slate-400">{d.equipo}</p>
                          </td>
                          <td className="py-2 text-center font-black text-yellow-600">
                            {d.advertencias > 0 ? d.advertencias : "—"}
                          </td>
                          <td className="py-2 text-center font-black text-red-700">
                            {d.castigos > 0 ? d.castigos : "—"}
                          </td>
                          <td className="py-2 text-center font-black text-orange-700">
                            {d.expulsionesSet > 0 ? d.expulsionesSet : "—"}
                          </td>
                          <td className="py-2 text-center font-black text-rose-900">
                            {d.descalificaciones > 0 ? d.descalificaciones : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Suspensiones activas */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col gap-3">
              <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
                <Ban className="w-4 h-4 text-red-600" />
                Suspensiones activas
              </h2>
              <p className="text-[10px] text-slate-400 -mt-2">
                No pueden ser convocados hasta cumplir las fechas dispuestas.
              </p>

              {suspensiones.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center">
                  No hay jugadores suspendidos en este torneo.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {suspensiones.map((s, i) => (
                    <li
                      key={`${s.player_id}-${i}`}
                      className="border border-red-100 bg-red-50/50 rounded-xl px-3 py-2 flex items-center gap-3"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-[#1A2A44] text-sm truncate">{s.jugador}</p>
                        <p className="text-[10px] text-slate-500">
                          {s.equipo} · {etiquetaMotivoSuspension(s.motivo)}
                        </p>
                      </div>
                      <span className="shrink-0 text-[10px] font-black text-red-700 bg-red-100 rounded-full px-2.5 py-1">
                        {s.partidos_pendientes} fecha{s.partidos_pendientes > 1 ? "s" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <p className="text-[10px] text-slate-400 text-center">
            Se actualiza automáticamente con cada evento que el cuerpo arbitral registra en la
            planilla digital FVF. Por privacidad, los errores individuales no son públicos.
          </p>
        </>
      )}
    </div>
  );
}
