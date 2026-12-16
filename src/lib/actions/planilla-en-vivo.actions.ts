"use server";

import { revalidatePath } from "next/cache";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { createLfsAdminClient } from "@/lib/infrastructure/supabase/admin";
import { crearMultaAutomatica } from "@/lib/actions/tesoreria.actions";
import {
  faltasAcumuladas,
  marcadorDesdeEventos,
  minutoTotal as calcularMinutoTotal,
  nivelFaltas,
  numerosDuplicados,
  puedePedirTiempo,
  TITULARES_REQUERIDOS,
  type NivelFaltas,
  type TipoEvento,
} from "@/lib/core/rules/planillaPremiumRules";
import {
  ganadorFigura,
  registrarVoto,
  rutaFirma,
  type MapaFirmas,
  type RolFirma,
  type VotanteFigura,
  type VotoFigura,
} from "@/lib/core/rules/firmasRules";
import { evaluarEstadoConvocatoriasVoley } from "@/lib/core/rules/voleyRules";
import type { FaseReloj } from "@/lib/core/rules/relojRules";

/**
 * PLANILLA EN VIVO — Paso 17C
 * El corazón premium del partido: reloj con cuenta regresiva, eventos
 * con minuto automático, faltas acumuladas, tiempos pedidos, semáforo
 * pre-partido, multi-oficial (2do árbitro + planillero), firmas
 * digitales, votación de la figura, ausencia/suspensión con motivo y
 * la transmisión pública en tiempo real.
 *
 * No reemplaza a planilla.actions.ts (Paso 7A): la convocatoria, la
 * confirmación de clubes y la aprobación de la federación siguen ahí.
 */

// ---------- Tipos ----------

export interface OficialPartido {
  id: string;
  userId: string;
  nombre: string;
  rol: "segundo_arbitro" | "planillero";
  modo: "directa" | "propuesta";
  estado: "pendiente" | "aceptada" | "rechazada";
}

export interface ConvocadoVivo {
  sheetPlayerId: string;
  playerId: string;
  nombre: string;
  teamId: string;
  esTitular: boolean;
  numero: number | null;
  agregadoPor: string;
}

export interface EventoVivo {
  id: string;
  tipo: TipoEvento;
  teamId: string;
  playerId: string | null;
  jugadorNombre: string;
  relacionadoNombre: string | null;
  asistenteNombre: string | null;
  minuto: number | null;
  tiempo: "PT" | "ST" | null;
  minutoTotal: number | null;
  createdBy: string | null;
  createdAt: string;
}

export interface CuerpoTecnico {
  dtLocal: string;
  ayudanteLocal: string;
  dtVisitante: string;
  ayudanteVisitante: string;
  planilleroNombre: string;
}

export interface PlanillaEnVivo {
  matchId: string;
  competitionId: string;
  torneo: string;
  categoria: string;
  temporada: string;
  scheduledAt: string | null;
  cancha: string | null;
  statusPartido: string;
  motivoEstado: string | null;
  ausenteTeamId: string | null;
  homeTeamId: string;
  awayTeamId: string;
  clubLocalId: string;
  clubVisitanteId: string;
  local: string;
  visitante: string;
  homeScore: number | null;
  awayScore: number | null;
  colorLocal: string | null;
  colorVisitante: string | null;
  figuraPlayerId: string | null;
  figuraNombre: string | null;
  // reloj
  liveStatus: FaseReloj;
  enVivoDesde: string | null;
  relojCorriendo: boolean;
  relojIniciadoAt: string | null;
  relojSegundosBase: number;
  duracionTiempoMin: number;
  duracionEntretiempoMin: number;
  // planilla
  sheetId: string | null;
  sheetStatus: string | null;
  confirmadaLocal: string | null;
  confirmadaVisitante: string | null;
  convocatoriaConfirmadaLocal: boolean;
  convocatoriaConfirmadaVisitante: boolean;
  staffConfirmado: boolean;
  cuerpoTecnico: CuerpoTecnico;
  observaciones: string | null;
  firmas: MapaFirmas;
  votosFigura: VotoFigura[];
  capitanLocalId: string | null;
  capitanVisitanteId: string | null;
  cerradaAt: string | null;
  // datos
  arbitroPrincipalId: string | null;
  arbitroPrincipalNombre: string | null;
  tieneSegundoArbitro: boolean;
  segundoArbitroNombre: string | null;
  planilleroNombreSesion: string;
  oficiales: OficialPartido[];
  convocados: ConvocadoVivo[];
  eventos: EventoVivo[];
  // permisos del que mira
  esAdmin: boolean;
  esPrincipal: boolean;
  esSegundo: boolean;
  esPlanillero: boolean;
  puedeCargar: boolean; // principal o 2do (aceptado) o admin
  puedeCerrar: boolean; // solo principal o admin
  miClubId: string | null;
}

export interface AlertasEvento {
  dobleAmarilla: boolean;
  jugadorExpulsadoAntes: boolean;
  faltasEquipo: number;
  nivelFaltas: NivelFaltas;
}

type Supabase = Awaited<ReturnType<typeof createLfsServerClient>>;

// ---------- Contexto y permisos ----------

async function obtenerContexto() {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("No hay una sesión activa.");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, club_id, full_name")
    .eq("id", user.id)
    .single();

  return {
    supabase,
    user,
    role: (profile?.role ?? "club") as string,
    nombre: (profile?.full_name ?? "") as string,
    clubId: (profile?.club_id ?? null) as string | null,
  };
}

interface PermisosPartido {
  esAdmin: boolean;
  esPrincipal: boolean;
  esSegundo: boolean;
  esPlanillero: boolean;
  puedeCargar: boolean;
  puedeCerrar: boolean;
}

async function permisosDePartido(
  supabase: Supabase,
  userId: string,
  role: string,
  matchId: string,
  refereeId: string | null
): Promise<PermisosPartido> {
  const esAdmin = role === "admin";
  const esPrincipal = Boolean(refereeId && refereeId === userId);

  const { data: oficial } = await supabase
    .from("match_officials")
    .select("rol, designacion_estado")
    .eq("match_id", matchId)
    .eq("user_id", userId)
    .eq("designacion_estado", "aceptada")
    .maybeSingle();

  const esSegundo = oficial?.rol === "segundo_arbitro";
  const esPlanillero = oficial?.rol === "planillero";

  return {
    esAdmin,
    esPrincipal,
    esSegundo,
    esPlanillero,
    // Cargan eventos: principal y 2do. Cierra: solo el principal.
    // El admin puede todo (modo override).
    puedeCargar: esAdmin || esPrincipal || esSegundo,
    puedeCerrar: esAdmin || esPrincipal,
  };
}

function revalidarVivo(matchId: string) {
  revalidatePath(`/arbitro/planillas/${matchId}`);
  revalidatePath(`/club/partidos/${matchId}`);
  revalidatePath(`/admin/planillas/${matchId}`);
  revalidatePath(`/planilla-oficial/${matchId}`);
  revalidatePath(`/en-vivo/${matchId}`);
  revalidatePath("/en-vivo");
  revalidatePath("/");
  revalidatePath("/fixture");
  revalidatePath("/posiciones");
}

// ---------- Notificaciones internas (best-effort, nunca rompen) ----------

async function notificarClub(clubId: string | null, texto: string, senderId: string) {
  if (!clubId) return;
  try {
    const admin = createLfsAdminClient();
    let { data: conv } = await admin
      .from("conversations")
      .select("id")
      .eq("club_id", clubId)
      .maybeSingle();
    if (!conv) {
      const { data: nueva } = await admin
        .from("conversations")
        .insert({ club_id: clubId, last_message_at: new Date().toISOString() })
        .select("id")
        .single();
      conv = nueva;
    }
    if (!conv) return;
    await admin.from("messages").insert({
      conversation_id: conv.id,
      sender_id: senderId,
      body: texto,
    });
  } catch {
    // silencioso: el aviso es un plus
  }
}

async function notificarArbitro(arbitroId: string | null, texto: string, senderId: string) {
  if (!arbitroId) return;
  try {
    const admin = createLfsAdminClient();
    let { data: conv } = await admin
      .from("conversations")
      .select("id")
      .eq("arbitro_id", arbitroId)
      .maybeSingle();
    if (!conv) {
      const { data: nueva } = await admin
        .from("conversations")
        .insert({ arbitro_id: arbitroId, last_message_at: new Date().toISOString() })
        .select("id")
        .single();
      conv = nueva;
    }
    if (!conv) return;
    await admin.from("messages").insert({
      conversation_id: conv.id,
      sender_id: senderId,
      body: texto,
    });
  } catch {
    // silencioso
  }
}

// ---------- Lectura principal ----------

