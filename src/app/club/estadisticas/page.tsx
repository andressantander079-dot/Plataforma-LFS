import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowRightLeft,
  Award,
  Banknote,
  BarChart3,
  BellRing,
  Calendar,
  CircleCheck,
  FileWarning,
  Medal,
  ShieldAlert,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import {
  contarDocumentosRequeridos,
  DOCUMENTOS_INSCRIPCION,
} from "@/lib/core/rules/jugadoresRules";
import {
  calcularCocienteFederativo,
  puntosFederativosPartido,
} from "@/lib/core/competencias/tabla";

interface MatchRow {
  id: string;
  home_team_id: string;
  away_team_id: string;
  home_score: number | null;
  away_score: number | null;
  formato_sets?: number | null;
  sheet_data?: Record<string, unknown> | null;
  status: string;
  result_confirmed: boolean;
}

interface SetRow {
  match_id: string;
  home_points: number;
  away_points: number;
  finalizado: boolean;
}

interface PlayerRow {
  player_id: string;
  players: {
    first_name: string;
    last_name: string;
    documents: Record<string, string> | null;
  } | null;
}

interface EventoClub {
  tipo: string;
  origen_punto?: string | null;
  player_id: string | null;
}

const dinero = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

function clasificarOrigenClub(ev: EventoClub) {
  if (
    ev.origen_punto === "saque_ace" ||
    ev.origen_punto === "bloqueo" ||
    ev.origen_punto === "remate" ||
    ev.origen_punto === "de_juego"
  ) {
    return ev.origen_punto;
  }
  switch (ev.tipo) {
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

function extraerSetsSheet(
  sheetData: Record<string, unknown> | null | undefined
): Array<{ home: number; away: number }> {
  if (!sheetData || !Array.isArray(sheetData.sets)) return [];
  const res: Array<{ home: number; away: number }> = [];
  for (const s of sheetData.sets) {
    if (!s || typeof s !== "object") continue;
    const obj = s as Record<string, unknown>;
    const home = Number(obj.home ?? obj.home_points ?? 0);
    const away = Number(obj.away ?? obj.away_points ?? 0);
    if (home > 0 || away > 0) res.push({ home, away });
  }
  return res;
}

/**
 * ESTADÍSTICAS DEL CLUB — Voleibol FVF:
 *  · Deportivo: PJ / PG / PP (sin empates), Sets a Favor/Contra, Cociente de Sets,
 *    Tantos a Favor/Contra y Efectividad Federativa (sistema 3-2-1-0).
 *  · Anotadores propios: puntos y desglose de fundamentos (Remates, Bloqueos, Aces).
 *  · Sanciones FIVB: Advertencias, Castigos, Expulsiones de set y Descalificaciones.
 *  · Finanzas: estado de cuenta resumido desde treasury_charges.
 *  · Panel de alertas: documentación incompleta y deuda vencida.
 * Solo datos PROPIOS del club (jamás expone errores de clubes rivales).
 */
export default async function ClubEstadisticasPage() {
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

  const clubId = profile?.club_id;
  if (!clubId) redirect("/club/dashboard");

  const { data: club } = await supabase
    .from("clubs")
    .select("id, name")
    .eq("id", clubId)
    .single();

  if (!club) redirect("/club/dashboard");

  const hoy = new Date().toISOString().slice(0, 10);

  // 1. Equipos del club
  const { data: teams } = await supabase.from("teams").select("id, name").eq("club_id", clubId);
  const teamIds = (teams ?? []).map((t) => t.id);

  // 2. Jugadores y documentación
  const { data: playerRows } = await supabase
    .from("player_categories")
    .select("player_id, players ( first_name, last_name, documents )")
    .eq("club_id", clubId);

  const jugadores = (playerRows ?? []) as unknown as PlayerRow[];
  const totalJugadores = jugadores.length;
  const DOCS_REQUERIDOS = DOCUMENTOS_INSCRIPCION.length;
  const listos = jugadores.filter(
    (r) => contarDocumentosRequeridos(r.players?.documents) >= DOCS_REQUERIDOS
  ).length;
  const docsIncompletos = totalJugadores - listos;

  // 3. Pases completados
  const [{ count: pasesRecibidos }, { count: pasesCedidos }] = await Promise.all([
    supabase
      .from("transfers")
      .select("id", { count: "exact", head: true })
      .eq("to_club_id", clubId)
      .eq("status", "7_COMPLETED"),
    supabase
      .from("transfers")
      .select("id", { count: "exact", head: true })
      .eq("from_club_id", clubId)
      .eq("status", "7_COMPLETED"),
  ]);

  // 4. Partidos (rendimiento deportivo Voleibol FVF — 3-2-1-0, sets y tantos)
  let pj = 0;
  let pg = 0;
  let pp = 0;
  let sf = 0;
  let sc = 0;
  let pf = 0;
  let pc = 0;
  let puntosFederativos = 0;

  if (teamIds.length > 0) {
    let filas: MatchRow[] = [];
    const resMatches = await supabase
      .from("matches")
      .select(
        "id, home_team_id, away_team_id, home_score, away_score, formato_sets, sheet_data, status, result_confirmed"
      )
      .or(`home_team_id.in.(${teamIds.join(",")}),away_team_id.in.(${teamIds.join(",")})`);

    if (resMatches.error) {
      const fbMatches = await supabase
        .from("matches")
        .select("id, home_team_id, away_team_id, home_score, away_score, status, result_confirmed")
        .or(`home_team_id.in.(${teamIds.join(",")}),away_team_id.in.(${teamIds.join(",")})`);
      filas = (fbMatches.data ?? []) as MatchRow[];
    } else {
      filas = (resMatches.data ?? []) as MatchRow[];
    }

    const jugadosClub = filas.filter(
      (m) =>
        m.result_confirmed &&
        m.home_score !== null &&
        m.away_score !== null &&
        (m.status === "jugado" || m.status === "wo" || m.status === "finalizado")
    );

    const setsPorMatch = new Map<string, SetRow[]>();
    if (jugadosClub.length > 0) {
      try {
        const { data: setRows } = await supabase
          .from("match_sets")
          .select("match_id, home_points, away_points, finalizado")
          .in(
            "match_id",
            jugadosClub.map((m) => m.id)
          );
        for (const s of (setRows ?? []) as SetRow[]) {
          const arr = setsPorMatch.get(s.match_id) ?? [];
          arr.push(s);
          setsPorMatch.set(s.match_id, arr);
        }
      } catch {
        // Fallback a sheet_data
      }
    }

    for (const m of jugadosClub) {
      pj++;
      const soyHome = teamIds.includes(m.home_team_id);
      const setsFavor = soyHome ? m.home_score! : m.away_score!;
      const setsContra = soyHome ? m.away_score! : m.home_score!;

      sf += setsFavor;
      sc += setsContra;

      if (setsFavor > setsContra) pg++;
      else if (setsFavor < setsContra) pp++;

      const formato = m.formato_sets === 3 || m.formato_sets === 5 ? m.formato_sets : undefined;
      const ptsPartido = puntosFederativosPartido(setsFavor, setsContra, formato);
      puntosFederativos += ptsPartido.puntosFavor;

      const setsDb = setsPorMatch.get(m.id) ?? [];
      if (setsDb.length > 0) {
        for (const s of setsDb) {
          pf += soyHome ? s.home_points : s.away_points;
          pc += soyHome ? s.away_points : s.home_points;
        }
      } else {
        for (const s of extraerSetsSheet(m.sheet_data)) {
          pf += soyHome ? s.home : s.away;
          pc += soyHome ? s.away : s.home;
        }
      }
    }
  }

  const efectividad = pj > 0 ? (puntosFederativos / (pj * 3)) * 100 : 0;
  const cocienteSets = calcularCocienteFederativo(sf, sc);
  const cocienteSetsTexto =
    sc === 0 && sf > 0 ? "MAX" : cocienteSets.toFixed(2).replace(".", ",");
  const cocienteTantos = calcularCocienteFederativo(pf, pc);
  const cocienteTantosTexto =
    pc === 0 && pf > 0 ? "MAX" : cocienteTantos.toFixed(2).replace(".", ",");

  // 5. EVENTOS PROPIOS DEL CLUB: Anotadores (puntos + fundamentos) y Sanciones FIVB
  // Privacidad: solo se consultan eventos donde `team_id` pertenece a este club y nunca errores rivales.
  let advertencias = 0;
  let castigos = 0;
  let expulsionesSet = 0;
  let descalificaciones = 0;

  const sancionesPorJugador = new Map<
    string,
    { advertencias: number; castigos: number; expulsionesSet: number; descalificaciones: number }
  >();
  const puntosPorJugador = new Map<
    string,
    { total: number; remates: number; bloqueos: number; aces: number; deJuego: number }
  >();

  if (teamIds.length > 0) {
    let eventosClub: EventoClub[] = [];
    const resEv = await supabase
      .from("match_events")
      .select("tipo, origen_punto, player_id")
      .in("team_id", teamIds)
      .limit(10000);

    if (resEv.error) {
      const fbEv = await supabase
        .from("match_events")
        .select("tipo, player_id")
        .in("team_id", teamIds)
        .limit(10000);
      eventosClub = (fbEv.data ?? []) as EventoClub[];
    } else {
      eventosClub = (resEv.data ?? []) as EventoClub[];
    }

    for (const e of eventosClub) {
      if (!e.player_id) continue;

      const origen = clasificarOrigenClub(e);
      if (origen) {
        const prev = puntosPorJugador.get(e.player_id) ?? {
          total: 0,
          remates: 0,
          bloqueos: 0,
          aces: 0,
          deJuego: 0,
        };
        prev.total += 1;
        if (origen === "remate") prev.remates += 1;
        else if (origen === "bloqueo") prev.bloqueos += 1;
        else if (origen === "saque_ace") prev.aces += 1;
        else if (origen === "de_juego") prev.deJuego += 1;
        puntosPorJugador.set(e.player_id, prev);
        continue;
      }

      if (
        e.tipo === "tarjeta_amarilla" ||
        e.tipo === "amarilla" ||
        e.tipo === "tarjeta_roja" ||
        e.tipo === "roja" ||
        e.tipo === "expulsion_set" ||
        e.tipo === "descalificacion"
      ) {
        const prev = sancionesPorJugador.get(e.player_id) ?? {
          advertencias: 0,
          castigos: 0,
          expulsionesSet: 0,
          descalificaciones: 0,
        };
        if (e.tipo === "tarjeta_amarilla" || e.tipo === "amarilla") {
          advertencias++;
          prev.advertencias++;
        } else if (e.tipo === "tarjeta_roja" || e.tipo === "roja") {
          castigos++;
          prev.castigos++;
        } else if (e.tipo === "expulsion_set") {
          expulsionesSet++;
          prev.expulsionesSet++;
        } else if (e.tipo === "descalificacion") {
          descalificaciones++;
          prev.descalificaciones++;
        }
        sancionesPorJugador.set(e.player_id, prev);
      }
    }
  }

  const nombreJugador = new Map(
    jugadores.map((j) => [
      j.player_id,
      `${j.players?.first_name ?? ""} ${j.players?.last_name ?? ""}`.trim() || "Jugador",
    ])
  );

  const maximosAnotadoresClub = Array.from(puntosPorJugador.entries())
    .map(([playerId, v]) => {
      const partes: string[] = [];
      if (v.remates > 0) partes.push(`${v.remates} Rem`);
      if (v.bloqueos > 0) partes.push(`${v.bloqueos} Bloq`);
      if (v.aces > 0) partes.push(`${v.aces} Ace`);
      if (v.deJuego > 0) partes.push(`${v.deJuego} Jue`);
      return {
        playerId,
        nombre: nombreJugador.get(playerId) ?? "Jugador (ex plantel)",
        total: v.total,
        detalle: partes.length > 0 ? partes.join(" · ") : `${v.total} pts`,
      };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);

  const masSancionados = Array.from(sancionesPorJugador.entries())
    .map(([playerId, v]) => {
      const partes: string[] = [];
      if (v.advertencias > 0) partes.push(`${v.advertencias} Adv`);
      if (v.castigos > 0) partes.push(`${v.castigos} Cast`);
      if (v.expulsionesSet > 0) partes.push(`${v.expulsionesSet} Exp`);
      if (v.descalificaciones > 0) partes.push(`${v.descalificaciones} Desc`);
      return {
        playerId,
        nombre: nombreJugador.get(playerId) ?? "Jugador (ex plantel)",
        total:
          v.advertencias * 1 +
          v.castigos * 2 +
          v.expulsionesSet * 3 +
          v.descalificaciones * 4,
        detalle: partes.join(" · "),
      };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);

  const totalSanciones = advertencias + castigos + expulsionesSet + descalificaciones;

  // 6. FINANZAS: resumen de cargos del club
  const { data: cargos } = await supabase
    .from("treasury_charges")
    .select("monto, status, fecha_vencimiento")
    .eq("club_id", clubId);

  let deudaPendiente = 0;
  let deudaVencida = 0;
  let cargosPagados = 0;
  for (const c of cargos ?? []) {
    if (c.status === "pagado") {
      cargosPagados++;
      continue;
    }
    if (c.status === "anulado") continue;
    const monto = Number(c.monto ?? 0);
    deudaPendiente += monto;
    if (c.fecha_vencimiento && c.fecha_vencimiento < hoy) deudaVencida += monto;
  }

  const hayAlertas = docsIncompletos > 0 || deudaVencida > 0;

  return (
    <div className="flex flex-col gap-6 max-w-4xl mx-auto">
      {/* Encabezado */}
      <div className="border-b border-slate-200 pb-4">
        <h2 className="font-serif text-2xl font-black text-[#1A2A44] flex items-center gap-2">
          <BarChart3 className="w-7 h-7 text-[#F97316]" />
          Estadísticas de {club.name}
        </h2>
        <p className="text-slate-500 text-xs mt-0.5">
          Rendimiento por sets y puntos, anotadores, sanciones FIVB, finanzas y documentación de tu
          club.
        </p>
      </div>

      {/* PANEL DE ALERTAS */}
      {hayAlertas ? (
        <section className="bg-rose-50/60 border border-rose-200 rounded-2xl p-5 flex flex-col gap-3">
          <h3 className="font-serif text-base font-black text-rose-800 flex items-center gap-2">
            <BellRing className="w-5 h-5" /> Cosas que necesitan tu atención
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {docsIncompletos > 0 && (
              <Link
                href="/club/planteles"
                className="bg-white border border-rose-200 rounded-xl p-4 flex items-start gap-3 hover:border-rose-300 transition"
              >
                <FileWarning className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-black text-[#1A2A44]">
                    {docsIncompletos} jugador{docsIncompletos === 1 ? "" : "es"} con documentación
                    incompleta
                  </p>
                  <p className="text-[11px] text-slate-500 font-semibold">
                    Les falta alguno de los {DOCS_REQUERIDOS} documentos obligatorios para jugar.
                  </p>
                </div>
              </Link>
            )}
            {deudaVencida > 0 && (
              <Link
                href="/club/finanzas"
                className="bg-white border border-rose-200 rounded-xl p-4 flex items-start gap-3 hover:border-rose-300 transition"
              >
                <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-black text-[#1A2A44]">
                    {dinero(deudaVencida)} en cargos vencidos
                  </p>
                  <p className="text-[11px] text-slate-500 font-semibold">
                    Regularizá la deuda para evitar trabas en trámites y pases.
                  </p>
                </div>
              </Link>
            )}
          </div>
        </section>
      ) : (
        <section className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-4 flex items-center gap-3">
          <CircleCheck className="w-5 h-5 text-emerald-600 shrink-0" />
          <p className="text-xs font-bold text-emerald-800">
            Todo al día: documentación completa y sin cargos vencidos. ¡Buen trabajo!
          </p>
        </section>
      )}

      {/* Tarjetas de Métricas */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Plantel */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 bg-orange-50 text-[#F97316] rounded-xl flex items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wide block">
              Roster Completo
            </span>
            <span className="text-xl font-black text-[#1A2A44]">{totalJugadores} Jugadores</span>
            <span className="text-[10px] text-green-600 font-semibold block">
              {listos} con documentación completa
            </span>
          </div>
        </div>

        {/* Rendimiento */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wide block">
              Partidos Oficiales
            </span>
            <span className="text-xl font-black text-[#1A2A44]">{pj} Jugados</span>
            <span className="text-[10px] text-slate-500 font-semibold block">
              {pg}G · {pp}P ({puntosFederativos} pts FVF)
            </span>
          </div>
        </div>

        {/* Trámites */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 bg-purple-50 text-purple-600 rounded-xl flex items-center justify-center shrink-0">
            <ArrowRightLeft className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wide block">
              Pases Efectivizados
            </span>
            <span className="text-xl font-black text-[#1A2A44]">
              {Number(pasesRecibidos) + Number(pasesCedidos)} Pases
            </span>
            <span className="text-[10px] text-purple-600 font-semibold block">
              +{pasesRecibidos} incorporados / -{pasesCedidos} cedidos
            </span>
          </div>
        </div>
      </div>

      {/* Panel Deportivo Detallado — Voleibol FVF */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col gap-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Award className="w-5 h-5 text-[#F97316]" />
          <h3 className="font-serif text-base font-black text-[#1A2A44]">
            Rendimiento Deportivo de la Temporada (Sets y Puntos)
          </h3>
        </div>

        {pj === 0 ? (
          <div className="text-center py-8">
            <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-slate-500 text-xs font-semibold">
              Todavía no hay resultados confirmados de tus partidos este torneo.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
            {/* Sets a Favor */}
            <div className="bg-slate-50 border rounded-xl p-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase block tracking-wider">
                Sets a Favor (SF)
              </span>
              <p className="text-2xl font-black text-green-700 mt-1">{sf}</p>
              <span className="text-[9px] text-slate-500 font-medium block mt-0.5">
                {sc} en contra · dif {sf - sc >= 0 ? `+${sf - sc}` : sf - sc}
              </span>
            </div>

            {/* Cociente de Sets */}
            <div className="bg-slate-50 border rounded-xl p-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase block tracking-wider">
                Cociente de Sets
              </span>
              <p className="text-2xl font-black text-[#1A2A44] mt-1">{cocienteSetsTexto}</p>
              <span className="text-[9px] text-slate-500 font-medium block mt-0.5">
                {(sf / pj).toFixed(1)} sets ganados p/partido
              </span>
            </div>

            {/* Tantos a Favor / Contra o Sets en Contra */}
            {pf + pc > 0 ? (
              <div className="bg-slate-50 border rounded-xl p-4">
                <span className="text-[10px] font-bold text-slate-400 uppercase block tracking-wider">
                  Tantos (PF / PC)
                </span>
                <p className="text-2xl font-black text-blue-700 mt-1">
                  {pf} / {pc}
                </p>
                <span className="text-[9px] text-slate-500 font-medium block mt-0.5">
                  Cociente {cocienteTantosTexto}
                </span>
              </div>
            ) : (
              <div className="bg-slate-50 border rounded-xl p-4">
                <span className="text-[10px] font-bold text-slate-400 uppercase block tracking-wider">
                  Sets en Contra (SC)
                </span>
                <p className="text-2xl font-black text-red-700 mt-1">{sc}</p>
                <span className="text-[9px] text-slate-500 font-medium block mt-0.5">
                  {(sc / pj).toFixed(1)} sets cedidos p/partido
                </span>
              </div>
            )}

            {/* Efectividad Federativa 3-2-1-0 */}
            <div className="bg-slate-50 border rounded-xl p-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase block tracking-wider">
                Efectividad FVF
              </span>
              <p className="text-2xl font-black text-[#F97316] mt-1">{efectividad.toFixed(0)}%</p>
              <span className="text-[9px] text-slate-500 font-medium block mt-0.5">
                {puntosFederativos} de {pj * 3} pts (3-2-1-0)
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Máximos Anotadores del Club (solo datos propios) */}
      {maximosAnotadoresClub.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col gap-3">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Medal className="w-5 h-5 text-[#F97316]" />
            <h3 className="font-serif text-base font-black text-[#1A2A44]">
              Máximos Anotadores del Club
            </h3>
          </div>
          <div className="flex flex-col gap-1.5">
            {maximosAnotadoresClub.map((j, idx) => (
              <div
                key={j.playerId}
                className="flex items-center justify-between text-xs border-b border-slate-50 last:border-0 py-1.5 gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-orange-50 text-[#F97316] text-[10px] font-black flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="font-bold text-[#1A2A44] truncate">{j.nombre}</span>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-black text-[#F97316]">{j.total} pts</span>
                  <span className="block text-[10px] text-slate-400">{j.detalle}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* SANCIONES FIVB + FINANZAS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Sanciones FIVB */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <ShieldAlert className="w-5 h-5 text-rose-500" />
            <h3 className="font-serif text-base font-black text-[#1A2A44]">Sanciones FIVB</h3>
          </div>
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
              <span className="text-[10px] font-bold text-amber-600 uppercase block tracking-wider">
                Advertencias
              </span>
              <p className="text-2xl font-black text-amber-700 mt-1">{advertencias}</p>
              <span className="text-[9px] text-amber-600 font-medium block mt-0.5">
                Amarilla FIVB
              </span>
            </div>
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
              <span className="text-[10px] font-bold text-rose-600 uppercase block tracking-wider">
                Castigos
              </span>
              <p className="text-2xl font-black text-rose-700 mt-1">{castigos}</p>
              <span className="text-[9px] text-rose-600 font-medium block mt-0.5">
                Roja · punto rival
              </span>
            </div>
            <div className="bg-orange-50 border border-orange-200 rounded-xl p-3">
              <span className="text-[10px] font-bold text-orange-700 uppercase block tracking-wider">
                Expulsiones de set
              </span>
              <p className="text-xl font-black text-orange-800 mt-1">{expulsionesSet}</p>
            </div>
            <div className="bg-slate-100 border border-slate-200 rounded-xl p-3">
              <span className="text-[10px] font-bold text-slate-600 uppercase block tracking-wider">
                Descalificaciones
              </span>
              <p className="text-xl font-black text-[#1A2A44] mt-1">{descalificaciones}</p>
            </div>
          </div>
          {masSancionados.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Jugadores con sanciones FIVB
              </span>
              {masSancionados.map((j) => (
                <div
                  key={j.playerId}
                  className="flex items-center justify-between text-xs border-b border-slate-50 last:border-0 py-1.5"
                >
                  <span className="font-bold text-[#1A2A44]">{j.nombre}</span>
                  <span className="text-slate-400 font-semibold">{j.detalle}</span>
                </div>
              ))}
            </div>
          )}
          {totalSanciones === 0 && (
            <p className="text-xs text-slate-400 font-semibold text-center py-2">
              Sin sanciones FIVB registradas todavía. ¡Excelente conducta!
            </p>
          )}
        </section>

        {/* Finanzas */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-emerald-600" />
              <h3 className="font-serif text-base font-black text-[#1A2A44]">Finanzas</h3>
            </div>
            <Link
              href="/club/finanzas"
              className="text-[10px] font-black uppercase tracking-widest text-[#F97316] hover:underline"
            >
              Ver detalle →
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-4 text-center">
            <div
              className={`rounded-xl p-4 border ${
                deudaPendiente > 0
                  ? "bg-amber-50 border-amber-200"
                  : "bg-emerald-50 border-emerald-200"
              }`}
            >
              <span
                className={`text-[10px] font-bold uppercase block tracking-wider ${
                  deudaPendiente > 0 ? "text-amber-600" : "text-emerald-600"
                }`}
              >
                Saldo pendiente
              </span>
              <p
                className={`text-xl font-black mt-1 ${
                  deudaPendiente > 0 ? "text-amber-700" : "text-emerald-700"
                }`}
              >
                {dinero(deudaPendiente)}
              </p>
              {deudaVencida > 0 && (
                <span className="text-[9px] text-rose-600 font-bold block mt-0.5">
                  {dinero(deudaVencida)} vencidos
                </span>
              )}
            </div>
            <div className="bg-slate-50 border rounded-xl p-4">
              <span className="text-[10px] font-bold text-slate-400 uppercase block tracking-wider">
                Cargos pagados
              </span>
              <p className="text-xl font-black text-[#1A2A44] mt-1">{cargosPagados}</p>
              <span className="text-[9px] text-slate-500 font-medium block mt-0.5">
                <Banknote className="w-3 h-3 inline-block" /> histórico del club
              </span>
            </div>
          </div>
          <p className="text-[11px] text-slate-400 font-semibold">
            Los pagos se verifican desde la federación. Si subiste un comprobante y todavía figura
            pendiente, está en revisión de tesorería.
          </p>
        </section>
      </div>
    </div>
  );
}
