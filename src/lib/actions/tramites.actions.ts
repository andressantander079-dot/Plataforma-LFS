"use server";

import { revalidatePath } from "next/cache";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { createLfsAdminClient } from "@/lib/infrastructure/supabase/admin";
import {
  aprobarRevisionPase,
  decidirPaseOrigen,
  regenerarLinkFirma,
  reenviarLinkFirmaPase,
  completarPase,
} from "@/lib/actions/pases.actions";
import {
  validarReglasMercado,
  ultimaActividadPase,
  estaTrabado,
  tabDelPase,
  accionPrincipalAdmin,
  calcularCargoPrevisto,
  armarChecklist,
  timelineDePase,
  leerEnvioDatosPase,
  type RecargoModo,
  type FeeRegla,
  type TabBandeja,
  type AccionPrincipal,
  type ItemChecklist,
  type EventoTimelinePase,
} from "@/lib/core/rules/tramitesRules";
import type { EstadoPase } from "@/lib/core/rules/pasesRules";
import { esEstadoTerminal } from "@/lib/core/rules/pasesRules";
import { DOCUMENTOS_INSCRIPCION } from "@/lib/core/rules/jugadoresRules";
import { formatoPesos, redondear } from "@/lib/core/tesoreria/money";
import {
  registrarMovimientoInscripcionJugador,
  type MetodoPagoInscripcion,
  type OrigenCobroInscripcion,
} from "@/lib/infrastructure/inscripcionTesoreria";

/**
 * TRÁMITES — Acciones de servidor (Paso 15)
 * Configuración unificada del mercado (pase_settings como fuente única),
 * bandeja con KPIs y pestañas, detalle del pase con checklist + cargo
 * previsto + timeline, y herramientas para pases trabados
 * (recordar / destrabar / cancelar) con auditoría y avisos por mensajería.
 */

// ---------- Tipos ----------

export interface SettingsMercado {
  tenencia_anios: number;
  recargo_modo: RecargoModo;
  recargo_valor: number;
  alerta_trabado_horas: number;
  cancelacion_trabado_horas: number;
  aviso_retorno_horas: number;
  cupo_plantel: number;
  firma_obligatoria: boolean;
}

export interface VentanaUI {
  id: string;
  nombre: string;
  fechaDesde: string;
  fechaHasta: string;
}

export interface CategoriaMercadoUI {
  id: string;
  name: string;
  level_hierarchy: number;
  anio_desde: number | null;
  anio_hasta: number | null;
}

export interface FeeMercadoUI {
  id: string;
  category_id: string;
  competition_id: string | null;
  tipo: "definitivo" | "prestamo";
  monto: number;
  categoriaNombre: string;
  torneoNombre: string | null;
}

export interface ConfigMercado {
  settings: SettingsMercado;
  ventanas: VentanaUI[];
  categorias: CategoriaMercadoUI[];
  fees: FeeMercadoUI[];
  torneos: Array<{ id: string; nombre: string }>;
}

export interface FilaBandeja {
  id: string;
  jugador: string;
  dni: string;
  origen: string;
  destino: string;
  estado: EstadoPase;
  tipoPase: string;
  numeroPase: string | null;
  createdAt: string;
  ultimaActividad: string;
  trabado: boolean;
  tab: TabBandeja;
}

export interface Bandeja {
  filas: FilaBandeja[];
  kpis: {
    pendientesLiga: number;
    trabados: number;
    esperandoFirma: number;
    efectivosAnio: number;
  };
  horasAlerta: number;
}

export interface CargoRealUI {
  id: string;
  tipo: string;
  descripcion: string;
  monto: number;
  status: string;
}

export interface DetallePase {
  pase: Record<string, unknown>;
  jugadorNombre: string;
  jugadorDni: string;
  origen: string;
  destino: string;
  estado: EstadoPase;
  trabado: boolean;
  ultimaActividad: string;
  accion: AccionPrincipal;
  checklist: ItemChecklist[];
  cargoPrevisto: { monto: number; origen: "torneo" | "general" | null };
  cargosReales: CargoRealUI[];
  timeline: EventoTimelinePase[];
  documentos: Array<{ id: string; nombre: string; path: string; created_at: string }>;
  historial: Array<{
    id: string;
    status: string;
    numero_pase: string | null;
    created_at: string;
    origen: string;
    destino: string;
  }>;
}

// ---------- Helpers ----------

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

async function auditar(
  supabase: Awaited<ReturnType<typeof createLfsServerClient>>,
  userId: string,
  action: string,
  oldData: unknown,
  newData: unknown
) {
  await supabase.from("audit_logs").insert({
    user_id: userId,
    action,
    module: "pases",
    old_data: oldData ?? null,
    new_data: newData ?? null,
  });
}

/** El embed players(...) llega tipado como array; en la práctica es 1 objeto. */
type PlayersEmbed = { first_name: string; last_name: string; dni: string }[] | null;

function jugadorObj(players: unknown): { first_name: string; last_name: string; dni: string } | null {
  const v = players as PlayersEmbed | { first_name: string; last_name: string; dni: string } | null;
  if (Array.isArray(v)) return v.length > 0 ? v[0] : null;
  if (v && typeof v === "object" && "first_name" in v) return v;
  return null;
}

function jugadorApellidoNombre(players: unknown): string {
  const j = jugadorObj(players);
  return j ? `${j.last_name}, ${j.first_name}` : "—";
}

function jugadorDni(players: unknown): string {
  return jugadorObj(players)?.dni ?? "—";
}