export async function obtenerPlanillaEnVivo(matchId: string): Promise<{
  data?: PlanillaEnVivo;
  error?: string;
}> {
  try {
    const { supabase, user, role, nombre, clubId } = await obtenerContexto();

    const { data: match, error } = await supabase
      .from("matches")
      .select(
        `id, competition_id, matchday, scheduled_at, venue_id, referee_id, status,
         home_team_id, away_team_id, home_score, away_score,
         live_status, duracion_tiempo_min, duracion_entretiempo_min,
         reloj_iniciado_at, reloj_segundos_base, reloj_corriendo,
         motivo_estado, ausente_team_id, color_local, color_visitante,
         figura_player_id, en_vivo_desde`
      )
      .eq("id", matchId)
      .single();
    if (error || !match) return { error: "No se encontró el partido." };

    const teamIds = [match.home_team_id, match.away_team_id];
    const [
      { data: equipos },
      { data: torneo },
      { data: cancha },
      { data: arbitro },
      { data: sheet },
      { data: oficialesRaw },
    ] = await Promise.all([
      supabase.from("teams").select("id, club_id, category_id, name").in("id", teamIds),
      supabase
        .from("competitions")
        .select("id, name, season, category_id")
        .eq("id", match.competition_id)
        .single(),
      match.venue_id
        ? supabase.from("venues").select("name").eq("id", match.venue_id).single()
        : Promise.resolve({ data: null }),
      match.referee_id
        ? supabase.from("profiles").select("full_name").eq("id", match.referee_id).single()
        : Promise.resolve({ data: null }),
      supabase
        .from("match_sheets")
        .select(
          `id, status, confirmada_local, confirmada_visitante, observaciones,
           cuerpo_tecnico, staff_confirmado, firmas, votos_figura,
           capitan_local_id, capitan_visitante_id, cerrada_at`
        )
        .eq("match_id", matchId)
        .maybeSingle(),
      supabase
        .from("match_officials")
        .select("id, user_id, rol, designacion_modo, designacion_estado")
        .eq("match_id", matchId),
    ]);

    const local = (equipos ?? []).find((e) => e.id === match.home_team_id);
    const visitante = (equipos ?? []).find((e) => e.id === match.away_team_id);
    if (!local || !visitante) return { error: "El partido no tiene equipos válidos." };

    const { data: categoria } = torneo?.category_id
      ? await supabase.from("categories").select("name").eq("id", torneo.category_id).single()
      : { data: null };

    // Nombres de los oficiales (mapa aparte, patrón del proyecto)
    const oficialUserIds = (oficialesRaw ?? []).map((o) => o.user_id as string);
    const { data: perfilesOficiales } = oficialUserIds.length
      ? await supabase.from("profiles").select("id, full_name").in("id", oficialUserIds)
      : { data: [] };
    const nombrePorId = new Map(
      (perfilesOficiales ?? []).map((p) => [p.id as string, (p.full_name ?? "") as string])
    );

    const oficiales: OficialPartido[] = (oficialesRaw ?? []).map((o) => ({
      id: o.id as string,
      userId: o.user_id as string,
      nombre: nombrePorId.get(o.user_id as string) ?? "Sin nombre",
      rol: o.rol as OficialPartido["rol"],
      modo: o.designacion_modo as OficialPartido["modo"],
      estado: o.designacion_estado as OficialPartido["estado"],
    }));

    // Convocados + eventos (si hay planilla)
    let convocados: ConvocadoVivo[] = [];
    const eventos: EventoVivo[] = [];

    if (sheet) {
      const { data: convRaw } = await supabase
        .from("match_sheet_players")
        .select("id, player_id, team_id, es_titular, numero_camiseta, agregado_por")
        .eq("sheet_id", sheet.id);

      const playerIds = (convRaw ?? []).map((c) => c.player_id as string);
      const { data: jugadores } = playerIds.length
        ? await supabase.from("players").select("id, first_name, last_name").in("id", playerIds)
        : { data: [] };
      const nombreJugador = new Map(
        (jugadores ?? []).map((p) => [
          p.id as string,
          `${p.first_name} ${p.last_name}`,
        ])
      );

      convocados = (convRaw ?? []).map((c) => ({
        sheetPlayerId: c.id as string,
        playerId: c.player_id as string,
        nombre: nombreJugador.get(c.player_id as string) ?? "Jugador",
        teamId: c.team_id as string,
        esTitular: Boolean(c.es_titular),
        numero: (c.numero_camiseta ?? null) as number | null,
        agregadoPor: (c.agregado_por ?? "club") as string,
      }));

      const { data: evRaw } = await supabase
        .from("match_events")
        .select(
          "id, tipo, team_id, player_id, jugador_relacionado_id, asistente_id, minuto, tiempo, minuto_total, created_by, created_at"
        )
        .eq("match_id", matchId)
        .order("created_at", { ascending: true });

      const idsEvento = new Set<string>();
      for (const e of evRaw ?? []) {
        if (e.player_id) idsEvento.add(e.player_id as string);
        if (e.jugador_relacionado_id) idsEvento.add(e.jugador_relacionado_id as string);
        if (e.asistente_id) idsEvento.add(e.asistente_id as string);
      }
      const faltan = [...idsEvento].filter((id) => !nombreJugador.has(id));
      if (faltan.length) {
        const { data: extra } = await supabase
          .from("players")
          .select("id, first_name, last_name")
          .in("id", faltan);
        for (const p of extra ?? []) {
          nombreJugador.set(p.id as string, `${p.first_name} ${p.last_name}`);
        }
      }

      for (const e of evRaw ?? []) {
        eventos.push({
          id: e.id as string,
          tipo: e.tipo as TipoEvento,
          teamId: e.team_id as string,
          playerId: (e.player_id ?? null) as string | null,
          jugadorNombre: e.player_id
            ? nombreJugador.get(e.player_id as string) ?? "Jugador"
            : "—",
          relacionadoNombre: e.jugador_relacionado_id
            ? nombreJugador.get(e.jugador_relacionado_id as string) ?? null
            : null,
          asistenteNombre: e.asistente_id
            ? nombreJugador.get(e.asistente_id as string) ?? null
            : null,
          minuto: (e.minuto ?? null) as number | null,
          tiempo: (e.tiempo ?? null) as "PT" | "ST" | null,
          minutoTotal: (e.minuto_total ?? null) as number | null,
          createdBy: (e.created_by ?? null) as string | null,
          createdAt: e.created_at as string,
        });
      }
    }

    // Figura del partido (nombre)
    let figuraNombre: string | null = null;
    if (match.figura_player_id) {
      const { data: fig } = await supabase
        .from("players")
        .select("first_name, last_name")
        .eq("id", match.figura_player_id)
        .maybeSingle();
      if (fig) figuraNombre = `${fig.first_name} ${fig.last_name}`;
    }

    const permisos = await permisosDePartido(
      supabase,
      user.id,
      role,
      matchId,
      (match.referee_id ?? null) as string | null
    );

    const ct = (sheet?.cuerpo_tecnico ?? {}) as Record<string, unknown>;
    const cuerpoTecnico: CuerpoTecnico = {
      dtLocal: (ct.dt_local as string) ?? "",
      ayudanteLocal: (ct.ayudante_local as string) ?? "",
      dtVisitante: (ct.dt_visitante as string) ?? "",
      ayudanteVisitante: (ct.ayudante_visitante as string) ?? "",
      planilleroNombre: (ct.planillero_nombre as string) ?? "",
    };

    // Leer sheet_data de forma tolerante (puede no existir en entornos sin migración de vóley)
    let sheetDataVoley: Record<string, unknown> = {};
    try {
      const { data: matchExtra } = await supabase
        .from("matches")
        .select("sheet_data")
        .eq("id", matchId)
        .maybeSingle();
      if (
        matchExtra?.sheet_data &&
        typeof matchExtra.sheet_data === "object" &&
        !Array.isArray(matchExtra.sheet_data)
      ) {
        sheetDataVoley = matchExtra.sheet_data as Record<string, unknown>;
      }
    } catch {
      sheetDataVoley = {};
    }

    const staffArbitralVoley =
      sheetDataVoley.staffArbitral &&
      typeof sheetDataVoley.staffArbitral === "object" &&
      !Array.isArray(sheetDataVoley.staffArbitral)
        ? (sheetDataVoley.staffArbitral as Record<string, unknown>)
        : {};

    const segundoOficial = oficiales.find(
      (o) => o.rol === "segundo_arbitro" && o.estado === "aceptada"
    );
    const segundoArbitroRaw =
      segundoOficial?.nombre?.trim() ||
      (typeof staffArbitralVoley.segundoArbitroNombre === "string"
        ? staffArbitralVoley.segundoArbitroNombre.trim()
        : "") ||
      (typeof ct.segundo_arbitro === "string" ? ct.segundo_arbitro.trim() : "");
    const segundoArbitroNombre = segundoArbitroRaw || null;
    const tieneSegundoArbitro = Boolean(segundoArbitroNombre);

    const planilleroNombreSesion = (nombre || user.email || "").trim();

    const posHomeSheetCount = Array.isArray(sheetDataVoley.posHome)
      ? sheetDataVoley.posHome.filter(Boolean).length
      : 0;
    const posAwaySheetCount = Array.isArray(sheetDataVoley.posAway)
      ? sheetDataVoley.posAway.filter(Boolean).length
      : 0;
    const titLocalConv = convocados.filter(
      (c) => c.teamId === match.home_team_id && c.esTitular
    ).length;
    const titAwayConv = convocados.filter(
      (c) => c.teamId === match.away_team_id && c.esTitular
    ).length;

    const liveStatusActual = (match.live_status ?? "sin_iniciar") as FaseReloj;
    const partidoFinalizado =
      match.status === "jugado" ||
      match.status === "wo" ||
      match.status === "suspendido" ||
      liveStatusActual === "finalizado" ||
      sheet?.status === "aprobada";
    const partidoEnVivo =
      !partidoFinalizado &&
      (liveStatusActual === "primer_tiempo" ||
        liveStatusActual === "entretiempo" ||
        liveStatusActual === "segundo_tiempo" ||
        Boolean(match.en_vivo_desde));

    const estadoConv = evaluarEstadoConvocatoriasVoley({
      confirmadaLocal: (sheet?.confirmada_local ?? null) as string | null,
      confirmadaVisitante: (sheet?.confirmada_visitante ?? null) as string | null,
      titularesLocalCount: Math.max(posHomeSheetCount, titLocalConv),
      titularesVisitanteCount: Math.max(posAwaySheetCount, titAwayConv),
      partidoEnVivo,
      partidoFinalizado,
      nombreLocal: local.name as string,
      nombreVisitante: visitante.name as string,
    });

    const firmasSheetData =
      sheetDataVoley.firmas &&
      typeof sheetDataVoley.firmas === "object" &&
      !Array.isArray(sheetDataVoley.firmas)
        ? (sheetDataVoley.firmas as MapaFirmas)
        : {};
    const firmasCombinadas: MapaFirmas = {
      ...firmasSheetData,
      ...((sheet?.firmas ?? {}) as MapaFirmas),
    };

    const data: PlanillaEnVivo = {
      matchId,
      competitionId: match.competition_id as string,
      torneo: (torneo?.name ?? "") as string,
      categoria: (categoria?.name ?? "") as string,
      temporada: (torneo?.season ?? "") as string,
      scheduledAt: (match.scheduled_at ?? null) as string | null,
      cancha: (cancha?.name ?? null) as string | null,
      statusPartido: match.status as string,
      motivoEstado: (match.motivo_estado ?? null) as string | null,
      ausenteTeamId: (match.ausente_team_id ?? null) as string | null,
      homeTeamId: match.home_team_id as string,
      awayTeamId: match.away_team_id as string,
      clubLocalId: local.club_id as string,
      clubVisitanteId: visitante.club_id as string,
      local: local.name as string,
      visitante: visitante.name as string,
      homeScore: (match.home_score ?? null) as number | null,
      awayScore: (match.away_score ?? null) as number | null,
      colorLocal: (match.color_local ?? null) as string | null,
      colorVisitante: (match.color_visitante ?? null) as string | null,
      figuraPlayerId: (match.figura_player_id ?? null) as string | null,
      figuraNombre,
      liveStatus: liveStatusActual,
      enVivoDesde: (match.en_vivo_desde ?? null) as string | null,
      relojCorriendo: Boolean(match.reloj_corriendo),
      relojIniciadoAt: (match.reloj_iniciado_at ?? null) as string | null,
      relojSegundosBase: (match.reloj_segundos_base ?? 0) as number,
      duracionTiempoMin: (match.duracion_tiempo_min ?? 25) as number,
      duracionEntretiempoMin: (match.duracion_entretiempo_min ?? 10) as number,
      sheetId: (sheet?.id ?? null) as string | null,
      sheetStatus: (sheet?.status ?? null) as string | null,
      confirmadaLocal: (sheet?.confirmada_local ?? null) as string | null,
      confirmadaVisitante: (sheet?.confirmada_visitante ?? null) as string | null,
      convocatoriaConfirmadaLocal: estadoConv.localConfirmada,
      convocatoriaConfirmadaVisitante: estadoConv.visitanteConfirmada,
      staffConfirmado: Boolean(sheet?.staff_confirmado),
      cuerpoTecnico,
      observaciones: (sheet?.observaciones ?? null) as string | null,
      firmas: firmasCombinadas,
      votosFigura: ((sheet?.votos_figura ?? []) as VotoFigura[]) ?? [],
      capitanLocalId: (sheet?.capitan_local_id ?? null) as string | null,
      capitanVisitanteId: (sheet?.capitan_visitante_id ?? null) as string | null,
      cerradaAt: (sheet?.cerrada_at ?? null) as string | null,
      arbitroPrincipalId: (match.referee_id ?? null) as string | null,
      arbitroPrincipalNombre: (arbitro?.full_name ?? null) as string | null,
      tieneSegundoArbitro,
      segundoArbitroNombre,
      planilleroNombreSesion,
      oficiales,
      convocados,
      eventos,
      ...permisos,
      miClubId: clubId,
    };

    return { data };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

// ---------- Configuración pre-partido (reloj, colores, staff) ----------

export async function configurarReloj(
  matchId: string,
  input: { duracionTiempoMin: number; duracionEntretiempoMin: number }
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const { data: match } = await supabase
      .from("matches")
      .select("referee_id, live_status")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, match.referee_id);
    if (!permisos.puedeCerrar) return { error: "Solo el árbitro principal configura el reloj." };
    if (match.live_status !== "sin_iniciar" && match.live_status !== "pre_partido") {
      return { error: "El partido ya arrancó: la duración no se puede cambiar." };
    }
    const duracion = Math.min(45, Math.max(5, Math.round(input.duracionTiempoMin)));
    const entretiempo = Math.min(20, Math.max(1, Math.round(input.duracionEntretiempoMin)));
    const { error } = await supabase
      .from("matches")
      .update({
        duracion_tiempo_min: duracion,
        duracion_entretiempo_min: entretiempo,
        live_status: "pre_partido",
      })
      .eq("id", matchId);
    if (error) return { error: "No se pudo guardar la configuración del reloj." };
    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

export async function guardarColores(
  matchId: string,
  input: { colorLocal: string | null; colorVisitante: string | null }
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const { data: match } = await supabase
      .from("matches")
      .select("referee_id")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, match.referee_id);
    if (!permisos.puedeCargar) return { error: "No tenés permisos sobre este partido." };

    const valido = (c: string | null) => c === null || /^#[0-9a-fA-F]{6}$/.test(c);
    if (!valido(input.colorLocal) || !valido(input.colorVisitante)) {
      return { error: "El color tiene que ser un código #RRGGBB." };
    }
    const { error } = await supabase
      .from("matches")
      .update({ color_local: input.colorLocal, color_visitante: input.colorVisitante })
      .eq("id", matchId);
    if (error) return { error: "No se pudieron guardar los colores." };
    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

function limpiarNombre(v: unknown): string {
  return String(v ?? "").trim().slice(0, 80);
}

/** El árbitro confirma (o corrige) el cuerpo técnico antes de empezar. */
export async function confirmarStaff(
  matchId: string,
  input: {
    dtLocal: string;
    ayudanteLocal: string;
    dtVisitante: string;
    ayudanteVisitante: string;
    planilleroNombre: string;
  }
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const { data: match } = await supabase
      .from("matches")
      .select("referee_id, live_status")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, match.referee_id);
    if (!permisos.puedeCerrar) return { error: "Solo el árbitro principal confirma el cuerpo técnico." };
    if (match.live_status !== "sin_iniciar" && match.live_status !== "pre_partido") {
      return { error: "El partido ya arrancó: el cuerpo técnico quedó registrado." };
    }

    const cuerpoTecnico = {
      dt_local: limpiarNombre(input.dtLocal),
      ayudante_local: limpiarNombre(input.ayudanteLocal),
      dt_visitante: limpiarNombre(input.dtVisitante),
      ayudante_visitante: limpiarNombre(input.ayudanteVisitante),
      planillero_nombre: limpiarNombre(input.planilleroNombre),
    };
    if (!cuerpoTecnico.dt_local || !cuerpoTecnico.dt_visitante) {
      return { error: "Cargá el nombre de los dos DTs (es quien firma la planilla)." };
    }

    const { error } = await supabase
      .from("match_sheets")
      .update({ cuerpo_tecnico: cuerpoTecnico, staff_confirmado: true })
      .eq("match_id", matchId);
    if (error) return { error: "No se pudo guardar el cuerpo técnico." };
    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

/** El CLUB precarga su DT y ayudante (después el árbitro confirma o corrige). */
export async function precargarCuerpoTecnico(
  matchId: string,
  input: { dt: string; ayudante: string }
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, clubId, role } = await obtenerContexto();
    if (role !== "club" && role !== "admin") {
      return { error: "Solo el club puede precargar su cuerpo técnico." };
    }
    const { data: match } = await supabase
      .from("matches")
      .select("home_team_id, away_team_id, live_status")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    if (match.live_status !== "sin_iniciar" && match.live_status !== "pre_partido") {
      return { error: "El partido ya arrancó." };
    }

    const { data: equipos } = await supabase
      .from("teams")
      .select("id, club_id")
      .in("id", [match.home_team_id, match.away_team_id]);
    const mio = (equipos ?? []).find((t) => role === "admin" || t.club_id === clubId);
    if (!mio) return { error: "Este partido no es de tu club." };

    const { data: sheet } = await supabase
      .from("match_sheets")
      .select("id, cuerpo_tecnico")
      .eq("match_id", matchId)
      .maybeSingle();
    if (!sheet) return { error: "Todavía no hay planilla creada para este partido." };

    const esLocal = mio.id === match.home_team_id;
    const actual = (sheet.cuerpo_tecnico ?? {}) as Record<string, unknown>;
    const nuevo = {
      ...actual,
      [esLocal ? "dt_local" : "dt_visitante"]: limpiarNombre(input.dt),
      [esLocal ? "ayudante_local" : "ayudante_visitante"]: limpiarNombre(input.ayudante),
    };

    const { error } = await supabase
      .from("match_sheets")
      .update({ cuerpo_tecnico: nuevo })
      .eq("id", sheet.id);
    if (error) return { error: "No se pudo guardar el cuerpo técnico." };
    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

// ---------- Números de camiseta y capitanes ----------

export async function guardarNumeroCamiseta(
  matchId: string,
  sheetPlayerId: string,
  numero: number | null
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const { data: match } = await supabase
      .from("matches")
      .select("referee_id, live_status")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, match.referee_id);
    if (!permisos.puedeCargar) return { error: "No tenés permisos sobre este partido." };
    if (numero !== null && (numero < 1 || numero > 99)) {
      return { error: "El número va de 1 a 99." };
    }
    const { error } = await supabase
      .from("match_sheet_players")
      .update({ numero_camiseta: numero })
      .eq("id", sheetPlayerId);
    if (error) return { error: "No se pudo guardar el número." };
    revalidatePath(`/arbitro/planillas/${matchId}`);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

export async function guardarCapitan(
  matchId: string,
  teamId: string,
  playerId: string
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const { data: match } = await supabase
      .from("matches")
      .select("referee_id, home_team_id")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, match.referee_id);
    if (!permisos.puedeCargar) return { error: "No tenés permisos sobre este partido." };

    const campo =
      teamId === match.home_team_id ? "capitan_local_id" : "capitan_visitante_id";
    const { error } = await supabase
      .from("match_sheets")
      .update({ [campo]: playerId })
      .eq("match_id", matchId);
    if (error) return { error: "No se pudo marcar el capitán." };
    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

// ---------- Control del reloj ----------

interface FilaReloj {
  referee_id: string | null;
  home_team_id: string;
  away_team_id: string;
  competition_id: string;
  live_status: FaseReloj;
  reloj_corriendo: boolean;
  reloj_iniciado_at: string | null;
  reloj_segundos_base: number;
  duracion_tiempo_min: number;
  duracion_entretiempo_min: number;
  avisos: Record<string, unknown>;
}

async function obtenerReloj(supabase: Supabase, matchId: string): Promise<FilaReloj | null> {
  const { data } = await supabase
    .from("matches")
    .select(
      `referee_id, home_team_id, away_team_id, competition_id, live_status,
       reloj_corriendo, reloj_iniciado_at, reloj_segundos_base,
       duracion_tiempo_min, duracion_entretiempo_min, avisos`
    )
    .eq("id", matchId)
    .single();
  return (data as FilaReloj | null) ?? null;
}

function segundosConsumidosServidor(m: FilaReloj): number {
  const duracion =
    m.live_status === "entretiempo"
      ? m.duracion_entretiempo_min * 60
      : m.duracion_tiempo_min * 60;
  let consumidos = m.reloj_segundos_base;
  if (m.reloj_corriendo && m.reloj_iniciado_at) {
    consumidos += Math.max(
      0,
      Math.floor((Date.now() - new Date(m.reloj_iniciado_at).getTime()) / 1000)
    );
  }
  return Math.min(duracion, Math.max(0, consumidos));
}

/** Arranca el partido: valida el semáforo y pone a correr el 1er tiempo. */
export async function iniciarPartido(matchId: string): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const reloj = await obtenerReloj(supabase, matchId);
    if (!reloj) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, reloj.referee_id);
    if (!permisos.puedeCerrar) return { error: "Solo el árbitro principal inicia el partido." };
    if (reloj.live_status !== "sin_iniciar" && reloj.live_status !== "pre_partido") {
      return { error: "El partido ya está en curso." };
    }

    // ---- Validación del semáforo (server-side, no se saltea) ----
    const { data: sheet } = await supabase
      .from("match_sheets")
      .select(
        "id, confirmada_local, confirmada_visitante, capitan_local_id, capitan_visitante_id, staff_confirmado"
      )
      .eq("match_id", matchId)
      .maybeSingle();
    if (!sheet) return { error: "Todavía no hay planilla: los clubes tienen que convocar primero." };
    if (!sheet.confirmada_local || !sheet.confirmada_visitante) {
      return { error: "Falta que alguno de los clubes confirme su convocatoria." };
    }
    if (!sheet.capitan_local_id || !sheet.capitan_visitante_id) {
      return { error: "Marcá el capitán de cada equipo antes de empezar." };
    }

    const { data: convocados } = await supabase
      .from("match_sheet_players")
      .select("team_id, es_titular, numero_camiseta")
      .eq("sheet_id", sheet.id);

    const delEquipo = (teamId: string) => (convocados ?? []).filter((c) => c.team_id === teamId);
    const titLocal = delEquipo(reloj.home_team_id).filter((c) => c.es_titular).length;
    const titVisitante = delEquipo(reloj.away_team_id).filter((c) => c.es_titular).length;
    if (titLocal < TITULARES_REQUERIDOS || titVisitante < TITULARES_REQUERIDOS) {
      return {
        error: `Faltan titulares: local ${titLocal}/${TITULARES_REQUERIDOS}, visitante ${titVisitante}/${TITULARES_REQUERIDOS}.`,
      };
    }
    const dupLocal = numerosDuplicados(delEquipo(reloj.home_team_id).map((c) => c.numero_camiseta));
    const dupVisitante = numerosDuplicados(delEquipo(reloj.away_team_id).map((c) => c.numero_camiseta));
    if (dupLocal.length || dupVisitante.length) {
      return {
        error: `Hay números de camiseta repetidos${dupLocal.length ? ` (local: ${dupLocal.join(", ")})` : ""}${dupVisitante.length ? ` (visitante: ${dupVisitante.join(", ")})` : ""}.`,
      };
    }

    const ahora = new Date().toISOString();
    const { error } = await supabase
      .from("matches")
      .update({
        live_status: "primer_tiempo",
        reloj_corriendo: true,
        reloj_iniciado_at: ahora,
        reloj_segundos_base: 0,
        en_vivo_desde: ahora,
      })
      .eq("id", matchId);
    if (error) return { error: "No se pudo iniciar el partido." };

    // Aviso a los clubes: "su partido arrancó" (una sola vez)
    if (!reloj.avisos?.aviso_inicio) {
      const { data: equipos } = await supabase
        .from("teams")
        .select("id, club_id, name")
        .in("id", [reloj.home_team_id, reloj.away_team_id]);
      const local = (equipos ?? []).find((t) => t.id === reloj.home_team_id);
      const visitante = (equipos ?? []).find((t) => t.id === reloj.away_team_id);
      const texto = `⚽ ¡Arrancó el partido! ${local?.name ?? "Local"} vs ${visitante?.name ?? "Visitante"}. Seguilo en vivo en la plataforma (sección "En vivo").`;
      await notificarClub((local?.club_id ?? null) as string | null, texto, user.id);
      await notificarClub((visitante?.club_id ?? null) as string | null, texto, user.id);
      await supabase
        .from("matches")
        .update({ avisos: { ...(reloj.avisos ?? {}), aviso_inicio: ahora } })
        .eq("id", matchId);
    }

    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

async function moverReloj(
  matchId: string,
  accion: "pausar" | "reanudar" | "entretiempo" | "segundo_tiempo"
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const reloj = await obtenerReloj(supabase, matchId);
    if (!reloj) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, reloj.referee_id);
    // Pausa/reanudación y cambios de tiempo: principal y 2do (los dos dirigen)
    if (!permisos.puedeCargar) return { error: "No tenés permisos sobre este partido." };

    const ahora = new Date().toISOString();
    let update: Record<string, unknown> | null = null;

    if (accion === "pausar") {
      if (!reloj.reloj_corriendo) return { error: "El reloj ya está pausado." };
      update = {
        reloj_corriendo: false,
        reloj_segundos_base: segundosConsumidosServidor(reloj),
        reloj_iniciado_at: null,
      };
    } else if (accion === "reanudar") {
      if (reloj.reloj_corriendo) return { error: "El reloj ya está corriendo." };
      if (reloj.live_status !== "primer_tiempo" && reloj.live_status !== "segundo_tiempo" && reloj.live_status !== "entretiempo") {
        return { error: "El partido no está en curso." };
      }
      update = { reloj_corriendo: true, reloj_iniciado_at: ahora };
    } else if (accion === "entretiempo") {
      if (reloj.live_status !== "primer_tiempo") return { error: "Todavía no se juega el primer tiempo." };
      update = {
        live_status: "entretiempo",
        reloj_corriendo: true,
        reloj_iniciado_at: ahora,
        reloj_segundos_base: 0,
      };
    } else if (accion === "segundo_tiempo") {
      if (reloj.live_status !== "entretiempo") return { error: "Primero tiene que terminar el primer tiempo." };
      update = {
        live_status: "segundo_tiempo",
        reloj_corriendo: true,
        reloj_iniciado_at: ahora,
        reloj_segundos_base: 0,
      };
    }

    if (!update) return { error: "Acción inválida." };
    const { error } = await supabase.from("matches").update(update).eq("id", matchId);
    if (error) return { error: "No se pudo actualizar el reloj." };
    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

export async function pausarReloj(matchId: string) {
  return moverReloj(matchId, "pausar");
}
export async function reanudarReloj(matchId: string) {
  return moverReloj(matchId, "reanudar");
}
export async function terminarPrimerTiempo(matchId: string) {
  return moverReloj(matchId, "entretiempo");
}
export async function iniciarSegundoTiempo(matchId: string) {
  return moverReloj(matchId, "segundo_tiempo");
}

// ---------- Eventos en vivo ----------

export interface InputEventoVivo {
  tipo: TipoEvento;
  teamId: string;
  playerId?: string | null; // en 'cambio' es el que ENTRA
  relacionadoId?: string | null; // en 'cambio' es el que SALE
  asistenteId?: string | null; // solo en goles
}

const TIPOS_CON_JUGADOR: TipoEvento[] = ["gol", "gol_en_contra", "amarilla", "roja", "cambio", "falta"];

export async function registrarEventoEnVivo(
  matchId: string,
  input: InputEventoVivo
): Promise<{ ok?: boolean; eventoId?: string; alertas?: AlertasEvento; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const reloj = await obtenerReloj(supabase, matchId);
    if (!reloj) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, reloj.referee_id);
    if (!permisos.puedeCargar) {
      return { error: "Solo el árbitro principal o el 2do cargan eventos." };
    }

    const enJuego =
      reloj.live_status === "primer_tiempo" || reloj.live_status === "segundo_tiempo";
    if (!enJuego) {
      return {
        error:
          reloj.live_status === "entretiempo"
            ? "Estamos en el entretiempo: esperá al segundo tiempo."
            : "El partido no está en juego.",
      };
    }

    const teamOk = input.teamId === reloj.home_team_id || input.teamId === reloj.away_team_id;
    if (!teamOk) return { error: "El equipo no juega este partido." };

    if (TIPOS_CON_JUGADOR.includes(input.tipo) && !input.playerId) {
      return { error: "Elegí el jugador del evento." };
    }
    if (input.tipo === "cambio" && !input.relacionadoId) {
      return { error: "En el cambio elegí también quién sale." };
    }

    // Minuto automático desde el reloj
    const duracion = reloj.duracion_tiempo_min;
    const consumidos = segundosConsumidosServidor(reloj);
    const minuto = Math.min(duracion, Math.floor(consumidos / 60) + 1);
    const tiempo: "PT" | "ST" = reloj.live_status === "segundo_tiempo" ? "ST" : "PT";

    const { data: insertado, error } = await supabase
      .from("match_events")
      .insert({
        match_id: matchId,
        team_id: input.teamId,
        player_id: input.playerId ?? null,
        jugador_relacionado_id: input.relacionadoId ?? null,
        asistente_id: input.tipo === "gol" ? input.asistenteId ?? null : null,
        tipo: input.tipo,
        minuto,
        tiempo,
        minuto_total: calcularMinutoTotal(minuto, tiempo, duracion),
        created_by: user.id,
      })
      .select("id")
      .single();
    if (error || !insertado) {
      return { error: `No se pudo guardar el evento: ${error?.message ?? "error desconocido"}` };
    }

    // Alertas en caliente para la interfaz
    const { data: evRaw } = await supabase
      .from("match_events")
      .select("tipo, team_id, player_id, tiempo")
      .eq("match_id", matchId);
    const eventos = (evRaw ?? []) as {
      tipo: TipoEvento;
      team_id: string;
      player_id: string | null;
      tiempo: "PT" | "ST" | null;
    }[];

    const amarillasJugador = input.playerId
      ? eventos.filter((e) => e.tipo === "amarilla" && e.player_id === input.playerId).length
      : 0;
    const faltas = faltasAcumuladas(
      eventos.map((e) => ({ tipo: e.tipo, teamId: e.team_id, playerId: e.player_id, tiempo: e.tiempo })),
      reloj.home_team_id,
      reloj.away_team_id
    );
    const lado = input.teamId === reloj.home_team_id ? "local" : "visitante";
    const faltasEquipo = faltas[lado][tiempo];

    const alertas: AlertasEvento = {
      dobleAmarilla: input.tipo === "amarilla" && amarillasJugador >= 2,
      jugadorExpulsadoAntes: false,
      faltasEquipo,
      nivelFaltas: nivelFaltas(faltasEquipo),
    };

    revalidarVivo(matchId);
    return { ok: true, eventoId: insertado.id as string, alertas };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

/** Deshacer: borra el último evento cargado en el partido. */
export async function deshacerUltimoEvento(
  matchId: string
): Promise<{ ok?: boolean; descripcion?: string; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const { data: match } = await supabase
      .from("matches")
      .select("referee_id, live_status")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, match.referee_id);
    if (!permisos.puedeCargar) return { error: "No tenés permisos para deshacer." };
    if (match.live_status === "finalizado") {
      return { error: "El partido ya finalizó: pedile a la federación que lo corrija." };
    }

    const { data: ultimo } = await supabase
      .from("match_events")
      .select("id, tipo, minuto, tiempo")
      .eq("match_id", matchId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!ultimo) return { error: "No hay eventos para deshacer." };

    const { error } = await supabase.from("match_events").delete().eq("id", ultimo.id);
    if (error) return { error: "No se pudo deshacer el último evento." };

    revalidarVivo(matchId);
    const minutoTxt = ultimo.minuto ? ` (${ultimo.minuto}' ${ultimo.tiempo ?? "PT"})` : "";
    return { ok: true, descripcion: `${ultimo.tipo}${minutoTxt}` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

/** Tiempo pedido: 1 por equipo por tiempo, dura 60 segundos. */
export async function pedirTiempoMuerto(
  matchId: string,
  teamId: string
): Promise<{ ok?: boolean; duracionSeg?: number; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const reloj = await obtenerReloj(supabase, matchId);
    if (!reloj) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, reloj.referee_id);
    if (!permisos.puedeCargar) return { error: "No tenés permisos sobre este partido." };

    const enJuego =
      reloj.live_status === "primer_tiempo" || reloj.live_status === "segundo_tiempo";
    if (!enJuego) return { error: "Solo se puede pedir tiempo con el partido en juego." };

    const tiempo: "PT" | "ST" = reloj.live_status === "segundo_tiempo" ? "ST" : "PT";
    const { data: evRaw } = await supabase
      .from("match_events")
      .select("tipo, team_id, player_id, tiempo")
      .eq("match_id", matchId);
    const eventos = (evRaw ?? []).map((e) => ({
      tipo: e.tipo as TipoEvento,
      teamId: e.team_id as string,
      playerId: (e.player_id ?? null) as string | null,
      tiempo: (e.tiempo ?? null) as "PT" | "ST" | null,
    }));

    if (!puedePedirTiempo(eventos, teamId, tiempo)) {
      return { error: "Este equipo ya pidió su tiempo en este tiempo de juego." };
    }

    const resultado = await registrarEventoEnVivo(matchId, {
      tipo: "tiempo_muerto",
      teamId,
      playerId: null,
    });
    if (!resultado.ok) return { error: resultado.error };
    return { ok: true, duracionSeg: 60 };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

// ---------- Finalización, ausencia y suspensión ----------

/** Termina el partido: frena el reloj, calcula el marcador y avisa. */
export async function finalizarPartido(
  matchId: string
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const reloj = await obtenerReloj(supabase, matchId);
    if (!reloj) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, reloj.referee_id);
    if (!permisos.puedeCerrar) return { error: "Solo el árbitro principal finaliza el partido." };
    if (reloj.live_status === "finalizado") return { error: "El partido ya está finalizado." };
    if (reloj.live_status === "sin_iniciar" || reloj.live_status === "pre_partido") {
      return { error: "El partido todavía no arrancó." };
    }

    const { data: evRaw } = await supabase
      .from("match_events")
      .select("tipo, team_id, player_id, tiempo")
      .eq("match_id", matchId);
    const eventos = (evRaw ?? []).map((e) => ({
      tipo: e.tipo as TipoEvento,
      teamId: e.team_id as string,
      playerId: (e.player_id ?? null) as string | null,
      tiempo: (e.tiempo ?? null) as "PT" | "ST" | null,
    }));
    const marcador = marcadorDesdeEventos(eventos, reloj.home_team_id, reloj.away_team_id);

    const ahora = new Date().toISOString();
    const { error } = await supabase
      .from("matches")
      .update({
        live_status: "finalizado",
        reloj_corriendo: false,
        reloj_iniciado_at: null,
        home_score: marcador.local,
        away_score: marcador.visitante,
        status: "jugado",
      })
      .eq("id", matchId);
    if (error) return { error: "No se pudo finalizar el partido." };

    // Aviso con el resultado (una sola vez)
    if (!reloj.avisos?.aviso_resultado) {
      const { data: equipos } = await supabase
        .from("teams")
        .select("id, club_id, name")
        .in("id", [reloj.home_team_id, reloj.away_team_id]);
      const local = (equipos ?? []).find((t) => t.id === reloj.home_team_id);
      const visitante = (equipos ?? []).find((t) => t.id === reloj.away_team_id);
      const texto = `🏁 Finalizó: ${local?.name ?? "Local"} ${marcador.local} - ${marcador.visitante} ${visitante?.name ?? "Visitante"}. La planilla queda a revisión de la federación.`;
      await notificarClub((local?.club_id ?? null) as string | null, texto, user.id);
      await notificarClub((visitante?.club_id ?? null) as string | null, texto, user.id);
      await supabase
        .from("matches")
        .update({ avisos: { ...(reloj.avisos ?? {}), aviso_resultado: ahora } })
        .eq("id", matchId);
    }

    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

/**
 * AUSENCIA (antes "W.O."): un equipo no se presentó y gana el rival.
 * El marcador sale de la configuración del torneo (igual que el W.O.
 * administrativo) y se genera la multa automática al club ausente.
 */
export async function registrarAusencia(
  matchId: string,
  equipoAusenteId: string,
  motivo: string
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const { data: match } = await supabase
      .from("matches")
      .select(
        "referee_id, competition_id, home_team_id, away_team_id, live_status, status, result_confirmed"
      )
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, match.referee_id);
    if (!permisos.puedeCerrar) return { error: "Solo el árbitro principal registra la ausencia." };
    if (match.status === "jugado" || match.status === "wo") {
      return { error: "Este partido ya tiene un resultado cargado." };
    }
    if (
      equipoAusenteId !== match.home_team_id &&
      equipoAusenteId !== match.away_team_id
    ) {
      return { error: "El equipo ausente no juega este partido." };
    }
    const motivoLimpio = motivo.trim().slice(0, 300);
    if (motivoLimpio.length < 5) return { error: "Contanos brevemente el motivo." };

    const ganaLocal = equipoAusenteId === match.away_team_id;
    const { data: torneo } = await supabase
      .from("competitions")
      .select("wo_home_goals, wo_away_goals")
      .eq("id", match.competition_id)
      .single();
    const golesGanador = (torneo?.wo_home_goals ?? 5) as number;
    const golesPerdedor = (torneo?.wo_away_goals ?? 0) as number;

    const { error } = await supabase
      .from("matches")
      .update({
        home_score: ganaLocal ? golesGanador : golesPerdedor,
        away_score: ganaLocal ? golesPerdedor : golesGanador,
        status: "wo",
        result_confirmed: true,
        live_status: "finalizado",
        reloj_corriendo: false,
        reloj_iniciado_at: null,
        ausente_team_id: equipoAusenteId,
        motivo_estado: motivoLimpio,
      })
      .eq("id", matchId);
    if (error) return { error: "No se pudo registrar la ausencia." };

    // Multa automática al club ausente (misma regla que el W.O. del admin)
    const { data: ausente } = await supabase
      .from("teams")
      .select("club_id, name")
      .eq("id", equipoAusenteId)
      .single();
    if (ausente?.club_id) {
      await crearMultaAutomatica({
        clubId: ausente.club_id,
        competitionId: match.competition_id,
        tipo: "multa_wo",
        descripcion: `${ausente.name} — Ausencia (no se presentó al partido)`,
        eventoOrigenId: null,
      });
    }

    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

/** Suspende el partido con motivo (mal clima, incidentes, etc.). */
export async function suspenderPartido(
  matchId: string,
  motivo: string
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const { data: match } = await supabase
      .from("matches")
      .select("referee_id, status, live_status")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, match.referee_id);
    if (!permisos.puedeCerrar) return { error: "Solo el árbitro principal suspende el partido." };
    if (match.status === "jugado" || match.status === "wo") {
      return { error: "Este partido ya tiene resultado: no se puede suspender." };
    }
    const motivoLimpio = motivo.trim().slice(0, 300);
    if (motivoLimpio.length < 5) return { error: "Contanos brevemente el motivo." };

    const { error } = await supabase
      .from("matches")
      .update({
        status: "suspendido",
        live_status: "finalizado",
        reloj_corriendo: false,
        reloj_iniciado_at: null,
        motivo_estado: motivoLimpio,
      })
      .eq("id", matchId);
    if (error) return { error: "No se pudo suspender el partido." };

    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

// ---------- Firmas digitales y votación de la figura ----------

const ROLES_VALIDOS: RolFirma[] = [
  "principal",
  "segundo_arbitro",
  "planillero",
  "dt_local",
  "dt_visitante",
  "capitan_local",
  "capitan_visitante",
];

const VOTANTES: VotanteFigura[] = ["principal", "segundo_arbitro", "planillero", "dt_local", "dt_visitante"];

function dataUrlABuffer(dataUrl: string): Buffer | null {
  const match = /^data:image\/png;base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  try {
    return Buffer.from(match[1], "base64");
  } catch {
    return null;
  }
}

/**
 * Registra la firma (canvas) de un rol y, si el rol vota, su voto a la
 * figura del partido. Flujo "pasando el teléfono": todo se hace desde
 * el dispositivo del árbitro. También registra el "No firmó".
 */
export async function registrarFirmaYVoto(
  matchId: string,
  input: {
    rol: RolFirma;
    nombreFirmante: string;
    dataUrl: string | null; // null cuando registra "No firmó"
    votoJugadorId: string | null; // solo si el rol vota
  }
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const { data: match } = await supabase
      .from("matches")
      .select("referee_id, live_status")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, match.referee_id);
    if (!permisos.puedeCerrar) {
      return { error: "Solo el árbitro principal registra las firmas." };
    }
    if (!ROLES_VALIDOS.includes(input.rol)) return { error: "Rol de firma inválido." };

    const nombre = limpiarNombre(input.nombreFirmante);
    if (!nombre) return { error: "Falta el nombre del que firma." };

    const { data: sheet } = await supabase
      .from("match_sheets")
      .select("id, firmas, votos_figura")
      .eq("match_id", matchId)
      .maybeSingle();
    if (!sheet) return { error: "No hay planilla para firmar." };

    const firmas = { ...((sheet.firmas ?? {}) as MapaFirmas) };
    const firmo = Boolean(input.dataUrl);

    if (firmo && input.dataUrl) {
      const buffer = dataUrlABuffer(input.dataUrl);
      if (!buffer || buffer.length === 0) {
        return { error: "La firma llegó vacía. Dibujala de nuevo, por favor." };
      }
      if (buffer.length > 500 * 1024) {
        return { error: "La imagen de la firma es muy pesada." };
      }
      const path = rutaFirma(matchId, input.rol);
      const { error: errorSubida } = await supabase.storage
        .from("firmas-planillas")
        .upload(path, buffer, { contentType: "image/png", upsert: true });
      if (errorSubida) {
        return { error: "No se pudo guardar la firma. Probá de nuevo." };
      }
      firmas[input.rol] = { path, nombre, firmo: true, firmadoAt: new Date().toISOString() };
    } else {
      // Queda registrado que NO firmó (la planilla cierra igual)
      firmas[input.rol] = { path: null, nombre, firmo: false, firmadoAt: null };
    }

    // Voto de la figura (oficiales + DTs; no se imprime en la planilla)
    let votos = ((sheet.votos_figura ?? []) as VotoFigura[]).filter((v) =>
      VOTANTES.includes(v.votante)
    );
    if (input.votoJugadorId && (VOTANTES as string[]).includes(input.rol)) {
      votos = registrarVoto(votos, input.rol as VotanteFigura, input.votoJugadorId);
    }

    const { error } = await supabase
      .from("match_sheets")
      .update({ firmas, votos_figura: votos })
      .eq("id", sheet.id);
    if (error) return { error: "No se pudo registrar la firma." };

    revalidarVivo(matchId);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

/**
 * Cierre premium de la planilla: exige la firma del principal, calcula
 * la figura del partido, guarda observaciones y la deja lista para la
 * aprobación de la federación. Finaliza el partido si sigue en juego.
 */
export async function cerrarPlanillaPremium(
  matchId: string,
  input: { observaciones: string }
): Promise<{ ok?: boolean; figuraNombre?: string | null; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    const { data: match } = await supabase
      .from("matches")
      .select("referee_id, live_status")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    const permisos = await permisosDePartido(supabase, user.id, role, matchId, match.referee_id);
    if (!permisos.puedeCerrar) {
      return { error: "Solo el árbitro principal cierra la planilla." };
    }

    const { data: sheet } = await supabase
      .from("match_sheets")
      .select("id, firmas, votos_figura")
      .eq("match_id", matchId)
      .maybeSingle();
    if (!sheet) return { error: "No hay planilla para cerrar." };

    const firmas = (sheet.firmas ?? {}) as MapaFirmas;
    if (!firmas.principal?.firmo) {
      return { error: "Falta tu firma: es la única obligatoria para cerrar." };
    }

    // Figura del partido (empate sin principal → queda sin definir)
    const votos = (sheet.votos_figura ?? []) as VotoFigura[];
    const ganador = ganadorFigura(votos);

    // Si todavía está en juego, lo finaliza (calcula marcador y avisa)
    if (match.live_status !== "finalizado") {
      const fin = await finalizarPartido(matchId);
      if (!fin.ok) return { error: fin.error };
    }

    const observaciones = input.observaciones.trim().slice(0, 2000);
    const ahora = new Date().toISOString();
    const { error } = await supabase
      .from("match_sheets")
      .update({
        observaciones,
        cerrada_por: user.id,
        cerrada_at: ahora,
      })
      .eq("id", sheet.id);
    if (error) return { error: "No se pudo cerrar la planilla." };

    let figuraNombre: string | null = null;
    if (ganador) {
      await supabase
        .from("matches")
        .update({ figura_player_id: ganador.jugadorId })
        .eq("id", matchId);
      const { data: fig } = await supabase
        .from("players")
        .select("first_name, last_name")
        .eq("id", ganador.jugadorId)
        .maybeSingle();
      if (fig) figuraNombre = `${fig.first_name} ${fig.last_name}`;
    }

    revalidarVivo(matchId);
    return { ok: true, figuraNombre };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

// ---------- Multi-oficial (2do árbitro + planillero de mesa) ----------

/** La federación designa oficiales (directa) o les propone (propuesta). */
export async function designarOficial(
  matchId: string,
  userId: string,
  rol: "segundo_arbitro" | "planillero",
  modo: "directa" | "propuesta"
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user, role } = await obtenerContexto();
    if (role !== "admin") return { error: "Solo la federación designa oficiales." };

    const { data: perfil } = await supabase
      .from("profiles")
      .select("id, role, full_name")
      .eq("id", userId)
      .single();
    if (!perfil || !["arbitro", "arbitro_asistente"].includes(perfil.role as string)) {
      return { error: "El usuario elegido no es árbitro." };
    }

    const { data: match } = await supabase
      .from("matches")
      .select("referee_id")
      .eq("id", matchId)
      .single();
    if (!match) return { error: "No se encontró el partido." };
    if (match.referee_id === userId) {
      return { error: "Ese árbitro ya es el principal del partido." };
    }

    // Un rol, una persona por partido
    const { data: existente } = await supabase
      .from("match_officials")
      .select("id")
      .eq("match_id", matchId)
      .eq("rol", rol)
      .neq("designacion_estado", "rechazada")
      .maybeSingle();
    if (existente) {
      return {
        error: `Ya hay un ${rol === "segundo_arbitro" ? "2do árbitro" : "planillero"} designado. Quitá ese primero.`,
      };
    }

    const { error } = await supabase.from("match_officials").insert({
      match_id: matchId,
      user_id: userId,
      rol,
      designacion_modo: modo,
      designacion_estado: modo === "directa" ? "aceptada" : "pendiente",
      propuesto_por: user.id,
      respondido_at: modo === "directa" ? new Date().toISOString() : null,
    });
    if (error) return { error: "No se pudo designar el oficial." };

    if (modo === "propuesta") {
      await notificarArbitro(
        userId,
        `📋 La liga te propuso como ${rol === "segundo_arbitro" ? "2do árbitro" : "planillero de mesa"} de un partido. Entrá a Designaciones para aceptar o rechazar.`,
        user.id
      );
    }

    revalidarVivo(matchId);
    revalidatePath("/admin/designaciones");
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

export async function quitarOficial(oficialId: string): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, role } = await obtenerContexto();
    if (role !== "admin") return { error: "Solo la federación quita oficiales." };
    const { data: oficial } = await supabase
      .from("match_officials")
      .select("match_id")
      .eq("id", oficialId)
      .single();
    if (!oficial) return { error: "No se encontró la designación." };
    const { error } = await supabase.from("match_officials").delete().eq("id", oficialId);
    if (error) return { error: "No se pudo quitar el oficial." };
    revalidarVivo(oficial.match_id as string);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

/** El oficial acepta o rechaza la propuesta que le hizo la liga. */
export async function responderDesignacionOficial(
  oficialId: string,
  aceptar: boolean
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const { supabase, user } = await obtenerContexto();
    const { data: oficial } = await supabase
      .from("match_officials")
      .select("id, user_id, match_id, designacion_modo, designacion_estado")
      .eq("id", oficialId)
      .single();
    if (!oficial) return { error: "No se encontró la propuesta." };
    if (oficial.user_id !== user.id) return { error: "Esta propuesta no es tuya." };
    if (oficial.designacion_estado !== "pendiente") {
      return { error: "Esta propuesta ya fue respondida." };
    }

    const { error } = await supabase
      .from("match_officials")
      .update({
        designacion_estado: aceptar ? "aceptada" : "rechazada",
        respondido_at: new Date().toISOString(),
      })
      .eq("id", oficialId);
    if (error) return { error: "No se pudo responder la propuesta." };

    revalidarVivo(oficial.match_id as string);
    revalidatePath("/arbitro/designaciones");
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

/** Lista de árbitros del colegio para designar como oficiales. */
export async function listarArbitrosParaOficiales(): Promise<{
  data?: { id: string; nombre: string }[];
  error?: string;
}> {
  try {
    const { supabase, role } = await obtenerContexto();
    if (role !== "admin") return { error: "Solo la federación ve el colegio." };
    const { data } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("role", ["arbitro", "arbitro_asistente"])
      .order("full_name", { ascending: true });
    return {
      data: (data ?? []).map((p) => ({
        id: p.id as string,
        nombre: (p.full_name ?? "Sin nombre") as string,
      })),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

// ---------- Transmisión pública ----------

export type OrigenPuntoTransmision =
  | "saque_ace"
  | "bloqueo"
  | "remate"
  | "de_juego"
  | "error_rival";

export interface SetPublicoTransmision {
  numero: number;
  home: number;
  away: number;
  finalizado: boolean;
}

export interface EventoPublicoTransmision {
  id: string;
  tipo: string;
  minuto: number | null;
  tiempo: "PT" | "ST" | null;
  minutoTotal: number | null;
  teamId: string;
  jugador: string | null;
  jugadorFotoUrl: string | null;
  jugadorNumero: number | null;
  relacionado: string | null;
  asistente: string | null;
  setNumber: number | null;
  origenPunto: OrigenPuntoTransmision | null;
  createdAt: string;
}

export interface ConvocadoPublicoTransmision {
  playerId: string;
  nombre: string;
  teamId: string;
  esTitular: boolean;
  esLibero?: boolean;
  esCapitan?: boolean;
  numero: number | null;
  fotoUrl?: string | null;
  puntos?: number;
}

export interface JugadorPlantelTransmision {
  id: string;
  nombre: string;
  numero: number | null;
  fotoUrl: string | null;
  esTitular: boolean;
  esLibero: boolean;
  esCapitan: boolean;
  puntos: number;
}

export interface SponsorTransmision {
  id: string;
  nombre: string;
  logoUrl?: string | null;
  webUrl?: string | null;
  categoria?: string;
}

export interface DatosTransmisionPublica {
  partido: {
    id: string;
    estado: string;
    liveStatus: FaseReloj;
    esVoley: boolean;
    homeTeamId: string;
    awayTeamId: string;
    relojCorriendo: boolean;
    relojIniciadoAt: string | null;
    relojSegundosBase: number;
    duracionTiempoMin: number;
    duracionEntretiempoMin: number;
    homeScore: number | null;
    awayScore: number | null;
    setsLocal: number;
    setsVisitante: number;
    formatoSets: 3 | 5;
    setActual: number;
    saqueTeamId: string | null;
    saqueLado: "home" | "away" | null;
    scheduledAt: string | null;
    colorLocal: string | null;
    colorLocalSecundario: string | null;
    colorVisitante: string | null;
    colorVisitanteSecundario: string | null;
    local: string;
    visitante: string;
    categoria: string | null;
    torneo: string | null;
    cancha: string | null;
    arbitroPrincipal: string | null;
    oficiales: { rol: string; nombre: string }[];
    motivoEstado: string | null;
  };
  sets: SetPublicoTransmision[];
  eventos: EventoPublicoTransmision[];
  convocados: ConvocadoPublicoTransmision[];
  plantelLocal: JugadorPlantelTransmision[];
  plantelVisitante: JugadorPlantelTransmision[];
  sponsors: SponsorTransmision[];
  figura: string | null;
}

export type DatosTransmision = DatosTransmisionPublica;

const LIVE_STATUS_ACTIVOS = new Set([
  "pre_partido",
  "primer_tiempo",
  "entretiempo",
  "segundo_tiempo",
  "en_curso",
]);

const TIPOS_PUNTO_VOLEY = new Set([
  "punto_saque",
  "punto_bloqueo",
  "punto_remate",
  "punto_juego",
  "punto_error_rival",
]);

const MAPA_ORIGEN_A_TIPO_PUBLICO: Record<string, string> = {
  saque_ace: "punto_saque",
  bloqueo: "punto_bloqueo",
  remate: "punto_remate",
  de_juego: "punto_juego",
  error_rival: "punto_error_rival",
};

const MAPA_TIPO_A_ORIGEN_PUBLICO: Record<string, OrigenPuntoTransmision> = {
  punto_saque: "saque_ace",
  punto_bloqueo: "bloqueo",
  punto_remate: "remate",
  punto_juego: "de_juego",
  punto_error_rival: "error_rival",
};

const ORIGENES_PUNTO_CONTABLE_JUGADOR = new Set<OrigenPuntoTransmision>([
  "saque_ace",
  "bloqueo",
  "remate",
  "de_juego",
]);

const ETIQUETA_TIER_SPONSOR: Record<string, string> = {
  main: "Sponsor Principal",
  platino: "Platino",
  oro: "Oro",
  plata: "Plata",
  bronce: "Bronce",
  partner: "Partner Oficial",
};

const SPONSORS_DEFAULT_FVF: SponsorTransmision[] = [
  {
    id: "fvf-oficial",
    nombre: "Federación de Voleibol Fueguina",
    logoUrl: "/logo-fvf.png",
    webUrl: null,
    categoria: "Organiza",
  },
  {
    id: "tdf-deporte",
    nombre: "Tierra del Fuego Deporte",
    logoUrl: null,
    webUrl: null,
    categoria: "Acompaña",
  },
  {
    id: "fvf-ciudades",
    nombre: "Ushuaia · Tolhuin · Río Grande",
    logoUrl: null,
    webUrl: null,
    categoria: "Vóley Provincial",
  },
];

function normalizarOrigenPunto(
  origen: unknown,
  tipo: string
): OrigenPuntoTransmision | null {
  if (
    origen === "saque_ace" ||
    origen === "bloqueo" ||
    origen === "remate" ||
    origen === "de_juego" ||
    origen === "error_rival"
  ) {
    return origen;
  }
  return MAPA_TIPO_A_ORIGEN_PUBLICO[tipo] ?? null;
}

function resolverFotoJugadorPublica(fotoPath: string | null | undefined): string | null {
  if (!fotoPath) return null;
  const limpio = fotoPath.trim();
  if (!limpio) return null;
  if (/^https?:\/\//i.test(limpio)) return limpio;
  const supabaseBase = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
  if (!supabaseBase) return null;
  return `${supabaseBase}/storage/v1/object/public/fotos-jugadores/${limpio.replace(/^\/+/, "")}`;
}

function fechaDiaUshuaia(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Ushuaia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function esObjetoRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function extraerSetsDesdeSheetData(sheetData: unknown): SetPublicoTransmision[] {
  if (!esObjetoRecord(sheetData) || !Array.isArray(sheetData.sets)) return [];
  const lista: SetPublicoTransmision[] = [];
  for (const item of sheetData.sets) {
    if (!esObjetoRecord(item)) continue;
    const numero = Number(item.numero ?? 0);
    if (!Number.isFinite(numero) || numero < 1 || numero > 5) continue;
    lista.push({
      numero,
      home: Math.max(0, Number(item.home ?? 0) || 0),
      away: Math.max(0, Number(item.away ?? 0) || 0),
      finalizado: Boolean(item.finalizado),
    });
  }
  return lista.sort((a, b) => a.numero - b.numero);
}

function combinarSetsPublicos(
  dbSets: SetPublicoTransmision[],
  sheetData: unknown
): SetPublicoTransmision[] {
  if (dbSets.length > 0) {
    return [...dbSets].sort((a, b) => a.numero - b.numero);
  }
  return extraerSetsDesdeSheetData(sheetData);
}

function extraerColoresEquipo(
  sheetData: unknown,
  colorLocalDb: string | null | undefined,
  colorVisitanteDb: string | null | undefined
): {
  colorLocal: string | null;
  colorLocalSecundario: string | null;
  colorVisitante: string | null;
  colorVisitanteSecundario: string | null;
} {
  const tc = esObjetoRecord(sheetData) && esObjetoRecord(sheetData.teamColors)
    ? sheetData.teamColors
    : null;
  const homeArr = tc && Array.isArray(tc.home) ? tc.home : null;
  const awayArr = tc && Array.isArray(tc.away) ? tc.away : null;

  const strHex = (v: unknown): string | null =>
    typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : null;

  return {
    colorLocal: strHex(colorLocalDb) ?? strHex(homeArr?.[0]) ?? null,
    colorLocalSecundario: strHex(homeArr?.[1]) ?? null,
    colorVisitante: strHex(colorVisitanteDb) ?? strHex(awayArr?.[0]) ?? null,
    colorVisitanteSecundario: strHex(awayArr?.[1]) ?? null,
  };
}

function esPartidoFinalizado(status: string | null, liveStatus: string | null): boolean {
  return (
    status === "jugado" ||
    status === "wo" ||
    status === "suspendido" ||
    liveStatus === "finalizado"
  );
}

function esPartidoEnVivoActivo(params: {
  status: string | null;
  liveStatus: string | null;
  enVivoDesde: string | null;
  homeScore: number | null;
  awayScore: number | null;
  sets: SetPublicoTransmision[];
  tieneEventos: boolean;
}): boolean {
  if (esPartidoFinalizado(params.status, params.liveStatus)) return false;
  if (params.liveStatus && LIVE_STATUS_ACTIVOS.has(params.liveStatus)) return true;
  if (params.status === "en_curso") return true;
  if (params.enVivoDesde) return true;
  if (params.tieneEventos) return true;
  if (params.sets.some((s) => s.home > 0 || s.away > 0 || s.finalizado)) return true;
  // Compatibilidad con partidos ya iniciados antes de sincronizar live_status:
  // si tienen fila en match_sets y marcador inicializado (0-0 en vez de null).
  if (params.sets.length > 0 && params.homeScore !== null && params.awayScore !== null) {
    return true;
  }
  return false;
}

function calcularResumenVoley(
  sets: SetPublicoTransmision[],
  homeScoreDb: number | null,
  awayScoreDb: number | null,
  status: string | null,
  setActualDb: number | null
): {
  setsLocal: number;
  setsVisitante: number;
  setActual: number;
  puntosLocal: number;
  puntosVisitante: number;
} {
  const ganadosL = sets.filter((s) => s.finalizado && s.home > s.away).length;
  const ganadosV = sets.filter((s) => s.finalizado && s.away > s.home).length;
  const setsLocal =
    sets.length > 0 && status !== "wo" ? ganadosL : (homeScoreDb ?? 0);
  const setsVisitante =
    sets.length > 0 && status !== "wo" ? ganadosV : (awayScoreDb ?? 0);

  const setActivo = sets.find((s) => !s.finalizado) ?? sets[sets.length - 1] ?? null;
  const setActual = setActivo?.numero ?? (setActualDb && setActualDb >= 1 ? setActualDb : 1);
  return {
    setsLocal,
    setsVisitante,
    setActual,
    puntosLocal: setActivo?.home ?? 0,
    puntosVisitante: setActivo?.away ?? 0,
  };
}

/**
 * Datos públicos del partido en vivo / finalizado.
 * Consulta directa con `createLfsAdminClient()` seleccionando únicamente campos públicos
 * (soporta Voleibol FVF completo: sets, parciales, saque, colores y eventos sin exponer
 * nunca `error_player_id` ni `error_team_id`).
 */
export async function obtenerTransmision(matchId: string): Promise<{
  data?: DatosTransmisionPublica | null;
  error?: string;
}> {
  try {
    const admin = createLfsAdminClient();

    type MatchPublicRow = {
      id: string;
      competition_id: string;
      home_team_id: string;
      away_team_id: string;
      venue_id: string | null;
      referee_id: string | null;
      status: string;
      live_status: string | null;
      reloj_corriendo: boolean | null;
      reloj_iniciado_at: string | null;
      reloj_segundos_base: number | null;
      duracion_tiempo_min: number | null;
      duracion_entretiempo_min: number | null;
      home_score: number | null;
      away_score: number | null;
      scheduled_at: string | null;
      color_local: string | null;
      color_visitante: string | null;
      figura_player_id: string | null;
      motivo_estado: string | null;
      en_vivo_desde?: string | null;
      formato_sets?: number | null;
      set_actual?: number | null;
      saque_team_id?: string | null;
      sheet_data?: unknown;
    };

    let match: MatchPublicRow | null = null;
    const { data: matchFull, error: errFull } = await admin
      .from("matches")
      .select(
        `id, competition_id, home_team_id, away_team_id, venue_id, referee_id,
         status, live_status, reloj_corriendo, reloj_iniciado_at, reloj_segundos_base,
         duracion_tiempo_min, duracion_entretiempo_min, home_score, away_score,
         scheduled_at, color_local, color_visitante, figura_player_id, motivo_estado,
         en_vivo_desde, formato_sets, set_actual, saque_team_id, sheet_data`
      )
      .eq("id", matchId)
      .maybeSingle();

    if (!errFull && matchFull) {
      match = matchFull as unknown as MatchPublicRow;
    } else {
      const { data: matchBase, error: errBase } = await admin
        .from("matches")
        .select(
          `id, competition_id, home_team_id, away_team_id, venue_id, referee_id,
           status, live_status, reloj_corriendo, reloj_iniciado_at, reloj_segundos_base,
           duracion_tiempo_min, duracion_entretiempo_min, home_score, away_score,
           scheduled_at, color_local, color_visitante, figura_player_id, motivo_estado,
           en_vivo_desde`
        )
        .eq("id", matchId)
        .maybeSingle();
      if (errBase) return { error: "No se pudo cargar la transmisión." };
      match = (matchBase as unknown as MatchPublicRow | null) ?? null;
    }

    if (!match) return { data: null };

    // Cargar sets normalizados (silencioso si la tabla no existe aún)
    let dbSets: SetPublicoTransmision[] = [];
    try {
      const { data: rawSets } = await admin
        .from("match_sets")
        .select("set_number, home_points, away_points, finalizado")
        .eq("match_id", matchId)
        .order("set_number", { ascending: true });
      dbSets = (rawSets ?? []).map((s) => ({
        numero: Number(s.set_number),
        home: Number(s.home_points ?? 0),
        away: Number(s.away_points ?? 0),
        finalizado: Boolean(s.finalizado),
      }));
    } catch {
      dbSets = [];
    }

    const sets = combinarSetsPublicos(dbSets, match.sheet_data);

    // Cargar eventos públicos (SIN error_player_id ni error_team_id por privacidad estricta)
    type RawEventPublic = {
      id: string;
      tipo: string;
      minuto: number | null;
      tiempo: "PT" | "ST" | null;
      minuto_total: number | null;
      team_id: string;
      player_id: string | null;
      jugador_relacionado_id: string | null;
      asistente_id: string | null;
      set_number?: number | null;
      origen_punto?: string | null;
      created_at: string;
    };

    let rawEvents: RawEventPublic[] = [];
    const { data: evFull, error: errEvFull } = await admin
      .from("match_events")
      .select(
        "id, tipo, minuto, tiempo, minuto_total, team_id, player_id, jugador_relacionado_id, asistente_id, set_number, origen_punto, created_at"
      )
      .eq("match_id", matchId)
      .order("created_at", { ascending: true });

    if (!errEvFull && evFull) {
      rawEvents = evFull as unknown as RawEventPublic[];
    } else {
      const { data: evBase } = await admin
        .from("match_events")
        .select(
          "id, tipo, minuto, tiempo, minuto_total, team_id, player_id, jugador_relacionado_id, asistente_id, created_at"
        )
        .eq("match_id", matchId)
        .order("created_at", { ascending: true });
      rawEvents = (evBase ?? []) as unknown as RawEventPublic[];
    }

    const finalizado = esPartidoFinalizado(match.status, match.live_status);
    const activoEnVivo = esPartidoEnVivoActivo({
      status: match.status,
      liveStatus: match.live_status,
      enVivoDesde: match.en_vivo_desde ?? null,
      homeScore: match.home_score,
      awayScore: match.away_score,
      sets,
      tieneEventos: rawEvents.length > 0,
    });

    // No exponer partidos programados que todavía no arrancaron
    if (!finalizado && !activoEnVivo) {
      return { data: null };
    }

    const cargarSponsors = async (): Promise<SponsorTransmision[]> => {
      try {
        const { data: sponsorsDb, error: errSponsors } = await admin
          .from("sponsors")
          .select("id, name, logo_url, website_url, tier, active, order_index")
          .eq("active", true)
          .order("order_index", { ascending: true })
          .order("created_at", { ascending: false })
          .limit(12);

        if (!errSponsors && Array.isArray(sponsorsDb) && sponsorsDb.length > 0) {
          return sponsorsDb.map((s) => ({
            id: String(s.id),
            nombre: String(s.name ?? "Sponsor Oficial").trim() || "Sponsor Oficial",
            logoUrl:
              typeof s.logo_url === "string" && s.logo_url.trim()
                ? s.logo_url.trim()
                : null,
            webUrl:
              typeof s.website_url === "string" && s.website_url.trim()
                ? s.website_url.trim()
                : null,
            categoria:
              typeof s.tier === "string"
                ? (ETIQUETA_TIER_SPONSOR[s.tier] ?? s.tier)
                : undefined,
          }));
        }
      } catch {
        // Fallback seguro si la tabla sponsors no existe o no está disponible
      }
      return SPONSORS_DEFAULT_FVF;
    };

    const [
      { data: equipos },
      { data: torneo },
      { data: cancha },
      { data: arbitro },
      { data: oficialesRaw },
      { data: sheet },
      { data: figuraRow },
      sponsors,
    ] = await Promise.all([
      admin
        .from("teams")
        .select("id, name")
        .in("id", [match.home_team_id, match.away_team_id]),
      admin
        .from("competitions")
        .select("id, name, category_id, formato_sets")
        .eq("id", match.competition_id)
        .maybeSingle(),
      match.venue_id
        ? admin.from("venues").select("name").eq("id", match.venue_id).maybeSingle()
        : Promise.resolve({ data: null }),
      match.referee_id
        ? admin.from("profiles").select("full_name").eq("id", match.referee_id).maybeSingle()
        : Promise.resolve({ data: null }),
      admin
        .from("match_officials")
        .select("user_id, rol")
        .eq("match_id", matchId)
        .eq("designacion_estado", "aceptada"),
      admin
        .from("match_sheets")
        .select("id, cuerpo_tecnico, capitan_local_id, capitan_visitante_id")
        .eq("match_id", matchId)
        .maybeSingle(),
      match.figura_player_id
        ? admin
            .from("players")
            .select("first_name, last_name")
            .eq("id", match.figura_player_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      cargarSponsors(),
    ]);

    const { data: categoria } = torneo?.category_id
      ? await admin.from("categories").select("name").eq("id", torneo.category_id).maybeSingle()
      : { data: null };

    const oficialUserIds = (oficialesRaw ?? []).map((o) => o.user_id as string);
    const { data: perfilesOficiales } = oficialUserIds.length
      ? await admin.from("profiles").select("id, full_name").in("id", oficialUserIds)
      : { data: [] };
    const nombreOficial = new Map(
      (perfilesOficiales ?? []).map((p) => [p.id as string, (p.full_name ?? "") as string])
    );

    const oficiales: { rol: string; nombre: string }[] = (oficialesRaw ?? [])
      .map((o) => ({
        rol: o.rol as string,
        nombre: nombreOficial.get(o.user_id as string) ?? "",
      }))
      .filter((o) => Boolean(o.nombre));

    // Completar cuerpo arbitral con sheet_data.staffArbitral si falta
    const sheetDataObj = esObjetoRecord(match.sheet_data) ? match.sheet_data : {};
    const staffArbitral = esObjetoRecord(sheetDataObj.staffArbitral)
      ? sheetDataObj.staffArbitral
      : {};
    const ct = esObjetoRecord(sheet?.cuerpo_tecnico) ? sheet.cuerpo_tecnico : {};

    const arbitroPrincipal =
      (typeof staffArbitral.arbitroPrincipalNombre === "string" &&
      staffArbitral.arbitroPrincipalNombre.trim()
        ? staffArbitral.arbitroPrincipalNombre.trim()
        : null) ??
      (arbitro?.full_name as string | null) ??
      (typeof ct.arbitro_principal_nombre === "string" && ct.arbitro_principal_nombre.trim()
        ? ct.arbitro_principal_nombre.trim()
        : null);

    const segundoNombre =
      typeof staffArbitral.segundoArbitroNombre === "string" &&
      staffArbitral.segundoArbitroNombre.trim()
        ? staffArbitral.segundoArbitroNombre.trim()
        : typeof ct.segundo_arbitro === "string" && ct.segundo_arbitro.trim()
          ? ct.segundo_arbitro.trim()
          : null;
    if (segundoNombre && !oficiales.some((o) => o.rol === "segundo_arbitro")) {
      oficiales.push({ rol: "segundo_arbitro", nombre: segundoNombre });
    }

    const planilleroNombre =
      typeof staffArbitral.planilleroNombre === "string" &&
      staffArbitral.planilleroNombre.trim()
        ? staffArbitral.planilleroNombre.trim()
        : typeof ct.planillero_nombre === "string" && ct.planillero_nombre.trim()
          ? ct.planillero_nombre.trim()
          : null;
    if (planilleroNombre && !oficiales.some((o) => o.rol === "planillero")) {
      oficiales.push({ rol: "planillero", nombre: planilleroNombre });
    }

    // Extraer metadatos en vivo de planteles desde sheet_data (titulares en cancha, líberos, capitanes, dorsales)
    type MetaSheetJugador = {
      teamId: string;
      nombre: string | null;
      numero: number | null;
      esLibero: boolean;
      esCapitan: boolean;
    };
    const metaSheetJugador = new Map<string, MetaSheetJugador>();
    const enCanchaHomeIds = new Set<string>();
    const enCanchaAwayIds = new Set<string>();

    const registrarListaSheet = (
      lista: unknown,
      teamId: string,
      enCanchaSet?: Set<string>
    ) => {
      if (!Array.isArray(lista)) return;
      for (const item of lista) {
        if (!esObjetoRecord(item)) continue;
        const pid = typeof item.id === "string" ? item.id.trim() : "";
        if (!pid) continue;
        if (enCanchaSet) enCanchaSet.add(pid);
        const previo = metaSheetJugador.get(pid);
        const numeroRaw =
          typeof item.numero === "number" && Number.isFinite(item.numero)
            ? item.numero
            : null;
        const nombreRaw =
          typeof item.nombre === "string" && item.nombre.trim()
            ? item.nombre.trim()
            : null;
        metaSheetJugador.set(pid, {
          teamId,
          nombre: nombreRaw ?? previo?.nombre ?? null,
          numero: numeroRaw ?? previo?.numero ?? null,
          esLibero: Boolean(item.esLibero) || Boolean(previo?.esLibero),
          esCapitan: Boolean(item.esCapitan) || Boolean(previo?.esCapitan),
        });
      }
    };

    registrarListaSheet(sheetDataObj.posHome, match.home_team_id, enCanchaHomeIds);
    registrarListaSheet(sheetDataObj.benchHome, match.home_team_id);
    registrarListaSheet(sheetDataObj.posAway, match.away_team_id, enCanchaAwayIds);
    registrarListaSheet(sheetDataObj.benchAway, match.away_team_id);

    // Convocados públicos (match_sheet_players)
    type ConvRow = {
      player_id: string;
      team_id: string;
      es_titular: boolean | null;
      numero_camiseta: number | null;
      es_libero?: boolean | null;
    };
    let convRaw: ConvRow[] = [];

    if (sheet?.id) {
      const { data: convFull, error: errConvFull } = await admin
        .from("match_sheet_players")
        .select("player_id, team_id, es_titular, numero_camiseta, es_libero")
        .eq("sheet_id", sheet.id);
      if (!errConvFull && convFull) {
        convRaw = convFull as unknown as ConvRow[];
      } else {
        const { data: convBase } = await admin
          .from("match_sheet_players")
          .select("player_id, team_id, es_titular, numero_camiseta")
          .eq("sheet_id", sheet.id);
        convRaw = (convBase ?? []) as unknown as ConvRow[];
      }
    }

    // Fallback de eventos desde sheet_data.pointEvents si match_events está vacío
    const pointEventsFallback =
      rawEvents.length === 0 && Array.isArray(sheetDataObj.pointEvents)
        ? (sheetDataObj.pointEvents as Array<Record<string, unknown>>)
        : [];

    // Reunir todos los playerIds necesarios (convocados, sheet_data y eventos públicos no error_rival)
    const idsJugadores = new Set<string>();
    for (const c of convRaw) {
      if (c.player_id) idsJugadores.add(c.player_id);
    }
    for (const pid of metaSheetJugador.keys()) {
      idsJugadores.add(pid);
    }
    for (const e of rawEvents) {
      const origenNorm = normalizarOrigenPunto(e.origen_punto, e.tipo);
      const esErrorRival = e.tipo === "punto_error_rival" || origenNorm === "error_rival";
      if (esErrorRival) continue;
      if (e.player_id) idsJugadores.add(e.player_id);
      if (e.jugador_relacionado_id) idsJugadores.add(e.jugador_relacionado_id);
      if (e.asistente_id) idsJugadores.add(e.asistente_id);
    }
    for (const item of pointEventsFallback) {
      if (item.origen === "error_rival") continue;
      const pid = typeof item.scorerPlayerId === "string" ? item.scorerPlayerId : null;
      if (pid) idsJugadores.add(pid);
    }

    const nombreJugador = new Map<string, string>();
    const fotoJugador = new Map<string, string | null>();
    const numeroDesdePlayers = new Map<string, number | null>();

    type PlayerPublicRow = {
      id: string;
      first_name: string | null;
      last_name: string | null;
      foto_path?: string | null;
      numero_camiseta?: number | null;
      team_id?: string | null;
    };

    const registrarJugadorDb = (p: PlayerPublicRow) => {
      const nombre = `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim();
      if (nombre) nombreJugador.set(p.id, nombre);
      fotoJugador.set(p.id, resolverFotoJugadorPublica(p.foto_path));
      if (typeof p.numero_camiseta === "number" && Number.isFinite(p.numero_camiseta)) {
        numeroDesdePlayers.set(p.id, p.numero_camiseta);
      }
    };

    if (idsJugadores.size > 0) {
      const idsArr = [...idsJugadores];
      const { data: jugadoresFull, error: errJugFull } = await admin
        .from("players")
        .select("id, first_name, last_name, foto_path, numero_camiseta")
        .in("id", idsArr);
      if (!errJugFull && jugadoresFull) {
        for (const p of jugadoresFull as unknown as PlayerPublicRow[]) {
          registrarJugadorDb(p);
        }
      } else {
        const { data: jugadoresBase } = await admin
          .from("players")
          .select("id, first_name, last_name, foto_path")
          .in("id", idsArr);
        for (const p of (jugadoresBase ?? []) as unknown as PlayerPublicRow[]) {
          registrarJugadorDb(p);
        }
      }
    }

    // Si algún equipo no tiene jugadores en match_sheet_players ni en sheet_data, cargar plantel base desde players
    const equiposSinConvocados: string[] = [];
    for (const tid of [match.home_team_id, match.away_team_id]) {
      const tieneConv = convRaw.some((c) => c.team_id === tid);
      const tieneSheet = [...metaSheetJugador.values()].some((m) => m.teamId === tid);
      if (!tieneConv && !tieneSheet) equiposSinConvocados.push(tid);
    }

    const jugadoresFallbackEquipo: Array<{ playerId: string; teamId: string }> = [];
    if (equiposSinConvocados.length > 0) {
      const { data: fbFull, error: errFbFull } = await admin
        .from("players")
        .select("id, first_name, last_name, foto_path, numero_camiseta, team_id")
        .in("team_id", equiposSinConvocados);
      const fbRows =
        !errFbFull && fbFull
          ? (fbFull as unknown as PlayerPublicRow[])
          : (((
              await admin
                .from("players")
                .select("id, first_name, last_name, foto_path, team_id")
                .in("team_id", equiposSinConvocados)
            ).data ?? []) as unknown as PlayerPublicRow[]);
      for (const p of fbRows) {
        if (!p.team_id) continue;
        registrarJugadorDb(p);
        jugadoresFallbackEquipo.push({ playerId: p.id, teamId: p.team_id });
      }
    }

    // Mapa unificado de dorsales (prioridad: match_sheet_players > sheet_data > players)
    const numeroJugador = new Map<string, number | null>();
    for (const [pid, num] of numeroDesdePlayers.entries()) {
      numeroJugador.set(pid, num);
    }
    for (const [pid, meta] of metaSheetJugador.entries()) {
      if (meta.numero !== null) numeroJugador.set(pid, meta.numero);
    }
    for (const c of convRaw) {
      if (c.numero_camiseta !== null && c.numero_camiseta !== undefined) {
        numeroJugador.set(c.player_id, c.numero_camiseta);
      }
    }

    // Calcular puntos por jugador (solo saque/bloqueo/remate/juego; NUNCA error_rival)
    const puntosPorJugador = new Map<string, number>();
    const sumarPuntoJugador = (
      pid: string | null | undefined,
      origenPunto: OrigenPuntoTransmision | null
    ) => {
      if (!pid || !origenPunto) return;
      if (!ORIGENES_PUNTO_CONTABLE_JUGADOR.has(origenPunto)) return;
      puntosPorJugador.set(pid, (puntosPorJugador.get(pid) ?? 0) + 1);
    };

    const eventos: EventoPublicoTransmision[] =
      rawEvents.length > 0
        ? rawEvents.map((e) => {
            const origenPunto = normalizarOrigenPunto(e.origen_punto, e.tipo);
            const esErrorRival =
              e.tipo === "punto_error_rival" || origenPunto === "error_rival";
            if (!esErrorRival) {
              sumarPuntoJugador(e.player_id, origenPunto);
            }
            return {
              id: e.id,
              tipo: e.tipo,
              minuto: e.minuto ?? null,
              tiempo: e.tiempo ?? null,
              minutoTotal: e.minuto_total ?? null,
              teamId: e.team_id,
              // Privacidad pública: NUNCA revelar jugador, foto ni dorsal en error rival
              jugador:
                esErrorRival || !e.player_id
                  ? null
                  : (nombreJugador.get(e.player_id) ??
                      metaSheetJugador.get(e.player_id)?.nombre ??
                      null),
              jugadorFotoUrl:
                esErrorRival || !e.player_id
                  ? null
                  : (fotoJugador.get(e.player_id) ?? null),
              jugadorNumero:
                esErrorRival || !e.player_id
                  ? null
                  : (numeroJugador.get(e.player_id) ?? null),
              relacionado:
                esErrorRival || !e.jugador_relacionado_id
                  ? null
                  : (nombreJugador.get(e.jugador_relacionado_id) ?? null),
              asistente:
                esErrorRival || !e.asistente_id
                  ? null
                  : (nombreJugador.get(e.asistente_id) ?? null),
              setNumber: e.set_number ?? null,
              origenPunto,
              createdAt: e.created_at,
            };
          })
        : pointEventsFallback
            .filter((item) => typeof item.origen === "string" && typeof item.scoringTeamId === "string")
            .map((item, idx) => {
              const origenRaw = String(item.origen);
              const tipo = MAPA_ORIGEN_A_TIPO_PUBLICO[origenRaw] ?? "punto_juego";
              const origenPunto = normalizarOrigenPunto(origenRaw, tipo);
              const esErrorRival =
                origenRaw === "error_rival" || origenPunto === "error_rival";
              const scorerId =
                !esErrorRival && typeof item.scorerPlayerId === "string"
                  ? item.scorerPlayerId
                  : null;
              if (!esErrorRival) {
                sumarPuntoJugador(scorerId, origenPunto);
              }
              return {
                id: typeof item.id === "string" ? item.id : `pt-${idx}`,
                tipo,
                minuto: null,
                tiempo: null,
                minutoTotal: null,
                teamId: String(item.scoringTeamId),
                // Privacidad pública: NUNCA revelar jugador, foto ni dorsal en error rival
                jugador: scorerId
                  ? (nombreJugador.get(scorerId) ??
                      metaSheetJugador.get(scorerId)?.nombre ??
                      null)
                  : null,
                jugadorFotoUrl: scorerId ? (fotoJugador.get(scorerId) ?? null) : null,
                jugadorNumero: scorerId ? (numeroJugador.get(scorerId) ?? null) : null,
                relacionado: null,
                asistente: null,
                setNumber: typeof item.setNumber === "number" ? item.setNumber : 1,
                origenPunto,
                createdAt:
                  typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
              };
            });

    // Construir convocados, plantelLocal y plantelVisitante completos
    const capitanLocalId = (sheet?.capitan_local_id as string | null) ?? null;
    const capitanVisitanteId = (sheet?.capitan_visitante_id as string | null) ?? null;

    const convocadosPorId = new Map<string, ConvocadoPublicoTransmision>();
    const agregarJugadorPlantel = (params: {
      playerId: string;
      teamId: string;
      esTitularDb?: boolean;
      esLiberoDb?: boolean;
    }) => {
      if (convocadosPorId.has(params.playerId)) return;
      const meta = metaSheetJugador.get(params.playerId);
      const esLocal = params.teamId === match.home_team_id;
      const enCanchaSet = esLocal ? enCanchaHomeIds : enCanchaAwayIds;
      const capitanEquipoId = esLocal ? capitanLocalId : capitanVisitanteId;

      const esTitular =
        enCanchaSet.size > 0
          ? enCanchaSet.has(params.playerId)
          : Boolean(params.esTitularDb);
      const esLibero = Boolean(params.esLiberoDb) || Boolean(meta?.esLibero);
      const esCapitan = capitanEquipoId
        ? capitanEquipoId === params.playerId
        : Boolean(meta?.esCapitan);
      const numero = numeroJugador.get(params.playerId) ?? null;
      const fotoUrl = fotoJugador.get(params.playerId) ?? null;
      const puntos = puntosPorJugador.get(params.playerId) ?? 0;

      convocadosPorId.set(params.playerId, {
        playerId: params.playerId,
        nombre: nombreJugador.get(params.playerId) ?? meta?.nombre ?? "Jugador",
        teamId: params.teamId,
        esTitular,
        esLibero,
        esCapitan,
        numero,
        fotoUrl,
        puntos,
      });
    };

    for (const c of convRaw) {
      agregarJugadorPlantel({
        playerId: c.player_id,
        teamId: c.team_id,
        esTitularDb: Boolean(c.es_titular),
        esLiberoDb: Boolean(c.es_libero),
      });
    }
    for (const [pid, meta] of metaSheetJugador.entries()) {
      agregarJugadorPlantel({
        playerId: pid,
        teamId: meta.teamId,
        esLiberoDb: meta.esLibero,
      });
    }
    for (const fb of jugadoresFallbackEquipo) {
      agregarJugadorPlantel({
        playerId: fb.playerId,
        teamId: fb.teamId,
      });
    }

    const convocados: ConvocadoPublicoTransmision[] = [...convocadosPorId.values()].sort(
      (a, b) => (a.numero ?? 999) - (b.numero ?? 999)
    );

    const ordenarPlantel = (
      a: JugadorPlantelTransmision,
      b: JugadorPlantelTransmision
    ) => {
      if (a.esTitular !== b.esTitular) return a.esTitular ? -1 : 1;
      const diffNum = (a.numero ?? 999) - (b.numero ?? 999);
      if (diffNum !== 0) return diffNum;
      return a.nombre.localeCompare(b.nombre, "es");
    };

    const aJugadorPlantel = (c: ConvocadoPublicoTransmision): JugadorPlantelTransmision => ({
      id: c.playerId,
      nombre: c.nombre,
      numero: c.numero,
      fotoUrl: c.fotoUrl ?? null,
      esTitular: c.esTitular,
      esLibero: Boolean(c.esLibero),
      esCapitan: Boolean(c.esCapitan),
      puntos: c.puntos ?? 0,
    });

    const plantelLocal: JugadorPlantelTransmision[] = convocados
      .filter((c) => c.teamId === match.home_team_id)
      .map(aJugadorPlantel)
      .sort(ordenarPlantel);

    const plantelVisitante: JugadorPlantelTransmision[] = convocados
      .filter((c) => c.teamId === match.away_team_id)
      .map(aJugadorPlantel)
      .sort(ordenarPlantel);

    const localObj = (equipos ?? []).find((t) => t.id === match.home_team_id);
    const visitanteObj = (equipos ?? []).find((t) => t.id === match.away_team_id);

    const resumenVoley = calcularResumenVoley(
      sets,
      match.home_score,
      match.away_score,
      match.status,
      match.set_actual ?? null
    );

    const formatoRaw =
      match.formato_sets ??
      (typeof sheetDataObj.formatoSets === "number" ? sheetDataObj.formatoSets : null) ??
      (torneo?.formato_sets as number | null | undefined);
    const formatoSets: 3 | 5 = formatoRaw === 3 ? 3 : 5;

    // Determinar quién está al saque (DB → sheet_data → último punto anotado)
    let saqueTeamId: string | null = match.saque_team_id ?? null;
    if (!saqueTeamId) {
      if (sheetDataObj.servingTeam === "home") saqueTeamId = match.home_team_id;
      else if (sheetDataObj.servingTeam === "away") saqueTeamId = match.away_team_id;
    }
    if (!saqueTeamId && !finalizado) {
      for (let i = eventos.length - 1; i >= 0; i -= 1) {
        if (TIPOS_PUNTO_VOLEY.has(eventos[i].tipo)) {
          saqueTeamId = eventos[i].teamId;
          break;
        }
      }
    }
    const saqueLado: "home" | "away" | null =
      saqueTeamId === match.home_team_id
        ? "home"
        : saqueTeamId === match.away_team_id
          ? "away"
          : null;

    const colores = extraerColoresEquipo(
      match.sheet_data,
      match.color_local,
      match.color_visitante
    );

    const tieneEventosFutsal = eventos.some(
      (e) => e.tipo === "gol" || e.tipo === "gol_en_contra"
    );
    const tieneActividadVoley =
      sets.length > 0 ||
      eventos.some((e) => TIPOS_PUNTO_VOLEY.has(e.tipo)) ||
      match.formato_sets === 3 ||
      match.formato_sets === 5 ||
      esObjetoRecord(sheetDataObj.teamColors) ||
      Boolean(match.saque_team_id);
    const esVoley = tieneActividadVoley || !tieneEventosFutsal;

    const liveStatusEfectivo: FaseReloj = finalizado
      ? "finalizado"
      : match.live_status && match.live_status !== "sin_iniciar"
        ? (match.live_status as FaseReloj)
        : "primer_tiempo";

    return {
      data: {
        partido: {
          id: match.id,
          estado: match.status,
          liveStatus: liveStatusEfectivo,
          esVoley,
          homeTeamId: match.home_team_id,
          awayTeamId: match.away_team_id,
          relojCorriendo: Boolean(match.reloj_corriendo),
          relojIniciadoAt: match.reloj_iniciado_at ?? null,
          relojSegundosBase: match.reloj_segundos_base ?? 0,
          duracionTiempoMin: match.duracion_tiempo_min ?? 25,
          duracionEntretiempoMin: match.duracion_entretiempo_min ?? 10,
          homeScore: resumenVoley.setsLocal,
          awayScore: resumenVoley.setsVisitante,
          setsLocal: resumenVoley.setsLocal,
          setsVisitante: resumenVoley.setsVisitante,
          formatoSets,
          setActual: resumenVoley.setActual,
          saqueTeamId,
          saqueLado,
          scheduledAt: match.scheduled_at ?? null,
          colorLocal: colores.colorLocal,
          colorLocalSecundario: colores.colorLocalSecundario,
          colorVisitante: colores.colorVisitante,
          colorVisitanteSecundario: colores.colorVisitanteSecundario,
          local: (localObj?.name as string) ?? "Local",
          visitante: (visitanteObj?.name as string) ?? "Visitante",
          categoria: (categoria?.name as string | null) ?? null,
          torneo: (torneo?.name as string | null) ?? null,
          cancha: (cancha?.name as string | null) ?? null,
          arbitroPrincipal,
          oficiales,
          motivoEstado: match.motivo_estado ?? null,
        },
        sets,
        eventos,
        convocados,
        plantelLocal,
        plantelVisitante,
        sponsors,
        figura: figuraRow ? `${figuraRow.first_name} ${figuraRow.last_name}`.trim() : null,
      },
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

/**
 * En vivo + próximos de hoy + últimos resultados (para la Home y /en-vivo).
 * Consulta directa con `createLfsAdminClient()` solo con campos públicos,
 * detectando partidos de Voleibol activos por `live_status`, `status`,
 * `en_vivo_desde`, `match_sets` o `match_events`.
 */
export async function obtenerSeccionEnVivo(): Promise<{
  data?: {
    enVivo: Record<string, unknown>[];
    proximosHoy: Record<string, unknown>[];
    ultimosResultados: Record<string, unknown>[];
  };
  error?: string;
}> {
  try {
    const admin = createLfsAdminClient();

    type MatchResumenRow = {
      id: string;
      status: string;
      live_status: string | null;
      scheduled_at: string | null;
      home_score: number | null;
      away_score: number | null;
      home_team_id: string;
      away_team_id: string;
      competition_id: string;
      venue_id: string | null;
      referee_id: string | null;
      color_local: string | null;
      color_visitante: string | null;
      en_vivo_desde?: string | null;
      formato_sets?: number | null;
      set_actual?: number | null;
      saque_team_id?: string | null;
      sheet_data?: unknown;
    };

    let partidos: MatchResumenRow[] = [];
    const { data: fullRows, error: errFull } = await admin
      .from("matches")
      .select(
        `id, status, live_status, scheduled_at, home_score, away_score,
         home_team_id, away_team_id, competition_id, venue_id, referee_id,
         color_local, color_visitante, en_vivo_desde, formato_sets,
         set_actual, saque_team_id, sheet_data`
      )
      .order("scheduled_at", { ascending: false, nullsFirst: false })
      .limit(200);

    if (!errFull && fullRows) {
      partidos = fullRows as unknown as MatchResumenRow[];
    } else {
      const { data: baseRows, error: errBase } = await admin
        .from("matches")
        .select(
          `id, status, live_status, scheduled_at, home_score, away_score,
           home_team_id, away_team_id, competition_id, venue_id, referee_id,
           color_local, color_visitante, en_vivo_desde`
        )
        .order("scheduled_at", { ascending: false, nullsFirst: false })
        .limit(200);
      if (errBase) return { error: "No se pudo cargar la sección en vivo." };
      partidos = (baseRows ?? []) as unknown as MatchResumenRow[];
    }

    if (partidos.length === 0) {
      return { data: { enVivo: [], proximosHoy: [], ultimosResultados: [] } };
    }

    const noFinalizadosIds = partidos
      .filter((m) => !esPartidoFinalizado(m.status, m.live_status))
      .map((m) => m.id);
    const finalizadosRecientesIds = partidos
      .filter((m) => m.live_status === "finalizado" || m.status === "jugado" || m.status === "wo")
      .slice(0, 12)
      .map((m) => m.id);

    const idsParaSets = [...new Set([...noFinalizadosIds, ...finalizadosRecientesIds])];

    const setsPorMatch = new Map<string, SetPublicoTransmision[]>();
    if (idsParaSets.length > 0) {
      try {
        const { data: allSets } = await admin
          .from("match_sets")
          .select("match_id, set_number, home_points, away_points, finalizado")
          .in("match_id", idsParaSets)
          .order("set_number", { ascending: true });
        for (const s of allSets ?? []) {
          const mid = s.match_id as string;
          const lista = setsPorMatch.get(mid) ?? [];
          lista.push({
            numero: Number(s.set_number),
            home: Number(s.home_points ?? 0),
            away: Number(s.away_points ?? 0),
            finalizado: Boolean(s.finalizado),
          });
          setsPorMatch.set(mid, lista);
        }
      } catch {
        // fallback a sheet_data.sets
      }
    }

    // Detectar también partidos no finalizados que ya tienen eventos registrados en match_events
    const matchesConEventos = new Set<string>();
    const ultimoTeamEventoPorMatch = new Map<string, string>();
    if (noFinalizadosIds.length > 0) {
      const { data: evsActivos } = await admin
        .from("match_events")
        .select("match_id, team_id, tipo, created_at")
        .in("match_id", noFinalizadosIds)
        .order("created_at", { ascending: false })
        .limit(300);
      for (const e of evsActivos ?? []) {
        const mid = e.match_id as string;
        matchesConEventos.add(mid);
        if (!ultimoTeamEventoPorMatch.has(mid) && TIPOS_PUNTO_VOLEY.has(e.tipo as string)) {
          ultimoTeamEventoPorMatch.set(mid, e.team_id as string);
        }
      }
    }

    const hoyUshuaia = fechaDiaUshuaia(new Date());

    const enVivoRows: MatchResumenRow[] = [];
    const proximosHoyRows: MatchResumenRow[] = [];
    const ultimosRows: MatchResumenRow[] = [];

    for (const m of partidos) {
      const setsM = combinarSetsPublicos(setsPorMatch.get(m.id) ?? [], m.sheet_data);
      const finalizado = esPartidoFinalizado(m.status, m.live_status);
      const vivo = esPartidoEnVivoActivo({
        status: m.status,
        liveStatus: m.live_status,
        enVivoDesde: m.en_vivo_desde ?? null,
        homeScore: m.home_score,
        awayScore: m.away_score,
        sets: setsM,
        tieneEventos: matchesConEventos.has(m.id),
      });

      if (vivo) {
        enVivoRows.push(m);
      } else if (finalizado) {
        if (m.live_status === "finalizado" || m.status === "jugado" || m.status === "wo") {
          ultimosRows.push(m);
        }
      } else if (m.status === "programado" && m.scheduled_at) {
        if (fechaDiaUshuaia(m.scheduled_at) === hoyUshuaia) {
          proximosHoyRows.push(m);
        }
      }
    }

    enVivoRows.sort((a, b) =>
      (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? "")
    );
    proximosHoyRows.sort((a, b) =>
      (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? "")
    );
    const ultimosTop = ultimosRows.slice(0, 8);

    const relevantes = [...enVivoRows, ...proximosHoyRows, ...ultimosTop];
    if (relevantes.length === 0) {
      return { data: { enVivo: [], proximosHoy: [], ultimosResultados: [] } };
    }

    const teamIds = [
      ...new Set(relevantes.flatMap((m) => [m.home_team_id, m.away_team_id])),
    ];
    const compIds = [...new Set(relevantes.map((m) => m.competition_id))];
    const venueIds = [...new Set(relevantes.map((m) => m.venue_id).filter(Boolean) as string[])];
    const refIds = [...new Set(relevantes.map((m) => m.referee_id).filter(Boolean) as string[])];

    const [{ data: teams }, { data: comps }, { data: venues }, { data: refs }] =
      await Promise.all([
        teamIds.length
          ? admin.from("teams").select("id, name").in("id", teamIds)
          : Promise.resolve({ data: [] }),
        compIds.length
          ? admin.from("competitions").select("id, name, category_id, formato_sets").in("id", compIds)
          : Promise.resolve({ data: [] }),
        venueIds.length
          ? admin.from("venues").select("id, name").in("id", venueIds)
          : Promise.resolve({ data: [] }),
        refIds.length
          ? admin.from("profiles").select("id, full_name").in("id", refIds)
          : Promise.resolve({ data: [] }),
      ]);

    const catIds = [
      ...new Set(
        (comps ?? []).map((c) => c.category_id as string | null).filter(Boolean) as string[]
      ),
    ];
    const { data: cats } = catIds.length
      ? await admin.from("categories").select("id, name").in("id", catIds)
      : { data: [] };

    const teamName = new Map((teams ?? []).map((t) => [t.id as string, t.name as string]));
    const venueName = new Map((venues ?? []).map((v) => [v.id as string, v.name as string]));
    const refName = new Map((refs ?? []).map((r) => [r.id as string, (r.full_name ?? "") as string]));
    const catName = new Map((cats ?? []).map((c) => [c.id as string, c.name as string]));
    const compInfo = new Map(
      (comps ?? []).map((c) => [
        c.id as string,
        {
          name: c.name as string,
          categoryId: (c.category_id ?? null) as string | null,
          formatoSets: (c.formato_sets ?? null) as number | null,
        },
      ])
    );

    const mapearPartido = (m: MatchResumenRow, esVivo: boolean): Record<string, unknown> => {
      const setsM = combinarSetsPublicos(setsPorMatch.get(m.id) ?? [], m.sheet_data);
      const resumen = calcularResumenVoley(
        setsM,
        m.home_score,
        m.away_score,
        m.status,
        m.set_actual ?? null
      );
      const comp = compInfo.get(m.competition_id);
      const sheetObj = esObjetoRecord(m.sheet_data) ? m.sheet_data : {};
      const staffArbitral = esObjetoRecord(sheetObj.staffArbitral) ? sheetObj.staffArbitral : {};
      const arbitroNombre =
        (typeof staffArbitral.arbitroPrincipalNombre === "string" &&
        staffArbitral.arbitroPrincipalNombre.trim()
          ? staffArbitral.arbitroPrincipalNombre.trim()
          : null) ??
        (m.referee_id ? (refName.get(m.referee_id) || null) : null);

      const colores = extraerColoresEquipo(m.sheet_data, m.color_local, m.color_visitante);

      let saqueTeamId: string | null = m.saque_team_id ?? null;
      if (!saqueTeamId) {
        if (sheetObj.servingTeam === "home") saqueTeamId = m.home_team_id;
        else if (sheetObj.servingTeam === "away") saqueTeamId = m.away_team_id;
        else if (esVivo) saqueTeamId = ultimoTeamEventoPorMatch.get(m.id) ?? null;
      }
      const saqueLado: "home" | "away" | null =
        saqueTeamId === m.home_team_id
          ? "home"
          : saqueTeamId === m.away_team_id
            ? "away"
            : null;

      return {
        id: m.id,
        status: m.status,
        live_status: esVivo
          ? m.live_status && m.live_status !== "sin_iniciar"
            ? m.live_status
            : "primer_tiempo"
          : (m.live_status ?? "sin_iniciar"),
        scheduled_at: m.scheduled_at,
        home_score: resumen.setsLocal,
        away_score: resumen.setsVisitante,
        local: teamName.get(m.home_team_id) ?? "Local",
        visitante: teamName.get(m.away_team_id) ?? "Visitante",
        categoria: comp?.categoryId ? (catName.get(comp.categoryId) ?? null) : null,
        torneo: comp?.name ?? null,
        cancha: m.venue_id ? (venueName.get(m.venue_id) ?? null) : null,
        arbitro: arbitroNombre,
        set_actual: resumen.setActual,
        puntos_local: resumen.puntosLocal,
        puntos_visitante: resumen.puntosVisitante,
        formato_sets: (m.formato_sets === 3 || comp?.formatoSets === 3) ? 3 : 5,
        sets: setsM,
        color_local: colores.colorLocal,
        color_visitante: colores.colorVisitante,
        saque_lado: saqueLado,
      };
    };

    return {
      data: {
        enVivo: enVivoRows.map((m) => mapearPartido(m, true)),
        proximosHoy: proximosHoyRows.map((m) => mapearPartido(m, false)),
        ultimosResultados: ultimosTop.map((m) => mapearPartido(m, false)),
      },
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}

// ---------- Avisos automáticos (recordatorio 1 día antes) ----------

/**
 * Recordatorio a los árbitros de los partidos de MAÑANA.
 * Se llama al cargar el panel del árbitro (autocuración, sin pg_cron)
 * y marca matches.avisos.recordatorio para no repetir.
 */
export async function procesarAvisosAutomaticos(): Promise<{ ok: boolean }> {
  try {
    const { user, role } = await obtenerContexto();
    if (role !== "admin" && role !== "arbitro" && role !== "arbitro_asistente") {
      return { ok: true };
    }
    const admin = createLfsAdminClient();

    const ahora = new Date();
    const desde = new Date(ahora.getTime() + 20 * 60 * 60 * 1000).toISOString(); // +20 h
    const hasta = new Date(ahora.getTime() + 32 * 60 * 60 * 1000).toISOString(); // +32 h

    const { data: partidos } = await admin
      .from("matches")
      .select("id, referee_id, scheduled_at, avisos, home_team_id, away_team_id")
      .eq("status", "programado")
      .not("referee_id", "is", null)
      .gte("scheduled_at", desde)
      .lte("scheduled_at", hasta)
      .limit(20);

    for (const p of partidos ?? []) {
      const avisos = (p.avisos ?? {}) as Record<string, unknown>;
      if (avisos.recordatorio_arbitro) continue;

      const { data: equipos } = await admin
        .from("teams")
        .select("id, name")
        .in("id", [p.home_team_id, p.away_team_id]);
      const local = (equipos ?? []).find((t) => t.id === p.home_team_id);
      const visitante = (equipos ?? []).find((t) => t.id === p.away_team_id);
      const fecha = new Date(p.scheduled_at as string).toLocaleString("es-AR", {
        timeZone: "America/Argentina/Ushuaia",
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      });

      await notificarArbitro(
        p.referee_id as string,
        `⏰ Recordatorio: mañana dirigís ${local?.name ?? "Local"} vs ${visitante?.name ?? "Visitante"} (${fecha} hs). Revisá tu planilla en la plataforma.`,
        user.id
      );
      await admin
        .from("matches")
        .update({ avisos: { ...avisos, recordatorio_arbitro: new Date().toISOString() } })
        .eq("id", p.id);
    }

    return { ok: true };
  } catch {
    return { ok: true }; // los avisos nunca rompen la página
  }
}

/** Propuestas pendientes del oficial logueado (para su panel). */
export async function obtenerMisPropuestasOficial(): Promise<{
  data?: {
    id: string;
    rol: "segundo_arbitro" | "planillero";
    matchId: string;
    local: string;
    visitante: string;
    fecha: string | null;
    cancha: string | null;
  }[];
  error?: string;
}> {
  try {
    const { supabase, user } = await obtenerContexto();

    const { data: propuestas } = await supabase
      .from("match_officials")
      .select("id, rol, match_id")
      .eq("user_id", user.id)
      .eq("designacion_estado", "pendiente")
      .order("created_at", { ascending: true });

    if (!propuestas || propuestas.length === 0) return { data: [] };

    const matchIds = propuestas.map((p) => p.match_id as string);
    const { data: partidos } = await supabase
      .from("matches")
      .select("id, home_team_id, away_team_id, scheduled_at, venue_id")
      .in("id", matchIds);

    const teamIds = [
      ...new Set(
        (partidos ?? []).flatMap((m) => [m.home_team_id as string, m.away_team_id as string])
      ),
    ];
    const venueIds = [...new Set((partidos ?? []).map((m) => m.venue_id as string).filter(Boolean))];
    const [{ data: equipos }, { data: canchas }] = await Promise.all([
      teamIds.length
        ? supabase.from("teams").select("id, name").in("id", teamIds)
        : Promise.resolve({ data: [] }),
      venueIds.length
        ? supabase.from("venues").select("id, name").in("id", venueIds)
        : Promise.resolve({ data: [] }),
    ]);
    const nombreEquipo = new Map((equipos ?? []).map((t) => [t.id as string, t.name as string]));
    const nombreCancha = new Map((canchas ?? []).map((v) => [v.id as string, v.name as string]));

    return {
      data: propuestas.map((p) => {
        const partido = (partidos ?? []).find((m) => m.id === p.match_id);
        return {
          id: p.id as string,
          rol: p.rol as "segundo_arbitro" | "planillero",
          matchId: p.match_id as string,
          local: nombreEquipo.get(partido?.home_team_id as string) ?? "Local",
          visitante: nombreEquipo.get(partido?.away_team_id as string) ?? "Visitante",
          fecha: (partido?.scheduled_at ?? null) as string | null,
          cancha: partido?.venue_id
            ? (nombreCancha.get(partido.venue_id as string) ?? null)
            : null,
        };
      }),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Error inesperado." };
  }
}