function jugadorNombrePila(players: unknown): string {
  const j = jugadorObj(players);
  return j ? `${j.first_name} ${j.last_name}` : "el jugador";
}

/** Aviso interno al club por mensajería (actualiza last_message_at y soporta metadata). */
async function avisarClub(
  clubId: string | null,
  texto: string,
  senderId: string,
  metadata?: Record<string, unknown>
) {
  if (!clubId || !senderId) return;
  try {
    const admin = createLfsAdminClient();
    const ahoraIso = new Date().toISOString();

    let { data: conv } = await admin
      .from("conversations")
      .select("id")
      .eq("club_id", clubId)
      .maybeSingle();
    if (!conv) {
      const { data: nueva } = await admin
        .from("conversations")
        .insert({ club_id: clubId, last_message_at: ahoraIso })
        .select("id")
        .single();
      conv = nueva;
      if (!conv) {
        const { data: relectura } = await admin
          .from("conversations")
          .select("id")
          .eq("club_id", clubId)
          .maybeSingle();
        conv = relectura;
      }
    }
    if (!conv) return;

    const payload: Record<string, unknown> = {
      conversation_id: conv.id,
      sender_id: senderId,
      body: texto,
    };
    if (metadata && Object.keys(metadata).length > 0) {
      payload.metadata = metadata;
    }

    let { error: errorInsert } = await admin.from("messages").insert(payload);
    if (errorInsert && payload.metadata) {
      const { error: errorSinMeta } = await admin.from("messages").insert({
        conversation_id: conv.id,
        sender_id: senderId,
        body: texto,
      });
      errorInsert = errorSinMeta;
    }

    if (!errorInsert) {
      await admin
        .from("conversations")
        .update({ last_message_at: ahoraIso })
        .eq("id", conv.id);
    }
  } catch {
    // El aviso es un plus: nunca corta el trámite
  }
}

function revalidarTramites() {
  revalidatePath("/admin/tramites");
  revalidatePath("/admin/tramites/configuracion");
  revalidatePath("/admin/configuracion");
  revalidatePath("/club/tramites");
  revalidatePath("/admin/mensajeria");
  revalidatePath("/club/mensajeria");
}

function mapearSettings(row: Record<string, unknown>): SettingsMercado {
  return {
    tenencia_anios: Number(row.tenencia_anios ?? 1),
    recargo_modo: (row.recargo_modo as RecargoModo) ?? "fijo",
    recargo_valor: Number(row.recargo_rescision ?? 0),
    alerta_trabado_horas: Number(row.alerta_trabado_horas ?? 48),
    cancelacion_trabado_horas: Number(row.cancelacion_trabado_horas ?? 72),
    aviso_retorno_horas: Number(row.aviso_retorno_horas ?? 72),
    cupo_plantel: Number(row.cupo_plantel ?? 25),
    firma_obligatoria: row.firma_obligatoria !== false,
  };
}

// ---------- Configuración unificada del mercado ----------

export async function obtenerConfigMercado(): Promise<ConfigMercado> {
  const { supabase } = await requerirAdmin();

  const [{ data: settings }, { data: ventanas }, { data: categorias }, { data: fees }, { data: torneos }] =
    await Promise.all([
      supabase.from("pase_settings").select("*").eq("id", 1).single(),
      supabase
        .from("transfer_windows")
        .select("id, nombre, fecha_desde, fecha_hasta")
        .order("fecha_desde", { ascending: false }),
      supabase
        .from("categories")
        .select("id, name, level_hierarchy, anio_desde, anio_hasta")
        .order("level_hierarchy"),
      supabase
        .from("transfer_fees")
        .select("id, category_id, competition_id, tipo, monto, categories(name), competitions(name)"),
      supabase.from("competitions").select("id, name").order("name"),
    ]);

  return {
    settings: mapearSettings((settings ?? {}) as Record<string, unknown>),
    ventanas: (ventanas ?? []).map((v) => ({
      id: v.id,
      nombre: v.nombre,
      fechaDesde: v.fecha_desde,
      fechaHasta: v.fecha_hasta,
    })),
    categorias: (categorias ?? []) as CategoriaMercadoUI[],
    fees: (fees ?? []).map((f) => ({
      id: f.id,
      category_id: f.category_id,
      competition_id: f.competition_id,
      tipo: f.tipo as "definitivo" | "prestamo",
      monto: Number(f.monto),
      categoriaNombre: (f.categories as unknown as { name: string } | null)?.name ?? "—",
      torneoNombre: (f.competitions as unknown as { name: string } | null)?.name ?? null,
    })),
    torneos: (torneos ?? []).map((t) => ({ id: t.id, nombre: t.name })),
  };
}

/** Guarda las reglas del mercado (única puerta de edición: Configuración LFS). */
export async function guardarReglasMercado(formData: FormData) {
  const { supabase, user } = await requerirAdmin();

  const input = {
    tenencia_anios: Number(formData.get("tenencia_anios") ?? 0),
    recargo_modo: String(formData.get("recargo_modo") ?? "fijo") as RecargoModo,
    recargo_valor: Number(formData.get("recargo_valor") ?? 0),
    alerta_trabado_horas: Number(formData.get("alerta_trabado_horas") ?? 48),
    cancelacion_trabado_horas: Number(formData.get("cancelacion_trabado_horas") ?? 72),
    aviso_retorno_horas: Number(formData.get("aviso_retorno_horas") ?? 72),
    cupo_plantel: Number(formData.get("cupo_plantel") ?? 25),
    firma_obligatoria: formData.get("firma_obligatoria") === "on",
  };

  const valido = validarReglasMercado(input);
  if (!valido.ok) return { error: valido.error };

  const { data: anterior } = await supabase
    .from("pase_settings")
    .select("*")
    .eq("id", 1)
    .single();

  const { error } = await supabase
    .from("pase_settings")
    .update({
      tenencia_anios: input.tenencia_anios,
      recargo_modo: input.recargo_modo,
      recargo_rescision: input.recargo_valor,
      alerta_trabado_horas: input.alerta_trabado_horas,
      cancelacion_trabado_horas: input.cancelacion_trabado_horas,
      aviso_retorno_horas: input.aviso_retorno_horas,
      cupo_plantel: input.cupo_plantel,
      firma_obligatoria: input.firma_obligatoria,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);

  if (error) return { error: "No se pudo guardar la configuración." };

  await auditar(supabase, user.id, "mercado_reglas_actualizadas", anterior, input);
  revalidarTramites();
  return { ok: true };
}

// ---------- Bandeja de trámites ----------

export async function obtenerBandejaTramites(): Promise<Bandeja> {
  const { supabase, user } = await requerirAdmin();

  const [{ data: pases }, { data: settingsRow }] = await Promise.all([
    supabase
      .from("transfers")
      .select(
        "id, status, tipo_pase, numero_pase, from_club_id, to_club_id, created_at, approved_at, metadata, players(first_name, last_name, dni), from:clubs!transfers_from_club_id_fkey(name), to:clubs!transfers_to_club_id_fkey(name)"
      )
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("pase_settings").select("alerta_trabado_horas").eq("id", 1).single(),
  ]);

  const horasAlerta = Number(settingsRow?.alerta_trabado_horas ?? 48);
  const admin = createLfsAdminClient();

  const filas: FilaBandeja[] = [];
  for (const p of pases ?? []) {
    const estado = p.status as EstadoPase;
    const ultima = ultimaActividadPase({
      created_at: p.created_at,
      approved_at: p.approved_at,
      metadata: p.metadata as Record<string, unknown>,
    });
    const trabado = estaTrabado(estado, ultima, horasAlerta);
    filas.push({
      id: p.id,
      jugador: jugadorApellidoNombre(p.players),
      dni: jugadorDni(p.players),
      origen: (p.from as unknown as { name: string } | null)?.name ?? "Jugador libre",
      destino: (p.to as unknown as { name: string } | null)?.name ?? "—",
      estado,
      tipoPase: p.tipo_pase ?? "definitivo",
      numeroPase: p.numero_pase,
      createdAt: p.created_at,
      ultimaActividad: ultima,
      trabado,
      tab: tabDelPase(estado, ultima, horasAlerta),
    });

    // Aviso automático UNA sola vez cuando se detecta trabado
    const meta = (p.metadata ?? {}) as Record<string, unknown>;
    if (trabado && !meta.trabado_notificado_at) {
      const jugador = jugadorNombrePila(p.players);
      const texto = `⚠️ El pase de ${jugador} está TRABADO (superó las ${horasAlerta} hs de espera). La federación ya está al tanto; si te toca decidir, entrá a Trámites.`;
      await avisarClub(p.to_club_id, texto, user.id);
      await avisarClub(p.from_club_id, texto, user.id);
      await admin
        .from("transfers")
        .update({ metadata: { ...meta, trabado_notificado_at: new Date().toISOString() } })
        .eq("id", p.id);
    }
  }

  const anio = new Date().getFullYear();
  return {
    filas,
    kpis: {
      pendientesLiga: filas.filter((f) => f.tab === "pendientes").length,
      trabados: filas.filter((f) => f.tab === "trabados").length,
      esperandoFirma: filas.filter((f) => f.estado === "5_PLAYER_SIGNATURE").length,
      efectivosAnio: filas.filter(
        (f) => f.estado === "7_COMPLETED" && new Date(f.createdAt).getFullYear() === anio
      ).length,
    },
    horasAlerta,
  };
}

// ---------- Detalle del pase (admin) ----------

export async function obtenerDetallePaseAdmin(transferId: string): Promise<DetallePase> {
  const { supabase } = await requerirAdmin();

  const { data: pase } = await supabase
    .from("transfers")
    .select(
      "*, players(first_name, last_name, dni), from:clubs!transfers_from_club_id_fkey(name), to:clubs!transfers_to_club_id_fkey(name)"
    )
    .eq("id", transferId)
    .single();
  if (!pase) throw new Error("El pase no existe.");

  const estado = pase.status as EstadoPase;
  const meta = (pase.metadata ?? {}) as Record<string, unknown>;

  const [
    { data: documentos },
    { data: historialRaw },
    { data: settingsRow },
    { data: fees },
    { data: catsJugador },
    { data: cargos },
    { data: ventanaAbierta },
  ] = await Promise.all([
    supabase
      .from("transfer_documents")
      .select("id, nombre, path, created_at")
      .eq("transfer_id", transferId)
      .order("created_at"),
    supabase
      .from("transfers")
      .select(
        "id, status, numero_pase, created_at, from:clubs!transfers_from_club_id_fkey(name), to:clubs!transfers_to_club_id_fkey(name)"
      )
      .eq("player_id", pase.player_id)
      .neq("id", transferId)
      .order("created_at", { ascending: false }),
    supabase.from("pase_settings").select("*").eq("id", 1).single(),
    supabase.from("transfer_fees").select("category_id, competition_id, tipo, monto"),
    supabase
      .from("player_categories")
      .select("category_id, categories(level_hierarchy)")
      .eq("player_id", pase.player_id),
    supabase
      .from("treasury_charges")
      .select("id, tipo, descripcion, monto, status")
      .eq("transfer_id", transferId),
    supabase.rpc("hay_ventana_pases"),
  ]);

  const settings = mapearSettings((settingsRow ?? {}) as Record<string, unknown>);

  // Categoría base del jugador (la de menor jerarquía) para el cargo previsto
  const categoriaBase = (catsJugador ?? [])
    .map((f) => ({
      category_id: f.category_id as string,
      nivel: (f.categories as unknown as { level_hierarchy: number } | null)?.level_hierarchy ?? 999,
    }))
    .sort((a, b) => a.nivel - b.nivel)[0];

  const cargoPrevisto = calcularCargoPrevisto({
    fees: (fees ?? []) as FeeRegla[],
    categoriaBaseId: categoriaBase?.category_id ?? null,
    competitionId: pase.competition_id,
    tipoPase: pase.tipo_pase ?? "definitivo",
  });

  // Cupo actual del plantel destino
  let jugadoresActuales = 0;
  if (pase.to_club_id) {
    const { data: plantel } = await supabase
      .from("player_categories")
      .select("player_id")
      .eq("club_id", pase.to_club_id);
    jugadoresActuales = new Set((plantel ?? []).map((f) => f.player_id)).size;
  }

  const ultima = ultimaActividadPase({
    created_at: pase.created_at,
    approved_at: pase.approved_at,
    metadata: meta,
  });
  const trabado = estaTrabado(estado, ultima, settings.alerta_trabado_horas);

  const envioDatos = leerEnvioDatosPase(meta);

  const checklist = armarChecklist({
    tieneDocumentos: (documentos ?? []).length > 0,
    datosEnviadosPorClub: envioDatos?.clubNombre ?? null,
    ventanaAbierta: !!ventanaAbierta,
    tieneDeudaBloqueante: pase.deuda_modo === "bloqueante" && Number(pase.deuda_monto ?? 0) > 0,
    deudaSaldada: !!pase.deuda_saldada || !!meta.deuda_saldada_at,
    firmaObligatoria: settings.firma_obligatoria,
    firmado: !!meta.firmado_at || estado === "6_FINAL_AUDIT" || estado === "7_COMPLETED",
    cupoPlantel: settings.cupo_plantel,
    jugadoresActuales,
  });

  return {
    pase: pase as unknown as Record<string, unknown>,
    jugadorNombre: pase.players ? `${pase.players.last_name}, ${pase.players.first_name}` : "—",
    jugadorDni: pase.players?.dni ?? "—",
    origen: (pase.from as unknown as { name: string } | null)?.name ?? "Jugador libre",
    destino: (pase.to as unknown as { name: string } | null)?.name ?? "—",
    estado,
    trabado,
    ultimaActividad: ultima,
    accion: accionPrincipalAdmin(estado, trabado),
    checklist,
    cargoPrevisto,
    cargosReales: (cargos ?? []).map((c) => ({
      id: c.id,
      tipo: c.tipo,
      descripcion: c.descripcion,
      monto: Number(c.monto),
      status: c.status,
    })),
    timeline: timelineDePase({
      created_at: pase.created_at,
      approved_at: pase.approved_at,
      metadata: meta,
    }),
    documentos: (documentos ?? []) as DetallePase["documentos"],
    historial: (historialRaw ?? []).map((h) => ({
      id: h.id,
      status: h.status,
      numero_pase: h.numero_pase,
      created_at: h.created_at,
      origen: (h.from as unknown as { name: string } | null)?.name ?? "Jugador libre",
      destino: (h.to as unknown as { name: string } | null)?.name ?? "—",
    })),
  };
}

// ---------- Herramientas de pases trabados ----------

/** Le manda un recordatorio interno al responsable actual del pase. */
export async function recordarPase(transferId: string) {
  const { supabase, user } = await requerirAdmin();

  const { data: pase } = await supabase
    .from("transfers")
    .select("id, status, from_club_id, to_club_id, metadata, players(first_name, last_name)")
    .eq("id", transferId)
    .single();
  if (!pase) return { error: "El pase no existe." };
  if (esEstadoTerminal(pase.status)) return { error: "Este trámite ya terminó." };

  const jugador = jugadorNombrePila(pase.players);
  const meta = (pase.metadata ?? {}) as Record<string, unknown>;

  let destinoClub: string | null = null;
  let texto = "";
  let tokenActualizado: string | null = null;
  switch (pase.status as EstadoPase) {
    case "4_CLUB_B_DECISION":
      destinoClub = pase.from_club_id;
      texto = `⏰ Recordatorio de la federación: el pase de ${jugador} espera el DICTAMEN de tu club. Entrá a Trámites y aprobá o rechazá con motivo.`;
      break;
    case "5_PLAYER_SIGNATURE": {
      const resFirma = await reenviarLinkFirmaPase(transferId);
      if (resFirma.error) return { error: resFirma.error };
      tokenActualizado = resFirma.token ?? null;
      break;
    }
    default:
      // Turno de la liga: se notifica a ambos para que sepan que está en revisión
      texto = `⏰ El pase de ${jugador} está en revisión de la federación. Les avisamos apenas avance.`;
      await avisarClub(pase.from_club_id, texto, user.id);
      await avisarClub(pase.to_club_id, texto, user.id);
  }
  if (destinoClub) await avisarClub(destinoClub, texto, user.id);

  const metaActualizada: Record<string, unknown> = {
    ...meta,
    ...(tokenActualizado ? { firma_token: tokenActualizado } : {}),
    recordatorio_at: new Date().toISOString(),
  };

  await supabase
    .from("transfers")
    .update({ metadata: metaActualizada })
    .eq("id", transferId);

  await auditar(supabase, user.id, "pase_recordatorio", null, { transferId, estado: pase.status });
  revalidarTramites();
  revalidatePath(`/admin/tramites/pases/${transferId}`);
  revalidatePath(`/club/tramites/pase/${transferId}`);
  return { ok: true };
}

/**
 * Destrabar: la federación fuerza el avance del pase según donde esté.
 *  - Revisión de la liga → aprueba la revisión.
 *  - Dictamen del club origen → la liga dictamina A FAVOR en su nombre (auditado).
 *  - Firma del jugador → regenera el link de firma.
 *  - Auditoría final → completa el pase.
 */
export async function destrabarPase(transferId: string) {
  const { supabase, user } = await requerirAdmin();

  const { data: pase } = await supabase
    .from("transfers")
    .select("id, status")
    .eq("id", transferId)
    .single();
  if (!pase) return { error: "El pase no existe." };

  let res: { ok?: boolean; error?: string };
  switch (pase.status as EstadoPase) {
    case "1_INIT_CLUB_A":
    case "2_FVF_REVIEW":
      res = await aprobarRevisionPase(transferId);
      break;
    case "4_CLUB_B_DECISION":
      res = await decidirPaseOrigen(transferId, true, undefined, null, "destrabe");
      break;
    case "5_PLAYER_SIGNATURE":
      res = await regenerarLinkFirma(transferId);
      break;
    case "6_FINAL_AUDIT":
      res = await completarPase(transferId);
      break;
    default:
      return { error: "Este trámite ya terminó, no hay nada que destrabar." };
  }
  if (res?.error) return { error: res.error };

  await auditar(supabase, user.id, "pase_destrabado", { estado: pase.status }, { transferId });
  revalidarTramites();
  revalidatePath(`/admin/tramites/pases/${transferId}`);
  revalidatePath(`/club/tramites/pase/${transferId}`);
  return { ok: true };
}

/** Cancela el trámite desde cualquier estado no terminal, con motivo y aviso a ambos clubes. */
export async function cancelarPaseAdmin(transferId: string, motivo: string) {
  const { supabase, user } = await requerirAdmin();

  if (motivo.trim().length < 5) {
    return { error: "Contá el motivo de la cancelación (mínimo 5 caracteres)." };
  }

  const { data: pase } = await supabase
    .from("transfers")
    .select("id, status, from_club_id, to_club_id, metadata, players(first_name, last_name)")
    .eq("id", transferId)
    .single();
  if (!pase) return { error: "El pase no existe." };
  if (esEstadoTerminal(pase.status)) return { error: "Este trámite ya terminó." };

  const meta = (pase.metadata ?? {}) as Record<string, unknown>;
  const { error } = await supabase
    .from("transfers")
    .update({
      status: "9_CANCELADO",
      metadata: {
        ...meta,
        cancelado_at: new Date().toISOString(),
        cancelado_por: "liga",
        cancelado_motivo: motivo.trim(),
      },
    })
    .eq("id", transferId);
  if (error) return { error: "No se pudo cancelar el trámite." };

  const jugador = jugadorNombrePila(pase.players);
  const texto = `🛑 La federación CANCELÓ el trámite del pase de ${jugador}. Motivo: ${motivo.trim()}`;
  await avisarClub(pase.from_club_id, texto, user.id);
  await avisarClub(pase.to_club_id, texto, user.id);

  await auditar(supabase, user.id, "pase_cancelado", { estado: pase.status }, { transferId, motivo: motivo.trim() });
  revalidarTramites();
  revalidatePath(`/admin/tramites/pases/${transferId}`);
  return { ok: true };
}

// ============================================================================
// TRÁMITES DE INSCRIPCIÓN DE JUGADORES (Nuevos fichajes)
// ============================================================================

export interface InscripcionJugadorTramite {
  playerId: string;
  dni: string;
  first_name: string;
  last_name: string;
  nombreCompleto: string;
  fechaNacimiento: string | null;
  fotoUrl: string | null;
  status: "pendiente" | "activo" | "en_deuda" | "denegado";
  documents: Record<string, string>;
  documentosCargados: number;
  documentosFaltantes: string[];
  clubId: string;
  clubNombre: string;
  categoriaNombre: string;
  createdAt: string;
  /** NULL = jugador histórico previo a aranceles de inscripción; >= 0 = arancel aplicable */
  inscripcionArancel: number | null;
  inscripcionMontoInformado: number;
  inscripcionChargeId: string | null;
  chargeStatus: string | null;
  pagadoTesoreria: number;
  enRevisionTesoreria: number;
  saldoPendiente: number;
  ultimoRecibo: string | null;
}

export interface BandejaInscripcionesData {
  inscripciones: InscripcionJugadorTramite[];
  kpis: {
    total: number;
    pendientes: number;
    enDeuda: number;
    activos: number;
    denegados: number;
  };
}

/** Obtiene todos los jugadores inscriptos agrupados por trámite de fichaje con su estado y documentos. */
export async function obtenerInscripcionesTramites(): Promise<BandejaInscripcionesData> {
  const admin = createLfsAdminClient();

  const { data: rowsInit, error: rowsErr } = await admin
    .from("player_categories")
    .select(`
      player_id,
      club_id,
      clubs:club_id ( id, name ),
      categories:category_id ( id, name, monto_inscripcion ),
      players:player_id (
        id,
        dni,
        first_name,
        last_name,
        fecha_nacimiento,
        foto_path,
        status,
        documents,
        inscripcion_arancel,
        inscripcion_monto_informado,
        inscripcion_charge_id,
        created_at
      )
    `);
  let rows = rowsInit;

  if (rowsErr) {
    const fb = await admin
      .from("player_categories")
      .select(`
        player_id,
        club_id,
        clubs:club_id ( id, name ),
        categories:category_id ( id, name ),
        players:player_id (
          id,
          dni,
          first_name,
          last_name,
          fecha_nacimiento,
          foto_path,
          status,
          documents,
          created_at
        )
      `);
    rows = (fb.data ?? []) as unknown as typeof rows;
  }

  const urlFotos = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/fotos-jugadores/`;
  const agrupados = new Map<string, InscripcionJugadorTramite>();

  interface PlayerCatRow {
    player_id: string;
    club_id: string;
    clubs: { id: string; name: string } | null;
    categories: { id: string; name: string; monto_inscripcion?: number | null } | null;
    players: {
      id: string;
      dni: string;
      first_name: string;
      last_name: string;
      fecha_nacimiento: string | null;
      foto_path: string | null;
      status: string;
      documents: Record<string, string> | null;
      inscripcion_arancel?: number | null;
      inscripcion_monto_informado?: number | null;
      inscripcion_charge_id?: string | null;
      created_at: string;
    } | null;
  }

  // Pre-cargar cargos y pagos aprobados/pendientes de Tesorería para jugadores con trámite económico
  const chargeIds = Array.from(
    new Set(
      ((rows ?? []) as unknown as PlayerCatRow[])
        .map((r) => r.players?.inscripcion_charge_id)
        .filter((id): id is string => Boolean(id))
    )
  );

  const cargoPorId = new Map<string, { monto: number; status: string }>();
  const pagosPorCargo = new Map<
    string,
    { aprobado: number; enRevision: number; ultimoRecibo: string | null }
  >();

  if (chargeIds.length > 0) {
    const [{ data: cargos }, { data: pagos }] = await Promise.all([
      admin.from("treasury_charges").select("id, monto, status").in("id", chargeIds),
      admin
        .from("treasury_payments")
        .select("charge_id, monto, status, receipt_number, created_at")
        .in("charge_id", chargeIds)
        .order("created_at", { ascending: false }),
    ]);

    for (const c of cargos ?? []) {
      cargoPorId.set(c.id as string, {
        monto: Number(c.monto ?? 0),
        status: (c.status as string) ?? "pendiente",
      });
    }
    for (const p of pagos ?? []) {
      const cid = p.charge_id as string;
      const entry = pagosPorCargo.get(cid) ?? {
        aprobado: 0,
        enRevision: 0,
        ultimoRecibo: null,
      };
      if (p.status === "aprobado") {
        entry.aprobado = redondear(entry.aprobado + Number(p.monto ?? 0));
        if (!entry.ultimoRecibo && p.receipt_number) {
          entry.ultimoRecibo = String(p.receipt_number);
        }
      } else if (p.status === "pendiente") {
        entry.enRevision = redondear(entry.enRevision + Number(p.monto ?? 0));
      }
      pagosPorCargo.set(cid, entry);
    }
  }

  for (const r of (rows ?? []) as unknown as PlayerCatRow[]) {
    if (!r.players) continue;
    const pl = r.players;
    const club = r.clubs;
    const cat = r.categories;

    const existing = agrupados.get(pl.id);
    if (existing) {
      if (cat?.name && !existing.categoriaNombre.includes(cat.name)) {
        existing.categoriaNombre = `${existing.categoriaNombre}, ${cat.name}`;
      }
      continue;
    }

    const docs = (pl.documents ?? {}) as Record<string, string>;
    const faltantes = DOCUMENTOS_INSCRIPCION.filter((d) => !docs[d.clave]).map((d) => d.nombre);
    const cantCargados = DOCUMENTOS_INSCRIPCION.filter((d) => docs[d.clave]).length;

    let normalizedStatus: "pendiente" | "activo" | "en_deuda" | "denegado" = "activo";
    if (pl.status === "pendiente" || pl.status === "en_deuda" || pl.status === "denegado") {
      normalizedStatus = pl.status;
    }

    const arancel =
      pl.inscripcion_arancel !== undefined && pl.inscripcion_arancel !== null
        ? redondear(Number(pl.inscripcion_arancel))
        : null;
    const cid = pl.inscripcion_charge_id ?? null;
    const cargoInfo = cid ? cargoPorId.get(cid) : undefined;
    const pagosInfo = cid ? pagosPorCargo.get(cid) : undefined;
    const pagadoTesoreria = pagosInfo?.aprobado ?? 0;
    const baseTotal = cargoInfo ? cargoInfo.monto : (arancel ?? 0);
    const saldoPendiente =
      arancel !== null ? Math.max(0, redondear(baseTotal - pagadoTesoreria)) : 0;

    agrupados.set(pl.id, {
      playerId: pl.id,
      dni: pl.dni,
      first_name: pl.first_name,
      last_name: pl.last_name,
      nombreCompleto: `${pl.last_name}, ${pl.first_name}`,
      fechaNacimiento: pl.fecha_nacimiento,
      fotoUrl: pl.foto_path ? `${urlFotos}${pl.foto_path}` : null,
      status: normalizedStatus,
      documents: docs,
      documentosCargados: cantCargados,
      documentosFaltantes: faltantes,
      clubId: club?.id ?? r.club_id,
      clubNombre: club?.name ?? "Club",
      categoriaNombre: cat?.name ?? "Sin categoría",
      createdAt: pl.created_at,
      inscripcionArancel: arancel,
      inscripcionMontoInformado: redondear(Number(pl.inscripcion_monto_informado ?? 0)),
      inscripcionChargeId: cid,
      chargeStatus: cargoInfo?.status ?? null,
      pagadoTesoreria,
      enRevisionTesoreria: pagosInfo?.enRevision ?? 0,
      saldoPendiente,
      ultimoRecibo: pagosInfo?.ultimoRecibo ?? null,
    });
  }

  const inscripciones = [...agrupados.values()].sort((a, b) => {
    // Pendientes primero, luego en deuda, luego denegados, luego activos
    const peso = (st: string) =>
      st === "pendiente" ? 0 : st === "en_deuda" ? 1 : st === "denegado" ? 2 : 3;
    if (peso(a.status) !== peso(b.status)) return peso(a.status) - peso(b.status);
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  const kpis = {
    total: inscripciones.length,
    pendientes: inscripciones.filter((i) => i.status === "pendiente").length,
    enDeuda: inscripciones.filter((i) => i.status === "en_deuda").length,
    activos: inscripciones.filter((i) => i.status === "activo").length,
    denegados: inscripciones.filter((i) => i.status === "denegado").length,
  };

  return { inscripciones, kpis };
}

/**
 * Decisión de la federación sobre un jugador inscripto:
 *  - 'activo': aprobado para planillas de juego.
 *  - 'en_deuda': activo temporalmente hasta cierre de inscripción.
 *  - 'denegado': rechazado, no puede ser convocado.
 *  - 'pendiente': regresa a revisión.
 */
export async function cambiarEstadoInscripcionJugador(
  playerId: string,
  nuevoEstado: "activo" | "en_deuda" | "denegado" | "pendiente",
  motivo?: string
): Promise<{ ok: boolean; error?: string }> {
  const { user } = await requerirAdmin();

  const admin = createLfsAdminClient();
  const { data: player, error: fetchErr } = await admin
    .from("players")
    .select("id, first_name, last_name, status")
    .eq("id", playerId)
    .single();

  if (fetchErr || !player) {
    return { ok: false, error: "El jugador no existe." };
  }

  const { error: dbError } = await admin
    .from("players")
    .update({ status: nuevoEstado })
    .eq("id", playerId);

  if (dbError) {
    return { ok: false, error: `Error al actualizar estado del jugador: ${dbError.message}` };
  }

  // Notificar al club del jugador mediante aviso
  const { data: pc } = await admin
    .from("player_categories")
    .select("club_id")
    .eq("player_id", playerId)
    .limit(1)
    .maybeSingle();

  if (pc?.club_id) {
    const estadoLabels: Record<string, string> = {
      activo: "APROBADA (Habilitado para planillas)",
      en_deuda: "EN DEUDA (Habilitado temporalmente)",
      denegado: "DENEGADA (No habilitado para planillas)",
      pendiente: "EN REVISIÓN",
    };
    const texto = `📋 Inscripción de jugador: La federación actualizó el estado de ${player.last_name}, ${player.first_name} a ${estadoLabels[nuevoEstado] || nuevoEstado}.${motivo ? ` Motivo: ${motivo.trim()}` : ""}`;
    await avisarClub(pc.club_id, texto, user.id);
  }

  revalidarTramites();
  revalidatePath("/admin/tramites");
  revalidatePath("/admin/equipos");
  revalidatePath("/club/planteles");
  return { ok: true };
}

/**
 * Resolución integral de una inscripción desde Trámites con registro automático en Tesorería:
 *  - Si `arancel > 0` y se cobra un monto (`montoCobrarAhora > 0`) o se solicita generar el cargo pendiente,
 *    crea/actualiza el cargo (`inscripcion_jugador`) en Tesorería y emite recibo oficial por lo abonado.
 *  - Si queda saldo sin abonar (`saldoRestante > 0`), el cargo queda disponible en `/club/finanzas`
 *    y `/admin/tesoreria` para el segundo pago.
 *  - Habilita al jugador como `'en_deuda'` (puede jugar) o `'activo'` (si saldó), o lo mantiene
 *    `'pendiente'` / `'denegado'` (NO puede formar parte del plantel para los encuentros).
 */
export async function resolverInscripcionConTesoreriaAction(params: {
  playerId: string;
  nuevoEstado: "activo" | "en_deuda" | "pendiente" | "denegado";
  montoCobrarAhora: number;
  generarCargoPendiente: boolean;
  metodo?: MetodoPagoInscripcion;
  origenCobro?: OrigenCobroInscripcion;
  fechaVencimiento?: string | null;
  motivo?: string;
}): Promise<{ ok: boolean; error?: string; recibo?: string | null; saldoRestante?: number }> {
  const { user } = await requerirAdmin();
  const admin = createLfsAdminClient();

  const { data: player, error: fetchErr } = await admin
    .from("players")
    .select(
      "id, first_name, last_name, status, documents, inscripcion_arancel, inscripcion_monto_informado, inscripcion_charge_id"
    )
    .eq("id", params.playerId)
    .single();

  if (fetchErr && /inscripcion_arancel/i.test(fetchErr.message ?? "")) {
    return {
      ok: false,
      error:
        "Falta ejecutar el script supabase_inscripcion_jugadores_tesoreria.sql en Supabase para gestionar cobros desde Trámites.",
    };
  }
  if (fetchErr || !player) {
    return { ok: false, error: "El jugador no existe." };
  }

  const { data: pc } = await admin
    .from("player_categories")
    .select("club_id, categories(name)")
    .eq("player_id", params.playerId)
    .limit(1)
    .maybeSingle();

  const clubId = (pc?.club_id as string | undefined) ?? null;
  const catNombre =
    ((pc?.categories as unknown as { name: string } | null)?.name as string | undefined) ?? "";

  const arancel =
    player.inscripcion_arancel !== undefined && player.inscripcion_arancel !== null
      ? redondear(Number(player.inscripcion_arancel))
      : null;

  const montoCobrar = Math.max(0, redondear(params.montoCobrarAhora || 0));
  let reciboEmitido: string | null = null;
  let saldoFinal = 0;

  if (
    params.nuevoEstado !== "denegado" &&
    arancel !== null &&
    arancel > 0 &&
    (montoCobrar > 0 || params.generarCargoPendiente)
  ) {
    if (!clubId) {
      return { ok: false, error: "El jugador no tiene un club vinculado." };
    }

    const docs = (player.documents ?? {}) as Record<string, string>;
    const mov = await registrarMovimientoInscripcionJugador({
      admin,
      operatorUserId: user.id,
      playerId: params.playerId,
      clubId,
      playerNombreCompleto: `${player.last_name}, ${player.first_name}`,
      categoriaNombre: catNombre,
      arancel,
      montoCobrarAhora: montoCobrar,
      metodo: params.metodo ?? "transferencia",
      origenCobro: params.origenCobro ?? "club_comprobante",
      fechaVencimiento: params.fechaVencimiento ?? null,
      observacion: params.motivo?.trim() || null,
      comprobanteDocPath: docs.comprobante_federacion ?? null,
    });

    if (!mov.ok) {
      return { ok: false, error: mov.error ?? "No se pudo registrar el movimiento en Tesorería." };
    }

    reciboEmitido = mov.receiptNumber ?? null;
    saldoFinal = mov.saldoRestante ?? 0;

    if (params.nuevoEstado === "activo" && saldoFinal > 0) {
      // Si se pagó parcial y querían habilitar, debe quedar 'en_deuda' (no 'activo' sin saldar)
      return {
        ok: false,
        error: `Queda un saldo pendiente de ${formatoPesos(saldoFinal)}. Elegí "Habilitar con deuda" para que pueda jugar mientras abona el resto, o "Mantener pendiente".`,
      };
    }
  } else if (arancel !== null && arancel > 0 && params.nuevoEstado === "activo") {
    // Verificar si ya tiene todo pagado en Tesorería antes de aprobar como 'activo'
    if (player.inscripcion_charge_id) {
      const [{ data: cRow }, { data: pagosRow }] = await Promise.all([
        admin
          .from("treasury_charges")
          .select("monto")
          .eq("id", player.inscripcion_charge_id)
          .single(),
        admin
          .from("treasury_payments")
          .select("monto")
          .eq("charge_id", player.inscripcion_charge_id)
          .eq("status", "aprobado"),
      ]);
      const pagado = redondear(
        (pagosRow ?? []).reduce((s, p) => s + Number(p.monto ?? 0), 0)
      );
      const saldoActual = cRow ? Math.max(0, redondear(Number(cRow.monto) - pagado)) : arancel;
      if (saldoActual > 0) {
        return {
          ok: false,
          error: `Todavía falta abonar ${formatoPesos(saldoActual)}. Registrá el cobro o elegí "Habilitar con deuda".`,
        };
      }
    } else {
      return {
        ok: false,
        error: `Esta inscripción tiene arancel de ${formatoPesos(arancel)}. Registrá el cobro o generá el cargo en Tesorería antes de aprobar.`,
      };
    }
  }

  const updatePlayer: Record<string, unknown> = { status: params.nuevoEstado };
  if (params.motivo?.trim()) {
    updatePlayer.motivo_resolucion = params.motivo.trim();
  }

  const { error: dbError } = await admin
    .from("players")
    .update(updatePlayer)
    .eq("id", params.playerId);

  if (dbError) {
    return { ok: false, error: `Error al actualizar estado del jugador: ${dbError.message}` };
  }

  if (clubId) {
    const estadoLabels: Record<string, string> = {
      activo: "APROBADA (Habilitado para competir)",
      en_deuda: "EN DEUDA (Habilitado para competir con cargo pendiente en Tesorería)",
      denegado: "DENEGADA (No habilitado para encuentros)",
      pendiente: "EN REVISIÓN (No habilitado para encuentros hasta completar auditoría)",
    };
    const partes: string[] = [
      `📋 Inscripción de jugador: La federación actualizó a ${player.last_name}, ${player.first_name} a ${estadoLabels[params.nuevoEstado]}.`,
    ];
    if (reciboEmitido && montoCobrar > 0) {
      partes.push(`Cobro registrado en Tesorería por ${formatoPesos(montoCobrar)} (Recibo ${reciboEmitido}).`);
    }
    if (saldoFinal > 0) {
      partes.push(`Saldo pendiente: ${formatoPesos(saldoFinal)} (disponible en Finanzas para el siguiente pago).`);
    }
    if (params.motivo?.trim()) {
      partes.push(`Observación: ${params.motivo.trim()}`);
    }
    await avisarClub(clubId, partes.join(" "), user.id);
  }

  revalidarTramites();
  revalidatePath("/admin/tramites");
  revalidatePath("/admin/tesoreria");
  revalidatePath("/admin/tesoreria/movimientos");
  revalidatePath("/admin/equipos");
  revalidatePath("/club/planteles");
  revalidatePath("/club/finanzas");
  revalidatePath("/club/dashboard");
  return { ok: true, recibo: reciboEmitido, saldoRestante: saldoFinal };
}
