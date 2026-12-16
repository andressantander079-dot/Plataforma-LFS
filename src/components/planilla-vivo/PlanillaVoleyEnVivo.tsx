"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Minus,
  Timer,
  ArrowRightLeft,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Shield,
  Palette,
  Radio,
  FileBadge,
  BarChart3,
  Undo2,
  X,
  Trophy,
  Maximize2,
  Minimize2,
  Lock,
  UserCheck,
  Crown,
  Pencil,
  Check,
  ShieldAlert,
  PauseCircle,
  Flag,
} from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import { createLfsClient } from "@/lib/infrastructure/supabase/client";
import { useMatchPreflight } from "@/hooks/useMatchPreflight";
import { CanchaVoley, colorContrasteTexto } from "./CanchaVoley";
import type { DatosCuerpoArbitralPlanilla } from "./ModalArbitrosPlanilla";
import {
  ChecklistPrePartidoVoley,
  type ItemChecklistPrePartido,
} from "./ChecklistPrePartidoVoley";
import {
  ModalFirmasDtPrePartido,
  type FirmasDtPrePartidoEstado,
} from "./ModalFirmasDtPrePartido";
import type {
  PayloadFinalizacionVoley,
  PayloadHomologacionAdminVoley,
} from "./ModalFinalizacionVoley";

const ModalFinalizacionVoley = dynamic(
  () => import("./ModalFinalizacionVoley").then((m) => m.ModalFinalizacionVoley),
  { ssr: false }
);
const ModalTipoPunto = dynamic(
  () => import("./ModalTipoPunto").then((m) => m.ModalTipoPunto),
  { ssr: false }
);
const ModalR5Voley = dynamic(
  () => import("./ModalR5Voley").then((m) => m.ModalR5Voley),
  { ssr: false }
);
const ModalArbitrosPlanilla = dynamic(
  () => import("./ModalArbitrosPlanilla").then((m) => m.ModalArbitrosPlanilla),
  { ssr: false }
);
const ModalColoresCamiseta = dynamic(
  () => import("./ModalColoresCamiseta").then((m) => m.ModalColoresCamiseta),
  { ssr: false }
);
import {
  DURACION_DESCANSO_SET_SEG,
  DURACION_TIEMPO_VOLEY_SEG,
  MAX_DESTACADOS_PARTIDO,
  MAX_SUSTITUCIONES_POR_SET,
  MAX_TIEMPOS_POR_SET,
  TITULARES_VOLEY,
  esCambioDeLadoTieBreak,
  evaluarCierreSetVoley,
  generarSetsWalkoverVoley,
  obtenerSacadorEnCancha,
  partidoTieneGanador,
  puedeCerrarSetVoley,
  puntajeObjetivoSet,
  rotarFormacionConReglaLibero,
  setsGanadosPorLado,
  validarPosicionLibero,
  validarSustitucionVoley,
  type EventoPuntoVoley,
  type FormatoSets,
  type HistorialCambioVoley,
  type JugadorCanchaVoley,
  type JugadorDestacadoPartido,
  type LadoEquipo,
  type OrigenPuntoVoley,
  type SetVoley,
  type TipoSancionFivb,
} from "@/lib/core/rules/voleyRules";
import { homologateMatchSheetAction } from "@/lib/actions/homologateAction";
import {
  actualizarJugadorPlanillaVoleyAction,
  confirmarCuerpoArbitralVoleyAction,
  cerrarSetVoleyAction,
  deshacerUltimoPuntoVoleyAction,
  finalizarPartidoVoleyConFirmasAction,
  guardarEstadoPlanillaVoley,
  iniciarPartidoVoleyAction,
  registrarPuntoVoleyAction,
  registrarSancionFivbAction,
  type ArbitroDisponibleVoley,
  type EstadoInicialPlanillaVoleyData,
} from "@/lib/actions/voley.actions";
import type { PlanillaEnVivo } from "@/lib/actions/planilla-en-vivo.actions";
import type { MapaFirmas } from "@/lib/core/rules/firmasRules";

export type EstadoInicialPlanillaVoley = EstadoInicialPlanillaVoleyData;

export interface PlanillaVoleyEnVivoProps {
  planilla: PlanillaEnVivo;
  formatoInicial?: FormatoSets;
  arbitrosDisponibles?: ArbitroDisponibleVoley[];
  estadoInicial?: EstadoInicialPlanillaVoley;
  isAdminOverride?: boolean;
}

interface SnapshotVoley {
  sets: SetVoley[];
  setIdx: number;
  posHome: (JugadorCanchaVoley | null)[];
  posAway: (JugadorCanchaVoley | null)[];
  benchHome: JugadorCanchaVoley[];
  benchAway: JugadorCanchaVoley[];
  servingTeam: LadoEquipo | null;
  reemplazosLiberoHome: Record<string, string>;
  reemplazosLiberoAway: Record<string, string>;
  ultimoEventoId?: string;
}

function normalizarPosiciones(
  lista: (JugadorCanchaVoley | null)[] | undefined
): (JugadorCanchaVoley | null)[] {
  const base: (JugadorCanchaVoley | null)[] = Array(6).fill(null);
  if (!Array.isArray(lista)) return base;
  return base.map((_, i) => lista[i] ?? null);
}

function excluirEnCancha(
  roster: JugadorCanchaVoley[],
  enCancha: (JugadorCanchaVoley | null)[] | undefined
): JugadorCanchaVoley[] {
  if (!Array.isArray(enCancha)) return roster;
  const ids = new Set(enCancha.filter((p): p is JugadorCanchaVoley => Boolean(p)).map((p) => p.id));
  return roster.filter((j) => !ids.has(j.id));
}

function obtenerDorsalesRepetidos(roster: JugadorCanchaVoley[]): number[] {
  const conteo = new Map<number, number>();
  for (const j of roster) {
    conteo.set(j.numero, (conteo.get(j.numero) ?? 0) + 1);
  }
  return Array.from(conteo.entries())
    .filter(([, cant]) => cant > 1)
    .map(([num]) => num)
    .sort((a, b) => a - b);
}

/**
 * PLANILLA DE VOLEIBOL EN VIVO ULTRA PREMIUM — FVF 2027
 * -----------------------------------------------------
 * - Modal obligatorio de designación del Cuerpo Arbitral al entrar si aún no se confirmó.
 * - Checklist Pre-Partido interactivo con barra de progreso y resolución en 1 clic.
 * - Edición en vivo de dorsales (#1–99) y designación de Capitán (C) en sidebars y cancha.
 * - Selector de colores de camiseta primario y secundario (16 presets + color libre).
 * - Sidebars de planteles colapsables en ambos costados (En cancha + Banco).
 * - Regla automática obligatoria del Líbero en Z4 y modal inteligente de 5 tipos de punto.
 */
export function PlanillaVoleyEnVivo({
  planilla,
  formatoInicial = 5,
  arbitrosDisponibles = [],
  estadoInicial,
  isAdminOverride = false,
}: PlanillaVoleyEnVivoProps) {
  const router = useRouter();
  const modoSecretaria = Boolean(isAdminOverride || planilla.esAdmin);

  // Cierre oficial completado en esta sesión (tras firmar el Modal de Finalización)
  const [cierreOficialConfirmado, setCierreOficialConfirmado] = useState(false);

  // Estados de cierre por Suspensión / W.O. y auto-inicio tras firmas DT
  const [autoIniciarTrasDt, setAutoIniciarTrasDt] = useState(false);
  const [modoCierreModal, setModoCierreModal] = useState<"normal" | "wo" | "suspendido">("normal");
  const [observacionesCierre, setObservacionesCierre] = useState<string>(
    planilla.observaciones ?? ""
  );
  const [ausenteTeamIdWo, setAusenteTeamIdWo] = useState<string | null>(null);
  const [woModalAbierto, setWoModalAbierto] = useState(false);
  const [woEquipoAusente, setWoEquipoAusente] = useState<LadoEquipo | null>(null);
  const [woObservacionesInput, setWoObservacionesInput] = useState("");

  const soloLecturaBase =
    (!modoSecretaria && planilla.sheetStatus === "aprobada") || !planilla.puedeCargar;
  const soloLectura = soloLecturaBase || (cierreOficialConfirmado && !modoSecretaria);

  const finalizadoInicial =
    planilla.statusPartido === "jugado" ||
    planilla.statusPartido === "finalizado" ||
    planilla.sheetStatus === "aprobada";

  const staffConfirmadoInicial = Boolean(
    planilla.staffConfirmado || estadoInicial?.staffConfirmado
  );

  // Estado del cuerpo arbitral (1er Árbitro, 2do Árbitro, Planillero)
  const [staffConfirmado, setStaffConfirmado] = useState<boolean>(staffConfirmadoInicial);
  const [cuerpoArbitral, setCuerpoArbitral] = useState<DatosCuerpoArbitralPlanilla>(() => {
    const segundoInicial =
      estadoInicial?.staffArbitral?.segundoArbitroNombre ??
      planilla.oficiales.find((o) => o.rol === "segundo_arbitro" && o.estado === "aceptada")
        ?.nombre ??
      "";
    const planilleroInicial =
      estadoInicial?.staffArbitral?.planilleroNombre ??
      (planilla.cuerpoTecnico?.planilleroNombre ||
        planilla.oficiales.find((o) => o.rol === "planillero" && o.estado === "aceptada")?.nombre ||
        "");
    return {
      arbitroPrincipalId:
        estadoInicial?.staffArbitral?.arbitroPrincipalId ?? planilla.arbitroPrincipalId ?? null,
      arbitroPrincipalNombre:
        estadoInicial?.staffArbitral?.arbitroPrincipalNombre ??
        planilla.arbitroPrincipalNombre ??
        "",
      segundoArbitroNombre: segundoInicial,
      planilleroNombre: planilleroInicial,
    };
  });

  const [modalArbitrosAbierto, setModalArbitrosAbierto] = useState<boolean>(
    !staffConfirmadoInicial && planilla.puedeCargar && !soloLectura && !finalizadoInicial
  );
  const [guardandoArbitros, setGuardandoArbitros] = useState(false);

  const modalArbitrosObligatorio =
    !staffConfirmado && planilla.puedeCargar && !soloLectura && !finalizadoInicial;
  const bloquearFondoPorArbitros = modalArbitrosAbierto && modalArbitrosObligatorio;

  // Mapear convocados iniciales de Supabase a jugadores de voleibol
  const inicialesHome = useMemo<JugadorCanchaVoley[]>(
    () =>
      planilla.convocados
        .filter((c) => c.teamId === planilla.homeTeamId)
        .map((c, idx) => ({
          id: c.playerId,
          nombre: c.nombre,
          numero: c.numero ?? idx + 1,
          esCapitan: planilla.capitanLocalId === c.playerId,
        }))
        .sort((a, b) => a.numero - b.numero),
    [planilla.convocados, planilla.homeTeamId, planilla.capitanLocalId]
  );

  const inicialesAway = useMemo<JugadorCanchaVoley[]>(
    () =>
      planilla.convocados
        .filter((c) => c.teamId === planilla.awayTeamId)
        .map((c, idx) => ({
          id: c.playerId,
          nombre: c.nombre,
          numero: c.numero ?? idx + 1,
          esCapitan: planilla.capitanVisitanteId === c.playerId,
        }))
        .sort((a, b) => a.numero - b.numero),
    [planilla.convocados, planilla.awayTeamId, planilla.capitanVisitanteId]
  );

  // Sidebars colapsables (para maximizar la cancha)
  const [sidebarIzqAbierto, setSidebarIzqAbierto] = useState(true);
  const [sidebarDerAbierto, setSidebarDerAbierto] = useState(true);

  // Estado del partido de voleibol
  const [formatoSets, setFormatoSets] = useState<FormatoSets>(formatoInicial);
  const [enVivo, setEnVivo] = useState(
    planilla.statusPartido === "en_curso" ||
      planilla.liveStatus === "primer_tiempo" ||
      planilla.liveStatus === "entretiempo" ||
      planilla.liveStatus === "segundo_tiempo" ||
      planilla.liveStatus === "finalizado" ||
      finalizadoInicial
  );
  const [sets, setSets] = useState<SetVoley[]>(() =>
    estadoInicial?.sets && estadoInicial.sets.length > 0
      ? estadoInicial.sets
      : [{ numero: 1, home: 0, away: 0, finalizado: false }]
  );
  const [setIdx, setSetIdx] = useState(() => {
    const total = estadoInicial?.sets?.length ?? 0;
    const idx = estadoInicial?.currentSetIdx;
    return typeof idx === "number" && idx >= 0 && idx < Math.max(total, 1) ? idx : 0;
  });
  const [posHome, setPosHome] = useState<(JugadorCanchaVoley | null)[]>(() =>
    normalizarPosiciones(estadoInicial?.posHome)
  );
  const [posAway, setPosAway] = useState<(JugadorCanchaVoley | null)[]>(() =>
    normalizarPosiciones(estadoInicial?.posAway)
  );
  const [benchHome, setBenchHome] = useState<JugadorCanchaVoley[]>(() =>
    estadoInicial?.benchHome ?? excluirEnCancha(inicialesHome, estadoInicial?.posHome)
  );
  const [benchAway, setBenchAway] = useState<JugadorCanchaVoley[]>(() =>
    estadoInicial?.benchAway ?? excluirEnCancha(inicialesAway, estadoInicial?.posAway)
  );
  const [servingTeam, setServingTeam] = useState<LadoEquipo | null>(() =>
    estadoInicial?.servingTeam !== undefined ? estadoInicial.servingTeam : "home"
  );
  const [reemplazosLiberoHome, setReemplazosLiberoHome] = useState<Record<string, string>>({});
  const [reemplazosLiberoAway, setReemplazosLiberoAway] = useState<Record<string, string>>({});
  const [timeouts, setTimeouts] = useState({ home: 0, away: 0 });
  const [subsCount, setSubsCount] = useState({ home: 0, away: 0 });
  const [subHistory, setSubHistory] = useState<HistorialCambioVoley[]>([]);
  const [eventosPunto, setEventosPunto] = useState<EventoPuntoVoley[]>(
    () => estadoInicial?.pointEvents ?? []
  );
  const [historialUndo, setHistorialUndo] = useState<SnapshotVoley[]>([]);
  const [cambioLadoManual, setCambioLadoManual] = useState(false);

  // Firmas digitales (DTs pre-partido + finales), confirmaciones de convocatoria en tiempo real
  const [firmasOverride, setFirmasOverride] = useState<MapaFirmas>({});
  const [modalDtAbierto, setModalDtAbierto] = useState(false);
  const [confirmacionRealtime, setConfirmacionRealtime] = useState({
    local: false,
    visitante: false,
  });
  const [iniciandoPartido, setIniciandoPartido] = useState(false);
  const [cerrandoSet, setCerrandoSet] = useState(false);
  const [deshaciendo, setDeshaciendo] = useState(false);
  const [modalFinalAbierto, setModalFinalAbierto] = useState<boolean>(() => {
    const hayGanador = Boolean(
      partidoTieneGanador(estadoInicial?.sets ?? [], formatoInicial)
    );
    return (
      hayGanador &&
      !finalizadoInicial &&
      !soloLecturaBase &&
      staffConfirmadoInicial &&
      Boolean(estadoInicial?.pendienteCierreFinal)
    );
  });

  const [prevConvocados, setPrevConvocados] = useState({
    home: inicialesHome,
    away: inicialesAway,
  });
  // Reflejar en vivo nuevas convocatorias confirmadas por los clubes (sin recargar la página)
  if (prevConvocados.home !== inicialesHome || prevConvocados.away !== inicialesAway) {
    setPrevConvocados({ home: inicialesHome, away: inicialesAway });
    const idsHome = new Set([
      ...posHome.filter((p): p is JugadorCanchaVoley => Boolean(p)).map((p) => p.id),
      ...benchHome.map((b) => b.id),
    ]);
    const idsAway = new Set([
      ...posAway.filter((p): p is JugadorCanchaVoley => Boolean(p)).map((p) => p.id),
      ...benchAway.map((b) => b.id),
    ]);
    const nuevosHome = inicialesHome.filter((j) => !idsHome.has(j.id));
    const nuevosAway = inicialesAway.filter((j) => !idsAway.has(j.id));
    if (nuevosHome.length > 0) {
      setBenchHome([...benchHome, ...nuevosHome].sort((a, b) => a.numero - b.numero));
    }
    if (nuevosAway.length > 0) {
      setBenchAway([...benchAway, ...nuevosAway].sort((a, b) => a.numero - b.numero));
    }
  }

  // Colores dinámicos de camiseta (primario + secundario por equipo)
  const [colorLocalPrimario, setColorLocalPrimario] = useState<string>(
    estadoInicial?.teamColors?.home?.[0] || planilla.colorLocal || "#1A2A44"
  );
  const [colorLocalSecundario, setColorLocalSecundario] = useState<string>(
    estadoInicial?.teamColors?.home?.[1] || "#F97316"
  );
  const [colorVisitantePrimario, setColorVisitantePrimario] = useState<string>(
    estadoInicial?.teamColors?.away?.[0] || planilla.colorVisitante || "#F97316"
  );
  const [colorVisitanteSecundario, setColorVisitanteSecundario] = useState<string>(
    estadoInicial?.teamColors?.away?.[1] || "#1A2A44"
  );

  const coloresEquipo = useMemo<{ home: [string, string]; away: [string, string] }>(
    () => ({
      home: [colorLocalPrimario, colorLocalSecundario],
      away: [colorVisitantePrimario, colorVisitanteSecundario],
    }),
    [colorLocalPrimario, colorLocalSecundario, colorVisitantePrimario, colorVisitanteSecundario]
  );
  const [editandoColor, setEditandoColor] = useState<LadoEquipo | null>(null);

  // Edición rápida de dorsal (#) en sidebar o modal de jugador
  const [editandoDorsalSidebar, setEditandoDorsalSidebar] = useState<{
    lado: LadoEquipo;
    playerId: string;
    valor: string;
  } | null>(null);
  const [dorsalModalValor, setDorsalModalValor] = useState<string>("");
  const [guardandoJugadorId, setGuardandoJugadorId] = useState<string | null>(null);

  // Modal rápido de selección de capitán (desde checklist)
  const [modalCapitanEquipo, setModalCapitanEquipo] = useState<LadoEquipo | null>(null);

  // Modales operativos
  const [modalR5Equipo, setModalR5Equipo] = useState<LadoEquipo | null>(null);
  const [modalPuntoEquipo, setModalPuntoEquipo] = useState<LadoEquipo | null>(null);
  const [jugadorAccion, setJugadorAccion] = useState<{
    jugador: JugadorCanchaVoley;
    team: LadoEquipo;
  } | null>(null);
  const [modoSubModal, setModoSubModal] = useState<"regular" | "libero" | null>(null);

  // Temporizador de tiempo muerto (30s) y descanso entre sets (3m)
  const [timerModal, setTimerModal] = useState<{
    tipo: "home" | "away" | "descanso";
    restante: number;
    minimizado: boolean;
  } | null>(null);

  // Avisos flotantes (regla líbero Z4, cambio de lado tie-break, guardado)
  const [avisoToast, setAvisoToast] = useState<{ tipo: "info" | "alerta" | "ok"; texto: string } | null>(
    null
  );
  const [guardando, setGuardando] = useState(false);

  const notificar = (tipo: "info" | "alerta" | "ok", texto: string) => {
    setAvisoToast({ tipo, texto });
    setTimeout(() => {
      setAvisoToast((actual) => (actual?.texto === texto ? null : actual));
    }, 4800);
  };

  // Cuenta regresiva del temporizador activo
  useEffect(() => {
    if (!timerModal || timerModal.restante <= 0) return;
    const id = setInterval(() => {
      setTimerModal((prev) =>
        prev && prev.restante > 0 ? { ...prev, restante: prev.restante - 1 } : prev
      );
    }, 1000);
    return () => clearInterval(id);
  }, [timerModal]);

  const setActual = sets[setIdx] ?? sets[0];
  const isSidesSwapped = (setIdx % 2 !== 0) !== cambioLadoManual;
  const setsGanados = useMemo(() => setsGanadosPorLado(sets), [sets]);
  const ganadorPartido = useMemo(() => partidoTieneGanador(sets, formatoSets), [sets, formatoSets]);
  const partidoCerradoOficial = finalizadoInicial || cierreOficialConfirmado;
  const partidoFinalizado = partidoCerradoOficial || Boolean(ganadorPartido);
  // Partido definido en cancha (ej. 2-0 en Bo3) pero aún sin firmas ni cierre oficial
  const partidoDefinidoPendiente = Boolean(ganadorPartido) && !partidoCerradoOficial;
  const canchaExpandida = !sidebarIzqAbierto && !sidebarDerAbierto;

  // Evaluación pura del cierre del set actual (Bo3 2-0 / 2-1, Bo5 3-x)
  const evalCierre = useMemo(() => {
    const previos = setsGanadosPorLado(sets.filter((_, i) => i !== setIdx));
    return evaluarCierreSetVoley({
      setsGanadosLocalPrevios: previos.home,
      setsGanadosVisitantePrevios: previos.away,
      bestOfSets: formatoSets,
      setNumeroActual: setActual.numero,
      puntosLocalActual: setActual.home,
      puntosVisitanteActual: setActual.away,
    });
  }, [sets, setIdx, formatoSets, setActual.numero, setActual.home, setActual.away]);

  const firmas = useMemo<MapaFirmas>(
    () => ({
      ...(estadoInicial?.firmas ?? {}),
      ...(planilla.firmas ?? {}),
      ...firmasOverride,
    }),
    [estadoInicial?.firmas, planilla.firmas, firmasOverride]
  );

  const confirmadaLocalEfectiva =
    Boolean(planilla.convocatoriaConfirmadaLocal) ||
    Boolean(planilla.confirmadaLocal) ||
    confirmacionRealtime.local;
  const confirmadaVisitanteEfectiva =
    Boolean(planilla.convocatoriaConfirmadaVisitante) ||
    Boolean(planilla.confirmadaVisitante) ||
    confirmacionRealtime.visitante;

  // Realtime: cuando un club confirma su convocatoria (o cambian titulares / estado del partido)
  // la planilla se actualiza sin recargar la página.
  const ultimoEstadoMatchRef = useRef<string>(`${planilla.statusPartido}|${planilla.liveStatus}`);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const programarRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 1000);
    };

    let supabase: ReturnType<typeof createLfsClient>;
    try {
      supabase = createLfsClient();
    } catch {
      return;
    }

    let canal = supabase
      .channel(`planilla-voley-${planilla.matchId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "match_sheets",
          filter: `match_id=eq.${planilla.matchId}`,
        },
        (payload) => {
          const fila = payload.new as {
            confirmada_local?: string | null;
            confirmada_visitante?: string | null;
          } | null;
          if (fila && typeof fila === "object") {
            setConfirmacionRealtime((prev) => ({
              local: prev.local || Boolean(fila.confirmada_local),
              visitante: prev.visitante || Boolean(fila.confirmada_visitante),
            }));
          }
          programarRefresh();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "matches",
          filter: `id=eq.${planilla.matchId}`,
        },
        (payload) => {
          const fila = payload.new as { status?: string; live_status?: string } | null;
          const firmaEstado = `${fila?.status ?? ""}|${fila?.live_status ?? ""}`;
          if (ultimoEstadoMatchRef.current !== firmaEstado) {
            ultimoEstadoMatchRef.current = firmaEstado;
            programarRefresh();
          }
        }
      );

    if (planilla.sheetId) {
      canal = canal.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "match_sheet_players",
          filter: `sheet_id=eq.${planilla.sheetId}`,
        },
        programarRefresh
      );
    }

    canal.subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(canal);
    };
  }, [planilla.matchId, planilla.sheetId, router]);

  const fullRosterHome = useMemo(
    () =>
      [...posHome.filter((p): p is JugadorCanchaVoley => Boolean(p)), ...benchHome]
        .filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i)
        .sort((a, b) => a.numero - b.numero),
    [posHome, benchHome]
  );

  const fullRosterAway = useMemo(
    () =>
      [...posAway.filter((p): p is JugadorCanchaVoley => Boolean(p)), ...benchAway]
        .filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i)
        .sort((a, b) => a.numero - b.numero),
    [posAway, benchAway]
  );

  const repetidosHome = useMemo(() => obtenerDorsalesRepetidos(fullRosterHome), [fullRosterHome]);
  const repetidosAway = useMemo(() => obtenerDorsalesRepetidos(fullRosterAway), [fullRosterAway]);

  // Snapshot serializable que se persiste en matches.sheet_data (rotación, bancos, eventos, staff)
  const armarSheetData = (p: {
    sets: SetVoley[];
    setIdx: number;
    serving: LadoEquipo | null;
    posHome: (JugadorCanchaVoley | null)[];
    posAway: (JugadorCanchaVoley | null)[];
    benchHome: JugadorCanchaVoley[];
    benchAway: JugadorCanchaVoley[];
    eventos: EventoPuntoVoley[];
    colores?: { home: [string, string]; away: [string, string] };
  }): Record<string, unknown> => ({
    formatoSets,
    sets: p.sets,
    currentSetIdx: p.setIdx,
    servingTeam: p.serving,
    posHome: p.posHome,
    posAway: p.posAway,
    benchHome: p.benchHome,
    benchAway: p.benchAway,
    teamColors: p.colores ?? coloresEquipo,
    pointEvents: p.eventos,
    staffConfirmado,
    staffArbitral: cuerpoArbitral,
  });

  const saqueTeamIdDe = (lado: LadoEquipo | null): string | null =>
    lado === "home" ? planilla.homeTeamId : lado === "away" ? planilla.awayTeamId : null;

  // Sincronización con Supabase
  const sincronizarConServidor = async (
    nextSets: SetVoley[],
    nextSetIdx: number,
    nextServing: LadoEquipo | null,
    nextPosHome: (JugadorCanchaVoley | null)[],
    nextPosAway: (JugadorCanchaVoley | null)[],
    nextBenchHome: JugadorCanchaVoley[],
    nextBenchAway: JugadorCanchaVoley[],
    nextEventos: EventoPuntoVoley[],
    statusOpcional?: string,
    coloresOverride?: { home: [string, string]; away: [string, string] }
  ) => {
    setGuardando(true);
    await guardarEstadoPlanillaVoley({
      matchId: planilla.matchId,
      formatoSets,
      setActual: nextSetIdx + 1,
      saqueTeamId: saqueTeamIdDe(nextServing),
      sets: nextSets,
      homeTeamId: planilla.homeTeamId,
      awayTeamId: planilla.awayTeamId,
      statusPartido: statusOpcional,
      sheetData: armarSheetData({
        sets: nextSets,
        setIdx: nextSetIdx,
        serving: nextServing,
        posHome: nextPosHome,
        posAway: nextPosAway,
        benchHome: nextBenchHome,
        benchAway: nextBenchAway,
        eventos: nextEventos,
        colores: coloresOverride,
      }),
    });
    setGuardando(false);
  };

  // Confirmar cuerpo arbitral (1er Árbitro, 2do Árbitro, Planillero)
  const confirmarCuerpoArbitral = async (datos: DatosCuerpoArbitralPlanilla) => {
    setGuardandoArbitros(true);
    const res = await confirmarCuerpoArbitralVoleyAction({
      matchId: planilla.matchId,
      arbitroPrincipalId: datos.arbitroPrincipalId,
      arbitroPrincipalNombre: datos.arbitroPrincipalNombre,
      segundoArbitroNombre: datos.segundoArbitroNombre,
      planilleroNombre: datos.planilleroNombre,
    });
    setGuardandoArbitros(false);

    if (!res.ok) {
      notificar("alerta", res.error);
      return;
    }

    setCuerpoArbitral(datos);
    setStaffConfirmado(true);
    setModalArbitrosAbierto(false);
    notificar(
      "ok",
      `Cuerpo arbitral confirmado · 1er Árbitro: ${datos.arbitroPrincipalNombre}.`
    );
  };

  // Actualizar número de camiseta (#1–99) en vivo con persistencia
  const guardarDorsalJugador = async (
    lado: LadoEquipo,
    playerId: string,
    numeroRaw: string
  ): Promise<boolean> => {
    const parsed = Number.parseInt(numeroRaw.trim(), 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 99) {
      notificar("alerta", "El número de camiseta debe ser un entero entre 1 y 99.");
      return false;
    }

    const esLocal = lado === "home";
    const rosterPrev = esLocal ? fullRosterHome : fullRosterAway;
    const jugadorTarget = rosterPrev.find((p) => p.id === playerId);
    if (!jugadorTarget) return false;

    if (jugadorTarget.numero === parsed) {
      setEditandoDorsalSidebar(null);
      return true;
    }

    const actualizarLista = <T extends JugadorCanchaVoley | null>(lista: T[]): T[] =>
      lista.map((p) => (p && p.id === playerId ? ({ ...p, numero: parsed } as T) : p));

    const nextPosHome = esLocal ? actualizarLista(posHome) : posHome;
    const nextPosAway = !esLocal ? actualizarLista(posAway) : posAway;
    const nextBenchHome = esLocal
      ? actualizarLista(benchHome).sort((a, b) => a.numero - b.numero)
      : benchHome;
    const nextBenchAway = !esLocal
      ? actualizarLista(benchAway).sort((a, b) => a.numero - b.numero)
      : benchAway;

    setPosHome(nextPosHome);
    setPosAway(nextPosAway);
    setBenchHome(nextBenchHome);
    setBenchAway(nextBenchAway);
    setEditandoDorsalSidebar(null);

    if (jugadorAccion && jugadorAccion.jugador.id === playerId) {
      setJugadorAccion((prev) =>
        prev ? { ...prev, jugador: { ...prev.jugador, numero: parsed } } : null
      );
      setDorsalModalValor(String(parsed));
    }

    const otroConMismoDorsal = rosterPrev.find(
      (p) => p.id !== playerId && p.numero === parsed
    );
    const nombreEquipo = esLocal ? planilla.local : planilla.visitante;

    setGuardandoJugadorId(playerId);
    const teamId = esLocal ? planilla.homeTeamId : planilla.awayTeamId;
    const res = await actualizarJugadorPlanillaVoleyAction({
      matchId: planilla.matchId,
      teamId,
      playerId,
      numeroCamiseta: parsed,
    });
    setGuardandoJugadorId(null);

    if (!res.ok) {
      notificar("alerta", res.error);
    } else if (otroConMismoDorsal) {
      notificar(
        "alerta",
        `Atención: #${parsed} está repetido en ${nombreEquipo} (también lo tiene ${otroConMismoDorsal.nombre}).`
      );
    } else {
      notificar("ok", `Dorsal actualizado: #${parsed} ${jugadorTarget.nombre}.`);
    }

    await sincronizarConServidor(
      sets,
      setIdx,
      servingTeam,
      nextPosHome,
      nextPosAway,
      nextBenchHome,
      nextBenchAway,
      eventosPunto
    );
    return true;
  };

  // Designar único capitán (C) del equipo en vivo con persistencia
  const designarCapitanEquipo = async (lado: LadoEquipo, playerId: string) => {
    const esLocal = lado === "home";
    const rosterPrev = esLocal ? fullRosterHome : fullRosterAway;
    const jugadorTarget = rosterPrev.find((p) => p.id === playerId);
    if (!jugadorTarget) return;

    const marcarEnLista = <T extends JugadorCanchaVoley | null>(lista: T[]): T[] =>
      lista.map((p) => (p ? ({ ...p, esCapitan: p.id === playerId } as T) : p));

    const nextPosHome = esLocal ? marcarEnLista(posHome) : posHome;
    const nextPosAway = !esLocal ? marcarEnLista(posAway) : posAway;
    const nextBenchHome = esLocal ? marcarEnLista(benchHome) : benchHome;
    const nextBenchAway = !esLocal ? marcarEnLista(benchAway) : benchAway;

    setPosHome(nextPosHome);
    setPosAway(nextPosAway);
    setBenchHome(nextBenchHome);
    setBenchAway(nextBenchAway);

    if (jugadorAccion && jugadorAccion.team === lado) {
      setJugadorAccion((prev) =>
        prev
          ? {
              ...prev,
              jugador: { ...prev.jugador, esCapitan: prev.jugador.id === playerId },
            }
          : null
      );
    }

    setGuardandoJugadorId(playerId);
    const teamId = esLocal ? planilla.homeTeamId : planilla.awayTeamId;
    const res = await actualizarJugadorPlanillaVoleyAction({
      matchId: planilla.matchId,
      teamId,
      playerId,
      marcarComoCapitan: true,
    });
    setGuardandoJugadorId(null);

    const nombreEquipo = esLocal ? planilla.local : planilla.visitante;
    if (!res.ok) {
      notificar("alerta", res.error);
    } else {
      notificar(
        "ok",
        `Capitán de ${nombreEquipo}: #${jugadorTarget.numero} ${jugadorTarget.nombre} (C).`
      );
    }

    await sincronizarConServidor(
      sets,
      setIdx,
      servingTeam,
      nextPosHome,
      nextPosAway,
      nextBenchHome,
      nextBenchAway,
      eventosPunto
    );
  };

  // Confirmar colores primario + secundario desde ModalColoresCamiseta
  const confirmarColoresCamiseta = async (
    lado: LadoEquipo,
    primario: string,
    secundario: string
  ) => {
    const nextColors: { home: [string, string]; away: [string, string] } =
      lado === "home"
        ? { home: [primario, secundario], away: [colorVisitantePrimario, colorVisitanteSecundario] }
        : { home: [colorLocalPrimario, colorLocalSecundario], away: [primario, secundario] };

    if (lado === "home") {
      setColorLocalPrimario(primario);
      setColorLocalSecundario(secundario);
    } else {
      setColorVisitantePrimario(primario);
      setColorVisitanteSecundario(secundario);
    }
    setEditandoColor(null);

    notificar(
      "ok",
      `Colores de camiseta actualizados para ${lado === "home" ? planilla.local : planilla.visitante}.`
    );

    await sincronizarConServidor(
      sets,
      setIdx,
      servingTeam,
      posHome,
      posAway,
      benchHome,
      benchAway,
      eventosPunto,
      undefined,
      nextColors
    );
  };

  // Checklist Pre-Partido FVF (interactivo con resolución en 1 clic)
  const checklistItems = useMemo<ItemChecklistPrePartido[]>(() => {
    const r5HomeOk = posHome.filter(Boolean).length === TITULARES_VOLEY;
    const r5AwayOk = posAway.filter(Boolean).length === TITULARES_VOLEY;
    const capHomeJugador = fullRosterHome.find((p) => p.esCapitan) ?? null;
    const capAwayJugador = fullRosterAway.find((p) => p.esCapitan) ?? null;
    const capHome = Boolean(capHomeJugador);
    const capAway = Boolean(capAwayJugador);
    const numHomeOk = repetidosHome.length === 0;
    const numAwayOk = repetidosAway.length === 0;
    const arbitroOk = Boolean(
      (staffConfirmado && cuerpoArbitral.arbitroPrincipalNombre.trim()) ||
        cuerpoArbitral.arbitroPrincipalId
    );
    const confLocal = confirmadaLocalEfectiva;
    const confVisit = confirmadaVisitanteEfectiva;
    // Verificado si ambos clubes confirmaron, o si ya se resolvió en mesa (6 titulares R5 / partido en curso o cerrado)
    const convResueltoEnMesa = enVivo || partidoFinalizado || (r5HomeOk && r5AwayOk);
    const convOk = (confLocal && confVisit) || convResueltoEnMesa;

    const faltantesR5: string[] = [];
    if (!r5HomeOk) faltantesR5.push(planilla.local);
    if (!r5AwayOk) faltantesR5.push(planilla.visitante);

    const faltantesCap: string[] = [];
    if (!capHome) faltantesCap.push(planilla.local);
    if (!capAway) faltantesCap.push(planilla.visitante);

    const detalleRepetidos: string[] = [];
    if (!numHomeOk) {
      detalleRepetidos.push(`${planilla.local}: ${repetidosHome.map((n) => `#${n}`).join(", ")}`);
    }
    if (!numAwayOk) {
      detalleRepetidos.push(`${planilla.visitante}: ${repetidosAway.map((n) => `#${n}`).join(", ")}`);
    }

    return [
      {
        clave: "conv",
        titulo: "Convocatorias confirmadas",
        detalle: convOk
          ? confLocal && confVisit
            ? "Ambos clubes confirmaron su lista oficial"
            : enVivo || partidoFinalizado
              ? "Convocatorias validadas en mesa (partido en curso o finalizado)"
              : "Resuelto en mesa · 6 titulares R5 cargados en ambos equipos"
          : `Pendiente: ${[!confLocal ? planilla.local : null, !confVisit ? planilla.visitante : null].filter(Boolean).join(" y ")}`,
        ok: convOk,
      },
      {
        clave: "arb",
        titulo: "1er Árbitro designado",
        detalle: arbitroOk
          ? `1er: ${cuerpoArbitral.arbitroPrincipalNombre || "Designado"}${
              cuerpoArbitral.segundoArbitroNombre
                ? ` · 2do: ${cuerpoArbitral.segundoArbitroNombre}`
                : ""
            }`
          : "Confirmá el cuerpo arbitral para habilitar la planilla",
        ok: arbitroOk,
        accionTexto: arbitroOk ? "Editar árbitros" : "Designar árbitro",
        onAccion: () => setModalArbitrosAbierto(true),
      },
      {
        clave: "r5",
        titulo: `Formación R5 (${TITULARES_VOLEY} titulares)`,
        detalle:
          r5HomeOk && r5AwayOk
            ? "6 titulares cargados en ambos equipos"
            : `Falta cargar R5 en ${faltantesR5.join(" y ")}`,
        ok: r5HomeOk && r5AwayOk,
        accionTexto:
          r5HomeOk && r5AwayOk
            ? "Revisar R5"
            : !r5HomeOk
              ? "Cargar R5 Local"
              : "Cargar R5 Visita",
        onAccion: () => setModalR5Equipo(!r5HomeOk ? "home" : "away"),
      },
      {
        clave: "cap",
        titulo: "Capitanes marcados",
        detalle:
          capHome && capAway
            ? `L: #${capHomeJugador?.numero} · V: #${capAwayJugador?.numero}`
            : `Falta elegir capitán: ${faltantesCap.join(" y ")}`,
        ok: capHome && capAway,
        accionTexto: capHome && capAway ? "Cambiar capitán" : "Elegir capitán",
        onAccion: () => {
          const ladoObjetivo: LadoEquipo = !capHome ? "home" : "away";
          if (ladoObjetivo === "home") setSidebarIzqAbierto(true);
          else setSidebarDerAbierto(true);
          setModalCapitanEquipo(ladoObjetivo);
        },
      },
      {
        clave: "num",
        titulo: "Camisetas sin repetidos",
        detalle:
          numHomeOk && numAwayOk
            ? "Todos los dorsales (1–99) son únicos"
            : `Repetidos · ${detalleRepetidos.join(" | ")}`,
        ok: numHomeOk && numAwayOk,
        accionTexto: numHomeOk && numAwayOk ? "Ver dorsales" : "Corregir dorsal",
        onAccion: () => {
          if (!numHomeOk) {
            setSidebarIzqAbierto(true);
            const dupNum = repetidosHome[0];
            const jugadorDup = fullRosterHome.find((j) => j.numero === dupNum);
            if (jugadorDup) {
              setEditandoDorsalSidebar({
                lado: "home",
                playerId: jugadorDup.id,
                valor: String(jugadorDup.numero),
              });
            }
            notificar(
              "alerta",
              `Dorsal repetido en ${planilla.local}: ${repetidosHome.map((n) => `#${n}`).join(", ")}. Editalo en el panel lateral.`
            );
          } else if (!numAwayOk) {
            setSidebarDerAbierto(true);
            const dupNum = repetidosAway[0];
            const jugadorDup = fullRosterAway.find((j) => j.numero === dupNum);
            if (jugadorDup) {
              setEditandoDorsalSidebar({
                lado: "away",
                playerId: jugadorDup.id,
                valor: String(jugadorDup.numero),
              });
            }
            notificar(
              "alerta",
              `Dorsal repetido en ${planilla.visitante}: ${repetidosAway.map((n) => `#${n}`).join(", ")}. Editalo en el panel lateral.`
            );
          } else {
            setSidebarIzqAbierto(true);
            setSidebarDerAbierto(true);
          }
        },
      },
    ];
  }, [
    posHome,
    posAway,
    fullRosterHome,
    fullRosterAway,
    repetidosHome,
    repetidosAway,
    staffConfirmado,
    cuerpoArbitral,
    confirmadaLocalEfectiva,
    confirmadaVisitanteEfectiva,
    enVivo,
    partidoFinalizado,
    planilla.local,
    planilla.visitante,
  ]);

  // Preflight reactivo unificado (useMatchPreflight)
  const preflight = useMatchPreflight({
    posHome,
    posAway,
    benchHome,
    benchAway,
    staff: {
      ref1: cuerpoArbitral.arbitroPrincipalNombre,
      ref2: cuerpoArbitral.segundoArbitroNombre,
      scorer: cuerpoArbitral.planilleroNombre,
      staffConfirmado,
    },
    firmas,
    convocatoriaConfirmadaLocal: confirmadaLocalEfectiva,
    convocatoriaConfirmadaVisitante: confirmadaVisitanteEfectiva,
    partidoIniciado: enVivo,
    partidoFinalizado,
  });

  // Iniciar partido en vivo desde ChecklistPrePartidoVoley
  // (si faltan firmas de DT, intercepta abriendo ModalFirmasDtPrePartido y continúa al firmar ambos)
  const iniciarPartidoEnVivo = async (saltarCheckLocalDt = false) => {
    if (iniciandoPartido || enVivo) return;
    if (!saltarCheckLocalDt && !preflight.dtSignatures) {
      const dtLocalFirmo = Boolean(firmas.dt_local?.firmo);
      const dtVisitanteFirmo = Boolean(firmas.dt_visitante?.firmo);
      const faltan = [!dtLocalFirmo ? "DT Local" : null, !dtVisitanteFirmo ? "DT Visitante" : null]
        .filter(Boolean)
        .join(" y ");
      notificar("alerta", `Falta la firma digital de ${faltan} para pasar a EN VIVO.`);
      setAutoIniciarTrasDt(true);
      setModalDtAbierto(true);
      return;
    }

    setIniciandoPartido(true);
    const res = await iniciarPartidoVoleyAction({
      matchId: planilla.matchId,
      formatoSets,
      sets,
      homeTeamId: planilla.homeTeamId,
      awayTeamId: planilla.awayTeamId,
      saqueTeamId: saqueTeamIdDe(servingTeam),
      sheetData: armarSheetData({
        sets,
        setIdx,
        serving: servingTeam,
        posHome,
        posAway,
        benchHome,
        benchAway,
        eventos: eventosPunto,
      }),
    });
    setIniciandoPartido(false);

    if (!res.ok) {
      notificar("alerta", res.error);
      if (res.faltantes && res.faltantes.length > 0) {
        setAutoIniciarTrasDt(true);
        setModalDtAbierto(true);
      }
      return;
    }

    setAutoIniciarTrasDt(false);
    setSets(res.sets);
    setEnVivo(true);
    notificar("ok", "¡Partido EN VIVO! Ya podés sumar puntos con estadística individual.");
  };

  // Suspender partido → antepone sello de suspensión y abre el wizard de cierre con firmas
  const handleSuspendMatch = () => {
    if (
      !window.confirm(
        "⚠️ ¿Estás seguro de que querés SUSPENDER este partido?\n\nDeberás detallar el motivo en las observaciones y completar las firmas de la planilla."
      )
    ) {
      return;
    }
    const hora = new Intl.DateTimeFormat("es-AR", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "America/Argentina/Buenos_Aires",
    }).format(new Date());
    const prefijo = `[PARTIDO SUSPENDIDO A LAS ${hora} HS] Razón: `;
    setObservacionesCierre((prev) => (prev.trim() ? `${prev.trim()}\n\n${prefijo}` : prefijo));
    setModoCierreModal("suspendido");
    setAusenteTeamIdWo(null);
    setModalFinalAbierto(true);
  };

  // Confirmar Walkover (W.O.) → sets 25-0 reglamentarios (2-0 o 3-0) y abre wizard de cierre
  const handleConfirmWalkover = () => {
    if (!woEquipoAusente) {
      notificar("alerta", "Seleccioná qué equipo no se presentó (ausente por W.O.).");
      return;
    }
    if (!woObservacionesInput.trim()) {
      notificar("alerta", "Completá las observaciones reglamentarias antes de confirmar el W.O.");
      return;
    }
    const ganadorWo: LadoEquipo = woEquipoAusente === "home" ? "away" : "home";
    const nombreAusente = woEquipoAusente === "home" ? planilla.local : planilla.visitante;
    const nombreGanadorWo = ganadorWo === "home" ? planilla.local : planilla.visitante;
    const setsWo = generarSetsWalkoverVoley(formatoSets, ganadorWo);
    const setsObjetivo = Math.ceil(formatoSets / 2);

    setSets(setsWo);
    setSetIdx(setsWo.length - 1);
    setAusenteTeamIdWo(woEquipoAusente === "home" ? planilla.homeTeamId : planilla.awayTeamId);
    setObservacionesCierre(
      `[W.O.] ${nombreAusente} no se presentó al partido. Resultado por W.O.: ${nombreGanadorWo} gana ${setsObjetivo}-0.\n\n${woObservacionesInput.trim()}`
    );
    setModoCierreModal("wo");
    setWoModalAbierto(false);
    setModalFinalAbierto(true);
  };

  // Confirmar R5
  const confirmarR5 = (
    team: LadoEquipo,
    titulares: JugadorCanchaVoley[],
    liberosIds: string[]
  ) => {
    const setIdsTitulares = new Set(titulares.map((t) => t.id));
    const setIdsLib = new Set(liberosIds);
    const fuente = team === "home" ? fullRosterHome : fullRosterAway;
    const bancoNuevo = fuente
      .filter((p) => !setIdsTitulares.has(p.id))
      .map((p) => ({ ...p, esLibero: setIdsLib.has(p.id), zona: undefined }))
      .sort((a, b) => a.numero - b.numero);

    if (team === "home") {
      setPosHome(titulares);
      setBenchHome(bancoNuevo);
      setReemplazosLiberoHome({});
    } else {
      setPosAway(titulares);
      setBenchAway(bancoNuevo);
      setReemplazosLiberoAway({});
    }
    notificar(
      "ok",
      `Formación R5 confirmada para ${team === "home" ? planilla.local : planilla.visitante}.`
    );
  };

  // Al confirmar el modal de 5 opciones del punto
  const confirmarPuntoConOrigen = async (
    team: LadoEquipo,
    detalle: { origen: OrigenPuntoVoley; scorerPlayerId: string | null; errorPlayerId: string | null }
  ) => {
    setModalPuntoEquipo(null);

    if (!enVivo) {
      notificar("alerta", "Iniciá el partido EN VIVO desde el checklist antes de sumar puntos.");
      return;
    }
    if (partidoCerradoOficial || setActual.finalizado) {
      notificar(
        "alerta",
        "El set ya está cerrado. Si te equivocaste, tocá la X del aviso para deshacer el último punto."
      );
      return;
    }

    if (puedeCerrarSetVoley(setActual.home, setActual.away, setIdx, formatoSets)) {
      notificar(
        "alerta",
        "Este set ya alcanzó el puntaje de cierre. Cerralo desde el aviso o tocá la X para deshacer el último punto."
      );
      return;
    }

    const snap: SnapshotVoley = {
      sets,
      setIdx,
      posHome,
      posAway,
      benchHome,
      benchAway,
      servingTeam,
      reemplazosLiberoHome,
      reemplazosLiberoAway,
    };

    const recuperaSaque = servingTeam !== null && servingTeam !== team;

    let nextPosHome = posHome;
    let nextPosAway = posAway;
    let nextBenchHome = benchHome;
    let nextBenchAway = benchAway;
    let nextReempHome = reemplazosLiberoHome;
    let nextReempAway = reemplazosLiberoAway;

    // Rotación horaria + Regla automática del Líbero en Z4
    if (recuperaSaque) {
      if (team === "home") {
        const rot = rotarFormacionConReglaLibero(posHome, benchHome, reemplazosLiberoHome);
        nextPosHome = rot.enCancha;
        nextBenchHome = rot.banco;
        nextReempHome = rot.reemplazosLibero;
        if (rot.salidaAutomaticaLibero) {
          notificar("info", rot.salidaAutomaticaLibero.mensaje);
        }
      } else {
        const rot = rotarFormacionConReglaLibero(posAway, benchAway, reemplazosLiberoAway);
        nextPosAway = rot.enCancha;
        nextBenchAway = rot.banco;
        nextReempAway = rot.reemplazosLibero;
        if (rot.salidaAutomaticaLibero) {
          notificar("info", rot.salidaAutomaticaLibero.mensaje);
        }
      }
    }

    const nextSets = sets.map((s, i) =>
      i === setIdx ? { ...s, [team]: s[team] + 1 } : s
    );
    const setActualizado = nextSets[setIdx];

    if (esCambioDeLadoTieBreak(setActualizado.home, setActualizado.away, setIdx, formatoSets)) {
      setCambioLadoManual((v) => !v);
      notificar("info", "Tie-Break en 8 puntos: cambio reglamentario de lado de cancha.");
    }

    const scoringTeamId = team === "home" ? planilla.homeTeamId : planilla.awayTeamId;
    const errorTeamId = team === "home" ? planilla.awayTeamId : planilla.homeTeamId;

    const nuevoEvento: EventoPuntoVoley = {
      id: `local-${Date.now()}`,
      setNumber: setIdx + 1,
      scoringTeamId,
      origen: detalle.origen,
      scorerPlayerId: detalle.scorerPlayerId,
      errorPlayerId: detalle.errorPlayerId,
      errorTeamId: detalle.origen === "error_rival" ? errorTeamId : null,
      scoreHome: setActualizado.home,
      scoreAway: setActualizado.away,
      createdAt: new Date().toISOString(),
    };

    const nextEventos = [...eventosPunto, nuevoEvento];

    setSets(nextSets);
    setPosHome(nextPosHome);
    setPosAway(nextPosAway);
    setBenchHome(nextBenchHome);
    setBenchAway(nextBenchAway);
    setReemplazosLiberoHome(nextReempHome);
    setReemplazosLiberoAway(nextReempAway);
    setServingTeam(team);
    setEventosPunto(nextEventos);

    // Persistir evento y estado en Supabase
    const resEv = await registrarPuntoVoleyAction({
      matchId: planilla.matchId,
      setNumber: setIdx + 1,
      scoringTeamId,
      origen: detalle.origen,
      scorerPlayerId: detalle.scorerPlayerId,
      errorPlayerId: detalle.errorPlayerId,
      errorTeamId: detalle.origen === "error_rival" ? errorTeamId : null,
    });

    if (resEv.ok && resEv.eventId) {
      snap.ultimoEventoId = resEv.eventId;
    }
    // Reemplazar el id local por el id real persistido (permite deshacer tras recargar la página)
    const eventosFinal =
      resEv.ok && resEv.eventId
        ? nextEventos.map((ev) =>
            ev.id === nuevoEvento.id ? { ...ev, id: resEv.eventId as string } : ev
          )
        : nextEventos;
    if (eventosFinal !== nextEventos) setEventosPunto(eventosFinal);
    setHistorialUndo((prev) => [...prev.slice(-25), snap]);

    await sincronizarConServidor(
      nextSets,
      setIdx,
      team,
      nextPosHome,
      nextPosAway,
      nextBenchHome,
      nextBenchAway,
      eventosFinal,
      "en_curso"
    );
  };

  // Deshacer último punto / rotación / salida líbero (funciona incluso al llegar a 25/15 o tras recargar)
  const puedeDeshacerUltimo =
    !soloLectura &&
    !partidoCerradoOficial &&
    (historialUndo.length > 0 || setActual.home > 0 || setActual.away > 0);

  const deshacerUltimo = async () => {
    if (deshaciendo || soloLectura || partidoCerradoOficial) return;

    // Caso 1: tenemos snapshot en memoria (restaura puntaje + rotación + salida automática de Líbero)
    if (historialUndo.length > 0) {
      const ultimo = historialUndo[historialUndo.length - 1];
      const nextEventos = eventosPunto.slice(0, -1);

      setDeshaciendo(true);
      setHistorialUndo((prev) => prev.slice(0, -1));
      setSets(ultimo.sets);
      setSetIdx(ultimo.setIdx);
      setPosHome(ultimo.posHome);
      setPosAway(ultimo.posAway);
      setBenchHome(ultimo.benchHome);
      setBenchAway(ultimo.benchAway);
      setServingTeam(ultimo.servingTeam);
      setReemplazosLiberoHome(ultimo.reemplazosLiberoHome);
      setReemplazosLiberoAway(ultimo.reemplazosLiberoAway);
      setEventosPunto(nextEventos);
      setModalFinalAbierto(false);

      const resUndo = await deshacerUltimoPuntoVoleyAction({
        matchId: planilla.matchId,
        eventId: ultimo.ultimoEventoId ?? null,
        formatoSets,
        setIdx: ultimo.setIdx,
        sets: ultimo.sets,
        homeTeamId: planilla.homeTeamId,
        awayTeamId: planilla.awayTeamId,
        saqueTeamId: saqueTeamIdDe(ultimo.servingTeam),
        sheetData: armarSheetData({
          sets: ultimo.sets,
          setIdx: ultimo.setIdx,
          serving: ultimo.servingTeam,
          posHome: ultimo.posHome,
          posAway: ultimo.posAway,
          benchHome: ultimo.benchHome,
          benchAway: ultimo.benchAway,
          eventos: nextEventos,
        }),
      });
      setDeshaciendo(false);

      if (!resUndo.ok) {
        notificar("alerta", resUndo.error);
        return;
      }

      setSets(resUndo.sets);
      setSetIdx(resUndo.setIdx);
      notificar("info", "Se deshizo el último punto y se restauró la rotación anterior.");
      return;
    }

    // Caso 2: sin historial en memoria (p. ej. tras recargar página) -> revertir último punto del set actual
    if (setActual.home === 0 && setActual.away === 0) return;

    const ultimoEventoSet = [...eventosPunto]
      .reverse()
      .find((ev) => ev.setNumber === setActual.numero);

    let ladoARestar: LadoEquipo;
    if (ultimoEventoSet) {
      ladoARestar = ultimoEventoSet.scoringTeamId === planilla.homeTeamId ? "home" : "away";
    } else if (setActual.home >= setActual.away) {
      ladoARestar = "home";
    } else {
      ladoARestar = "away";
    }

    const nextSets: SetVoley[] = sets.map((s, i) =>
      i === setIdx
        ? {
            ...s,
            home: ladoARestar === "home" ? Math.max(0, s.home - 1) : s.home,
            away: ladoARestar === "away" ? Math.max(0, s.away - 1) : s.away,
            finalizado: false,
            finalizadoAt: null,
            duracionMin: null,
          }
        : s
    );

    const nextEventos = ultimoEventoSet
      ? eventosPunto.filter((ev) => ev.id !== ultimoEventoSet.id)
      : eventosPunto;

    setDeshaciendo(true);
    setSets(nextSets);
    setEventosPunto(nextEventos);
    setModalFinalAbierto(false);

    const eventIdDb =
      ultimoEventoSet && !ultimoEventoSet.id.startsWith("local-") ? ultimoEventoSet.id : null;

    const resUndo = await deshacerUltimoPuntoVoleyAction({
      matchId: planilla.matchId,
      eventId: eventIdDb,
      formatoSets,
      setIdx,
      sets: nextSets,
      homeTeamId: planilla.homeTeamId,
      awayTeamId: planilla.awayTeamId,
      saqueTeamId: saqueTeamIdDe(servingTeam),
      sheetData: armarSheetData({
        sets: nextSets,
        setIdx,
        serving: servingTeam,
        posHome,
        posAway,
        benchHome,
        benchAway,
        eventos: nextEventos,
      }),
    });
    setDeshaciendo(false);

    if (!resUndo.ok) {
      notificar("alerta", resUndo.error);
      return;
    }

    setSets(resUndo.sets);
    setSetIdx(resUndo.setIdx);
    notificar(
      "info",
      `Se revirtió el último punto de ${ladoARestar === "home" ? planilla.local : planilla.visitante}.`
    );
  };

  // Cerrar set actual: en Bo3 2-0 / 2-1 o Bo5 3-x NO crea set extra ni descanso -> abre Modal de Finalización
  const cerrarSetActual = async () => {
    if (cerrandoSet || soloLectura) return;

    if (!evalCierre.setListoParaCerrar) {
      notificar(
        "alerta",
        `Para cerrar el Set ${setActual.numero} se necesitan ${evalCierre.puntajeObjetivo} puntos con diferencia de 2.`
      );
      return;
    }

    const resetHome = fullRosterHome.map((p) => ({ ...p, zona: undefined }));
    const resetAway = fullRosterAway.map((p) => ({ ...p, zona: undefined }));

    setCerrandoSet(true);
    const res = await cerrarSetVoleyAction({
      matchId: planilla.matchId,
      formatoSets,
      setIdx,
      sets,
      homeTeamId: planilla.homeTeamId,
      awayTeamId: planilla.awayTeamId,
      saqueTeamId: saqueTeamIdDe(servingTeam),
      sheetData: armarSheetData({
        sets,
        setIdx,
        serving: servingTeam,
        posHome: evalCierre.cierraPartido ? posHome : Array(6).fill(null),
        posAway: evalCierre.cierraPartido ? posAway : Array(6).fill(null),
        benchHome: evalCierre.cierraPartido ? benchHome : resetHome,
        benchAway: evalCierre.cierraPartido ? benchAway : resetAway,
        eventos: eventosPunto,
      }),
    });
    setCerrandoSet(false);

    if (!res.ok) {
      notificar("alerta", res.error);
      return;
    }

    if (res.cierraPartido) {
      setSets(res.sets);
      setSetIdx(res.setIdx);
      setTimerModal(null);
      setModalPuntoEquipo(null);
      setModalFinalAbierto(true);
      notificar(
        "ok",
        `Set ${setActual.numero} cerrado (${setActual.home}-${setActual.away}). Completá las firmas finales para emitir la Planilla Oficial A4.`
      );
      return;
    }

    // El partido continúa: limpiar cancha para nuevo R5 e iniciar descanso reglamentario de 3 min
    setSets(res.sets);
    setSetIdx(res.setIdx);
    setPosHome(Array(6).fill(null));
    setPosAway(Array(6).fill(null));
    setBenchHome(resetHome);
    setBenchAway(resetAway);
    setReemplazosLiberoHome({});
    setReemplazosLiberoAway({});
    setTimeouts({ home: 0, away: 0 });
    setSubsCount({ home: 0, away: 0 });
    setSubHistory([]);
    setTimerModal({ tipo: "descanso", restante: DURACION_DESCANSO_SET_SEG, minimizado: false });
    notificar("ok", `Set ${setActual.numero} cerrado. Descanso reglamentario de 3 minutos.`);
  };

  // Resolver segundo árbitro y nombre del planillero de sesión para el Modal de Finalización
  const segundoArbitroNombreEfectivo = useMemo(() => {
    const desdeCuerpo = cuerpoArbitral.segundoArbitroNombre.trim();
    if (desdeCuerpo) return desdeCuerpo;
    const desdePlanilla = planilla.segundoArbitroNombre?.trim() ?? "";
    if (desdePlanilla) return desdePlanilla;
    const desdeInicial = estadoInicial?.segundoArbitroNombre?.trim() ?? "";
    if (desdeInicial) return desdeInicial;
    return null;
  }, [
    cuerpoArbitral.segundoArbitroNombre,
    planilla.segundoArbitroNombre,
    estadoInicial?.segundoArbitroNombre,
  ]);

  const tieneSegundoArbitro = Boolean(
    segundoArbitroNombreEfectivo ||
      planilla.tieneSegundoArbitro ||
      estadoInicial?.tieneSegundoArbitro
  );

  const planilleroNombreSesionEfectivo = useMemo(() => {
    return (
      planilla.planilleroNombreSesion?.trim() ||
      estadoInicial?.planilleroNombreSesion?.trim() ||
      cuerpoArbitral.planilleroNombre.trim() ||
      planilla.cuerpoTecnico?.planilleroNombre?.trim() ||
      ""
    );
  }, [
    planilla.planilleroNombreSesion,
    estadoInicial?.planilleroNombreSesion,
    cuerpoArbitral.planilleroNombre,
    planilla.cuerpoTecnico?.planilleroNombre,
  ]);

  const capitanLocalNombre = useMemo(
    () => fullRosterHome.find((j) => j.esCapitan)?.nombre ?? "",
    [fullRosterHome]
  );
  const capitanVisitanteNombre = useMemo(
    () => fullRosterAway.find((j) => j.esCapitan)?.nombre ?? "",
    [fullRosterAway]
  );

  const jugadoresDisponiblesDestacados = useMemo<JugadorDestacadoPartido[]>(() => {
    const lista: JugadorDestacadoPartido[] = [];
    const vistos = new Set<string>();
    const agregar = (j: JugadorCanchaVoley, lado: LadoEquipo) => {
      if (vistos.has(j.id)) return;
      vistos.add(j.id);
      lista.push({
        playerId: j.id,
        teamId: lado === "home" ? planilla.homeTeamId : planilla.awayTeamId,
        lado,
        equipoNombre: lado === "home" ? planilla.local : planilla.visitante,
        nombre: j.nombre,
        numero: j.numero,
        fotoUrl: j.fotoUrl ?? null,
      });
    };
    for (const j of fullRosterHome) agregar(j, "home");
    for (const j of fullRosterAway) agregar(j, "away");
    return lista;
  }, [fullRosterHome, fullRosterAway, planilla.homeTeamId, planilla.awayTeamId, planilla.local, planilla.visitante]);

  const destacadosSugeridos = useMemo<JugadorDestacadoPartido[]>(() => {
    const conteo = new Map<string, number>();
    for (const ev of eventosPunto) {
      if (ev.scorerPlayerId && ev.origen !== "error_rival") {
        conteo.set(ev.scorerPlayerId, (conteo.get(ev.scorerPlayerId) ?? 0) + 1);
      }
    }
    return Array.from(conteo.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_DESTACADOS_PARTIDO)
      .map(([id]) => jugadoresDisponiblesDestacados.find((j) => j.playerId === id))
      .filter((j): j is JugadorDestacadoPartido => Boolean(j));
  }, [eventosPunto, jugadoresDisponiblesDestacados]);

  // Confirmar firmas del Modal Secuencial de 4 pasos y cerrar oficialmente la planilla
  const finalizarPartidoConFirmas = async (
    payload: PayloadFinalizacionVoley
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await finalizarPartidoVoleyConFirmasAction({
      matchId: planilla.matchId,
      formatoSets,
      sets,
      homeTeamId: planilla.homeTeamId,
      awayTeamId: planilla.awayTeamId,
      observaciones: payload.observaciones,
      tieneSegundoArbitro,
      modoCierre: payload.modoCierre,
      ausenteTeamId: payload.modoCierre === "wo" ? ausenteTeamIdWo : null,
      destacados: payload.destacados,
      firmas: {
        capitan_local: payload.capitanLocal,
        capitan_visitante: payload.capitanVisitante,
        principal: payload.primerArbitro,
        segundo_arbitro: tieneSegundoArbitro ? (payload.segundoArbitro ?? null) : null,
        planillero: payload.planillero,
      },
      sheetData: armarSheetData({
        sets,
        setIdx,
        serving: servingTeam,
        posHome,
        posAway,
        benchHome,
        benchAway,
        eventos: eventosPunto,
      }),
    });

    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    setFirmasOverride((prev) => ({
      ...prev,
      capitan_local: {
        path: null,
        nombre: payload.capitanLocal.nombre,
        firmo: true,
        firmadoAt: res.finalizadoAt,
        dataUrl: payload.capitanLocal.dataUrl,
      },
      capitan_visitante: {
        path: null,
        nombre: payload.capitanVisitante.nombre,
        firmo: true,
        firmadoAt: res.finalizadoAt,
        dataUrl: payload.capitanVisitante.dataUrl,
      },
      principal: {
        path: null,
        nombre: payload.primerArbitro.nombre,
        firmo: true,
        firmadoAt: res.finalizadoAt,
        dataUrl: payload.primerArbitro.dataUrl,
      },
      ...(tieneSegundoArbitro && payload.segundoArbitro
        ? {
            segundo_arbitro: {
              path: null,
              nombre: payload.segundoArbitro.nombre,
              firmo: true,
              firmadoAt: res.finalizadoAt,
              dataUrl: payload.segundoArbitro.dataUrl,
            },
          }
        : {}),
      planillero: {
        path: null,
        nombre: payload.planillero.nombre,
        firmo: true,
        firmadoAt: res.finalizadoAt,
        dataUrl: payload.planillero.dataUrl,
      },
    }));
    setCierreOficialConfirmado(true);
    notificar("ok", "¡Planilla oficial cerrada y firmada! Ya podés imprimir o descargar el Acta A4.");
    router.refresh();
    return { ok: true };
  };

  // Tiempo muerto (30 segundos)
  const pedirTiempo = (team: LadoEquipo) => {
    if (timeouts[team] >= MAX_TIEMPOS_POR_SET) {
      notificar(
        "alerta",
        `El equipo ya usó sus ${MAX_TIEMPOS_POR_SET} tiempos pedidos en este set.`
      );
      return;
    }
    setTimeouts((prev) => ({ ...prev, [team]: prev[team] + 1 }));
    setTimerModal({ tipo: team, restante: DURACION_TIEMPO_VOLEY_SEG, minimizado: false });
  };

  // Sustitución / Reemplazo por Líbero
  const ejecutarCambioJugador = (playerIn: JugadorCanchaVoley, esAccionLibero: boolean) => {
    if (!jugadorAccion) return;
    const { jugador: playerOut, team } = jugadorAccion;

    if (playerOut.zona) {
      const valLib = validarPosicionLibero(playerIn.esLibero, playerOut.zona);
      if (!valLib.ok) {
        notificar("alerta", valLib.motivo ?? "Posición inválida para Líbero.");
        return;
      }
    }

    const val = validarSustitucionVoley({
      team,
      playerOut,
      playerIn,
      esAccionLibero,
      cambiosRealizadosEquipo: subsCount[team],
      historialSet: subHistory,
    });
    if (!val.permitido) {
      notificar("alerta", val.motivo ?? "Sustitución no permitida.");
      return;
    }

    const esLib = esAccionLibero || Boolean(playerIn.esLibero) || Boolean(playerOut.esLibero);

    const actualizar = (
      pos: (JugadorCanchaVoley | null)[],
      bench: JugadorCanchaVoley[],
      reemp: Record<string, string>
    ) => {
      const nextPos = pos.map((p) =>
        p?.id === playerOut.id ? { ...playerIn, zona: p.zona } : p
      );
      const outLimpio: JugadorCanchaVoley = { ...playerOut, zona: undefined };
      const nextBench = [...bench.filter((b) => b.id !== playerIn.id), outLimpio].sort(
        (a, b) => a.numero - b.numero
      );
      const nextReemp = { ...reemp };
      if (playerIn.esLibero && !playerOut.esLibero) {
        nextReemp[playerIn.id] = playerOut.id;
      } else if (playerOut.esLibero) {
        delete nextReemp[playerOut.id];
      }
      return { nextPos, nextBench, nextReemp };
    };

    if (team === "home") {
      const r = actualizar(posHome, benchHome, reemplazosLiberoHome);
      setPosHome(r.nextPos);
      setBenchHome(r.nextBench);
      setReemplazosLiberoHome(r.nextReemp);
    } else {
      const r = actualizar(posAway, benchAway, reemplazosLiberoAway);
      setPosAway(r.nextPos);
      setBenchAway(r.nextBench);
      setReemplazosLiberoAway(r.nextReemp);
    }

    if (!esLib) {
      setSubsCount((prev) => ({ ...prev, [team]: prev[team] + 1 }));
    }
    setSubHistory((prev) => [
      ...prev,
      { team, playerOutId: playerOut.id, playerInId: playerIn.id, esAccionLibero: esLib },
    ]);

    setModoSubModal(null);
    setJugadorAccion(null);
    notificar(
      "ok",
      `${esLib ? "Reemplazo Líbero" : "Sustitución"}: entró #${playerIn.numero} por #${playerOut.numero}.`
    );
  };

  // Aplicar tarjeta FIVB
  const aplicarSancionFivb = async (sancion: TipoSancionFivb) => {
    if (!jugadorAccion) return;
    const { jugador, team } = jugadorAccion;
    const teamId = team === "home" ? planilla.homeTeamId : planilla.awayTeamId;
    await registrarSancionFivbAction({
      matchId: planilla.matchId,
      setNumber: setIdx + 1,
      teamId,
      playerId: jugador.id,
      sancion,
      scoreHome: setActual.home,
      scoreAway: setActual.away,
      jugadorNombre: jugador.nombre,
      jugadorNumero: jugador.numero,
      equipoNombre: team === "home" ? planilla.local : planilla.visitante,
    });

    if (sancion === "roja") {
      const rival: LadoEquipo = team === "home" ? "away" : "home";
      await confirmarPuntoConOrigen(rival, {
        origen: "error_rival",
        scorerPlayerId: null,
        errorPlayerId: jugador.id,
      });
      notificar("alerta", `Tarjeta Roja a #${jugador.numero}: +1 punto y saque para el rival.`);
    } else if (sancion === "amarilla") {
      notificar("info", `Tarjeta Amarilla (amonestación) registrada para #${jugador.numero}.`);
    } else if (sancion === "expulsion_set") {
      notificar("alerta", `Expulsión del set (A+R juntas) a #${jugador.numero}. Debe ser sustituido.`);
    } else {
      notificar("alerta", `Descalificación del partido (A+R separadas) a #${jugador.numero}.`);
    }
    setJugadorAccion(null);
  };

  // Tarjeta compacta de jugador en sidebar (En cancha o Banco) con dorsal editable y Capitán (C)
  const renderTarjetaJugadorSidebar = (
    lado: LadoEquipo,
    j: JugadorCanchaVoley,
    duplicadosSet: Set<number>,
    enCancha: boolean
  ) => {
    const esDuplicado = duplicadosSet.has(j.numero);
    const estaEditando =
      editandoDorsalSidebar?.lado === lado && editandoDorsalSidebar.playerId === j.id;
    const estaGuardando = guardandoJugadorId === j.id;
    const primario = coloresEquipo[lado][0];
    const secundario = coloresEquipo[lado][1];
    const contraste = colorContrasteTexto(primario);

    return (
      <div
        key={j.id}
        className={`flex items-center gap-1.5 p-1.5 rounded-xl border transition ${
          esDuplicado
            ? "border-amber-400 bg-amber-50/80 ring-1 ring-amber-300"
            : enCancha
              ? "border-slate-200 bg-slate-50/70 hover:border-slate-300"
              : "border-slate-100 bg-white hover:border-slate-300 hover:bg-slate-50"
        }`}
      >
        {/* Dorsal editable (#1–99) */}
        {estaEditando && !soloLectura ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void guardarDorsalJugador(lado, j.id, editandoDorsalSidebar.valor);
            }}
            className="flex items-center gap-1 shrink-0"
          >
            <input
              type="number"
              min={1}
              max={99}
              autoFocus
              aria-label={`Nuevo dorsal para ${j.nombre}`}
              value={editandoDorsalSidebar.valor}
              onChange={(e) =>
                setEditandoDorsalSidebar({
                  lado,
                  playerId: j.id,
                  valor: e.target.value.slice(0, 2),
                })
              }
              onKeyDown={(e) => {
                if (e.key === "Escape") setEditandoDorsalSidebar(null);
              }}
              className="w-11 h-8 rounded-lg border-2 border-[#F97316] bg-white text-center font-mono font-black text-xs text-[#1A2A44] focus:outline-none"
            />
            <button
              type="submit"
              disabled={estaGuardando}
              aria-label="Guardar dorsal"
              className="w-7 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setEditandoDorsalSidebar(null)}
              aria-label="Cancelar edición de dorsal"
              className="w-6 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </form>
        ) : (
          <TooltipFvf
            disabled={soloLectura}
            texto={`Editar dorsal #${j.numero}`}
            detalle="Tocá para cambiar el número de camiseta (1 a 99) en vivo"
          >
            <button
              type="button"
              disabled={soloLectura}
              onClick={() =>
                !soloLectura &&
                setEditandoDorsalSidebar({
                  lado,
                  playerId: j.id,
                  valor: String(j.numero),
                })
              }
              className={`group relative w-9 h-8 rounded-lg flex items-center justify-center font-black text-xs shrink-0 border transition ${
                soloLectura ? "cursor-default" : "cursor-pointer hover:scale-105"
              } ${
                j.esLibero
                  ? "bg-purple-600 text-white border-purple-800"
                  : esDuplicado
                    ? "bg-amber-400 text-[#1A2A44] border-amber-600"
                    : ""
              }`}
              style={
                !j.esLibero && !esDuplicado
                  ? enCancha
                    ? { backgroundColor: primario, color: contraste, borderColor: secundario }
                    : { backgroundColor: "#F1F5F9", color: "#1A2A44", borderColor: "#CBD5E1" }
                  : undefined
              }
            >
              <span>#{j.numero}</span>
              {!soloLectura && (
                <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#1A2A44] text-white flex items-center justify-center shadow">
                  <Pencil className="w-2.5 h-2.5" />
                </span>
              )}
            </button>
          </TooltipFvf>
        )}

        {/* Nombre + badges de zona / líbero / repetido */}
        <button
          type="button"
          disabled={soloLectura || !enCancha}
          onClick={() => {
            if (!soloLectura && enCancha) {
              setJugadorAccion({ jugador: j, team: lado });
              setDorsalModalValor(String(j.numero));
              setModoSubModal(null);
            }
          }}
          className={`min-w-0 flex-1 text-left ${
            !soloLectura && enCancha ? "cursor-pointer" : "cursor-default"
          }`}
        >
          <p className="text-[11px] font-bold text-[#1A2A44] truncate leading-tight">{j.nombre}</p>
          <div className="flex flex-wrap items-center gap-1 mt-0.5">
            {enCancha && j.zona && (
              <span className="text-[8px] font-black uppercase bg-[#1A2A44]/10 text-[#1A2A44] px-1.5 py-0.2 rounded">
                Z{j.zona}
              </span>
            )}
            {j.esLibero && (
              <span className="text-[8px] font-black uppercase bg-purple-100 text-purple-700 px-1.5 py-0.2 rounded">
                Líbero
              </span>
            )}
            {esDuplicado && (
              <span className="text-[8px] font-black uppercase bg-amber-200 text-amber-900 px-1.5 py-0.2 rounded">
                Repetido
              </span>
            )}
          </div>
        </button>

        {/* Botón rápido Capitán (C) */}
        <TooltipFvf
          disabled={soloLectura}
          texto={j.esCapitan ? "Capitán actual del equipo" : `Designar a #${j.numero} como Capitán (C)`}
          detalle={
            j.esCapitan
              ? "Designado como capitán en cancha y planilla oficial"
              : "Quita la capitanía al anterior y marca a este jugador como único capitán"
          }
        >
          <button
            type="button"
            disabled={soloLectura || estaGuardando}
            onClick={() => !soloLectura && void designarCapitanEquipo(lado, j.id)}
            aria-label={j.esCapitan ? `${j.nombre} es capitán` : `Marcar a ${j.nombre} como capitán`}
            className={`w-7 h-7 rounded-lg flex items-center justify-center font-black text-[10px] shrink-0 transition border ${
              soloLectura ? "cursor-default" : "cursor-pointer"
            } ${
              j.esCapitan
                ? "bg-amber-400 text-[#1A2A44] border-amber-500 shadow-xs ring-2 ring-amber-200"
                : "bg-slate-100 text-slate-400 border-slate-200 hover:bg-amber-100 hover:text-amber-800 hover:border-amber-300"
            }`}
          >
            {j.esCapitan ? (
              <span className="inline-flex items-center gap-0.5">
                <Crown className="w-3 h-3 fill-current" />
              </span>
            ) : (
              "C"
            )}
          </button>
        </TooltipFvf>
      </div>
    );
  };

  const renderSidebarPlantel = (lado: LadoEquipo, abierto: boolean, onToggle: () => void) => {
    const esLocal = lado === "home";
    const nombre = esLocal ? planilla.local : planilla.visitante;
    const enCancha = (esLocal ? posHome : posAway)
      .filter((p): p is JugadorCanchaVoley => Boolean(p))
      .sort((a, b) => (a.zona ?? 99) - (b.zona ?? 99));
    const banco = esLocal ? benchHome : benchAway;
    const duplicadosSet = new Set(esLocal ? repetidosHome : repetidosAway);
    const primario = coloresEquipo[lado][0];
    const secundario = coloresEquipo[lado][1];
    const contraste = colorContrasteTexto(primario);
    const esIzquierda = (lado === "home" && !isSidesSwapped) || (lado === "away" && isSidesSwapped);

    return (
      <motion.aside
        layout
        transition={{ type: "spring", stiffness: 320, damping: 30 }}
        className={`bg-white rounded-3xl border border-slate-200 shadow-sm flex flex-col overflow-hidden shrink-0 ${
          abierto ? "w-full lg:w-68" : "w-full lg:w-14"
        }`}
      >
        {/* Cabecera del sidebar con color primario + acento secundario + paleta + colapso */}
        <div
          className={`relative flex items-center border-b-4 ${
            abierto ? "justify-between p-3.5" : "justify-center p-2.5 flex-col gap-2"
          }`}
          style={{ backgroundColor: primario, color: contraste, borderBottomColor: secundario }}
        >
          {abierto && (
            <div className="min-w-0 flex-1 pr-1">
              <span className="block text-[9px] font-black uppercase tracking-widest opacity-80">
                {esLocal ? "Local" : "Visitante"}
              </span>
              <h3 className="font-serif font-black text-sm leading-tight truncate">{nombre}</h3>
            </div>
          )}

          <div className={`flex items-center gap-1 ${abierto ? "" : "flex-col"}`}>
            {!soloLectura && abierto && (
              <TooltipFvf
                texto="Personalizar colores de camiseta"
                detalle="Elegí color primario y secundario (16 presets o color libre con vista previa)"
              >
                <button
                  type="button"
                  onClick={() => setEditandoColor(lado)}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 transition cursor-pointer"
                >
                  <span
                    className="w-3 h-3 rounded-full border-2 shrink-0"
                    style={{ backgroundColor: primario, borderColor: secundario }}
                  />
                  <Palette className="w-3.5 h-3.5" />
                </button>
              </TooltipFvf>
            )}

            <TooltipFvf
              texto={abierto ? "Minimizar plantel" : `Expandir plantel ${nombre}`}
              detalle={
                abierto
                  ? "Oculta esta barra lateral para agrandar la cancha central"
                  : "Muestra titulares, banco, dorsales y capitán de este equipo"
              }
              posicion={esIzquierda ? "right" : "left"}
            >
              <button
                type="button"
                onClick={onToggle}
                className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30 transition cursor-pointer"
              >
                {esIzquierda ? (
                  abierto ? (
                    <PanelLeftClose className="w-4 h-4" />
                  ) : (
                    <PanelLeftOpen className="w-4 h-4" />
                  )
                ) : abierto ? (
                  <PanelRightClose className="w-4 h-4" />
                ) : (
                  <PanelRightOpen className="w-4 h-4" />
                )}
              </button>
            </TooltipFvf>
          </div>
        </div>

        {/* Cuerpo expandido vs minimizado */}
        {abierto ? (
          <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-3 max-h-[420px] lg:max-h-[580px]">
            {/* Sección EN CANCHA (6) */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#1A2A44]">
                  En cancha ({enCancha.length}/{TITULARES_VOLEY})
                </span>
                <span className="text-[10px] font-bold text-slate-500">
                  Cambios: {subsCount[lado]}/{MAX_SUSTITUCIONES_POR_SET}
                </span>
              </div>

              {enCancha.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic text-center py-2">
                  Todavía sin R5 en cancha.
                </p>
              ) : (
                enCancha.map((j) => renderTarjetaJugadorSidebar(lado, j, duplicadosSet, true))
              )}
            </div>

            {/* Sección BANCO */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Banco ({banco.length})
                </span>
                {!soloLectura && (
                  <span className="text-[9px] font-bold text-slate-400">
                    Tocá # o C para editar
                  </span>
                )}
              </div>

              {banco.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic text-center py-4">
                  Sin suplentes en banco.
                </p>
              ) : (
                banco.map((j) => renderTarjetaJugadorSidebar(lado, j, duplicadosSet, false))
              )}
            </div>
          </div>
        ) : (
          /* Vista ultra compacta cuando el sidebar está minimizado */
          <div className="hidden lg:flex flex-col items-center gap-2 py-3 px-1">
            <span className="text-[10px] font-black text-slate-400 uppercase [writing-mode:vertical-rl] rotate-180 tracking-widest">
              {nombre.slice(0, 18)}
            </span>
            <span className="text-[10px] font-black bg-slate-100 text-[#1A2A44] rounded-full w-7 h-7 flex items-center justify-center">
              {enCancha.length + banco.length}
            </span>
          </div>
        )}
      </motion.aside>
    );
  };

  const canchaAnotadorModal =
    modalPuntoEquipo === "home"
      ? posHome.filter((p): p is JugadorCanchaVoley => Boolean(p))
      : posAway.filter((p): p is JugadorCanchaVoley => Boolean(p));

  const canchaRivalModal =
    modalPuntoEquipo === "home"
      ? posAway.filter((p): p is JugadorCanchaVoley => Boolean(p))
      : posHome.filter((p): p is JugadorCanchaVoley => Boolean(p));

  return (
    <div className="relative flex flex-col gap-4 w-full">
      {/* CONTENIDO PRINCIPAL DE LA PLANILLA (bloqueado/desenfocado hasta confirmar árbitros si es obligatorio) */}
      <div
        aria-hidden={bloquearFondoPorArbitros}
        className={`flex flex-col gap-4 w-full transition-all duration-300 ${
          bloquearFondoPorArbitros ? "blur-sm opacity-45 pointer-events-none select-none" : ""
        }`}
      >
        {/* BARRA SUPERIOR DE ACCIONES CON TOOLTIPS */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200 p-1 flex items-center justify-center shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-fvf.png" alt="FVF" className="w-full h-full object-contain" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-[#F97316]">
                Planilla Digital FVF · Voleibol
              </p>
              <h2 className="font-serif text-base font-black text-[#1A2A44] leading-tight">
                {planilla.local} vs {planilla.visitante}
              </h2>
              {cuerpoArbitral.arbitroPrincipalNombre && (
                <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                  1er Árbitro: <strong className="text-[#1A2A44]">{cuerpoArbitral.arbitroPrincipalNombre}</strong>
                  {cuerpoArbitral.segundoArbitroNombre && (
                    <> · 2do: <strong>{cuerpoArbitral.segundoArbitroNombre}</strong></>
                  )}
                  {cuerpoArbitral.planilleroNombre && (
                    <> · Planillero: <strong>{cuerpoArbitral.planilleroNombre}</strong></>
                  )}
                </p>
              )}
            </div>

            {/* Selector adaptable de Formato de Sets (Bo3 / Bo5) */}
            {!soloLectura && (
              <TooltipFvf
                texto="Cambiar formato de sets del partido"
                detalle="Adaptable en fase regular, Primera y Play-Offs (al mejor de 3 o 5 sets)"
              >
                <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200">
                  {([3, 5] as FormatoSets[]).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setFormatoSets(n)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                        formatoSets === n
                          ? "bg-[#1A2A44] text-white shadow-xs"
                          : "text-slate-500 hover:text-[#1A2A44]"
                      }`}
                    >
                      Bo{n} ({n} sets)
                    </button>
                  ))}
                </div>
              </TooltipFvf>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {guardando && (
              <span className="text-[11px] font-bold text-slate-400 animate-pulse">Guardando…</span>
            )}

            {/* Botón Árbitros (reabrir/editar cuerpo arbitral en cualquier momento) */}
            {!soloLectura && (
              <TooltipFvf
                texto="Configurar cuerpo arbitral"
                detalle="Seleccioná o modificá el 1er Árbitro, 2do Árbitro y Planillero del partido"
              >
                <button
                  type="button"
                  onClick={() => setModalArbitrosAbierto(true)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border text-xs font-bold px-3 py-2 transition cursor-pointer ${
                    staffConfirmado
                      ? "border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900"
                      : "border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900"
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Árbitros
                </button>
              </TooltipFvf>
            )}

            {/* Botón rápido maximizar/restaurar ambos sidebars */}
            <TooltipFvf
              texto={canchaExpandida ? "Mostrar ambos planteles" : "Agrandar cancha al máximo"}
              detalle={
                canchaExpandida
                  ? "Vuelve a abrir las barras laterales con los planteles"
                  : "Minimiza los dos costados para ver la cancha en pantalla completa"
              }
            >
              <button
                type="button"
                onClick={() => {
                  const abrir = canchaExpandida;
                  setSidebarIzqAbierto(abrir);
                  setSidebarDerAbierto(abrir);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#1A2A44] text-xs font-bold px-3 py-2 transition cursor-pointer"
              >
                {canchaExpandida ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
                {canchaExpandida ? "Mostrar bancos" : "Agrandar cancha"}
              </button>
            </TooltipFvf>

            {puedeDeshacerUltimo && (
              <TooltipFvf
                texto="Deshacer último punto"
                detalle="Revierte el puntaje, la rotación y cualquier salida automática de Líbero"
              >
                <button
                  type="button"
                  disabled={deshaciendo}
                  onClick={() => void deshacerUltimo()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold px-3 py-2 transition cursor-pointer disabled:opacity-50"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Deshacer
                </button>
              </TooltipFvf>
            )}

            {/* Incidencias: Suspender Partido, Walkover (W.O.) y Homologación Admin */}
            {!soloLectura && (
              <>
                <TooltipFvf
                  texto="Suspender partido por incidencia"
                  detalle="Registra motivo y hora de suspensión y abre el circuito de firmas"
                >
                  <button
                    type="button"
                    onClick={handleSuspendMatch}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold px-3 py-2 min-h-[40px] transition cursor-pointer"
                  >
                    <PauseCircle className="w-3.5 h-3.5" /> Suspender
                  </button>
                </TooltipFvf>

                <TooltipFvf
                  texto="Registrar Walkover (W.O.)"
                  detalle="Genera sets 25-0 reglamentarios (2-0 o 3-0) y abre el cierre de planilla"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setWoEquipoAusente(null);
                      setWoObservacionesInput("");
                      setWoModalAbierto(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-[#1A2A44] text-xs font-bold px-3 py-2 min-h-[40px] transition cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5 text-[#F97316]" /> W.O.
                  </button>
                </TooltipFvf>

                {modoSecretaria && (
                  <TooltipFvf
                    texto="Homologación / Cierre Administrativo (Modo Secretaría)"
                    detalle="Permite cerrar y homologar la planilla con contraseña de Administrador y sello forense"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setModoCierreModal("normal");
                        setModalFinalAbierto(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A2A44] hover:bg-[#243B61] text-white text-xs font-black px-3.5 py-2 min-h-[40px] transition cursor-pointer shadow-xs"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-[#F97316]" /> Homologar
                    </button>
                  </TooltipFvf>
                )}
              </>
            )}

            <TooltipFvf
              texto="Ver estadísticas individuales del partido"
              detalle="Abre las tarjetas con fotos de máximos anotadores, bloqueos y aces"
            >
              <Link
                href={`/club/partidos/${planilla.matchId}?tab=estadisticas`}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-50 border border-orange-200 hover:bg-orange-100 text-[#EA580C] text-xs font-bold px-3 py-2 transition"
              >
                <BarChart3 className="w-3.5 h-3.5" /> Estadísticas
              </Link>
            </TooltipFvf>

            <TooltipFvf texto="Abrir transmisión pública en vivo">
              <Link
                href={`/en-vivo/${planilla.matchId}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-3 py-2 transition"
              >
                <Radio className="w-3.5 h-3.5" /> En vivo
              </Link>
            </TooltipFvf>

            <TooltipFvf texto="Ver planilla oficial imprimible con QR FVF">
              <Link
                href={`/planilla-oficial/${planilla.matchId}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A2A44] hover:bg-[#24365a] text-white text-xs font-bold px-3 py-2 transition"
              >
                <FileBadge className="w-3.5 h-3.5" /> Planilla A4
              </Link>
            </TooltipFvf>
          </div>
        </div>

        {/* TOAST INFORMATIVO / REGLA LÍBERO Z4 */}
        <AnimatePresence>
          {avisoToast && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className={`rounded-2xl px-4 py-3 text-xs font-bold flex items-center justify-between gap-3 border shadow-md ${
                avisoToast.tipo === "alerta"
                  ? "bg-amber-50 border-amber-300 text-amber-900"
                  : avisoToast.tipo === "ok"
                    ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                    : "bg-purple-50 border-purple-300 text-purple-950"
              }`}
            >
              <div className="flex items-center gap-2">
                {avisoToast.tipo === "alerta" ? (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                ) : avisoToast.tipo === "ok" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <Shield className="w-4 h-4 shrink-0 text-purple-600" />
                )}
                <span>{avisoToast.texto}</span>
              </div>
              <button
                type="button"
                onClick={() => setAvisoToast(null)}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* CHECKLIST PRE-PARTIDO ULTRA-PREMIUM */}
        <ChecklistPrePartidoVoley
          items={checklistItems}
          partidoIniciado={enVivo}
          partidoFinalizado={partidoCerradoOficial}
          puedeCargar={!soloLectura}
          onIniciarPartido={() => void iniciarPartidoEnVivo()}
          firmas={firmas}
          nombreLocal={planilla.local}
          nombreVisitante={planilla.visitante}
          dtLocalNombreInicial={planilla.cuerpoTecnico?.dtLocal ?? ""}
          dtVisitanteNombreInicial={planilla.cuerpoTecnico?.dtVisitante ?? ""}
          onAbrirFirmasDt={() => setModalDtAbierto(true)}
          r5Completo={
            posHome.filter(Boolean).length === TITULARES_VOLEY &&
            posAway.filter(Boolean).length === TITULARES_VOLEY
          }
          convocatoriaConfirmadaLocal={confirmadaLocalEfectiva}
          convocatoriaConfirmadaVisitante={confirmadaVisitanteEfectiva}
          iniciandoPartido={iniciandoPartido}
        />

        {/* BANNER DESTACADO: PARTIDO CERRADO OFICIALMENTE -> ACCESO DIRECTO A PLANILLA OFICIAL A4 */}
        {partidoCerradoOficial && (
          <div className="rounded-3xl bg-gradient-to-r from-emerald-950 via-[#1A2A44] to-[#1A2A44] text-white border border-emerald-500/30 p-4 sm:p-5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-300">
                  Acta Oficial Sellada · FVF Voleibol
                </span>
                <h3 className="font-serif text-base sm:text-lg font-black leading-tight">
                  Planilla cerrada · Resultado final {setsGanados.home} - {setsGanados.away} en sets
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Las firmas digitales y parciales están registrados. Ya podés imprimir o descargar
                  el PDF en formato A4.
                </p>
              </div>
            </div>
            <Link
              href={`/planilla-oficial/${planilla.matchId}`}
              target="_blank"
              className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg shadow-orange-500/25 transition shrink-0"
            >
              <FileBadge className="w-4 h-4" />
              Abrir Planilla Oficial A4
            </Link>
          </div>
        )}

        {/* ÁREA PRINCIPAL: SIDEBAR IZQUIERDO + CANCHA & MARCADOR CENTRAL + SIDEBAR DERECHO */}
        <div
          className={`flex flex-col lg:flex-row gap-4 items-stretch ${
            isSidesSwapped ? "lg:flex-row-reverse" : ""
          }`}
        >
          {/* Sidebar Local */}
          {renderSidebarPlantel("home", sidebarIzqAbierto, () => setSidebarIzqAbierto((v) => !v))}

          {/* COLUMNA CENTRAL: MARCADOR + CANCHA EXPANSIBLE */}
          <div className="flex-1 min-w-0 flex flex-col gap-4">
            {/* AVISO / BANNER DESTACADO DE CIERRE DE SET O PARTIDO CON BOTÓN CRUZ (X) PARA DESHACER ÚLTIMO PUNTO */}
            <AnimatePresence>
              {!soloLectura &&
                !partidoCerradoOficial &&
                ((evalCierre.setListoParaCerrar && !setActual.finalizado) ||
                  partidoDefinidoPendiente) && (
                  <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.98 }}
                    role="region"
                    aria-label="Aviso de cierre de set o partido"
                    className={`relative rounded-3xl border-2 shadow-xl overflow-hidden ${
                      evalCierre.cierraPartido || partidoDefinidoPendiente
                        ? "bg-gradient-to-r from-[#1A2A44] via-[#22395E] to-[#1A2A44] border-[#F97316] text-white"
                        : "bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 border-emerald-400 text-white"
                    }`}
                  >
                    {/* Franja superior del aviso con etiqueta y botón visible CRUZ (X) para deshacer último punto por error */}
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-black/20 border-b border-white/10">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-[#F97316]">
                        <Trophy className="w-3.5 h-3.5" />
                        {evalCierre.cierraPartido || partidoDefinidoPendiente
                          ? `Partido definido · Bo${formatoSets} (${evalCierre.setsLocalProyectado}-${evalCierre.setsVisitanteProyectado} en sets)`
                          : `Set ${setActual.numero} alcanzado · ${setActual.home} - ${setActual.away}`}
                      </span>

                      <TooltipFvf
                        texto="Deshacer último punto por error"
                        detalle="Revierte el último punto anotado y vuelve el marcador al punto anterior antes de confirmar el cierre"
                        posicion="left"
                      >
                        <button
                          type="button"
                          disabled={deshaciendo || cerrandoSet}
                          onClick={() => void deshacerUltimo()}
                          aria-label="Deshacer último punto por error"
                          className="min-h-[34px] min-w-[34px] px-2.5 rounded-xl bg-white/15 hover:bg-rose-500 text-white border border-white/25 inline-flex items-center justify-center gap-1 text-[11px] font-black transition cursor-pointer disabled:opacity-40"
                        >
                          <X className="w-4 h-4 stroke-[2.75]" />
                          <span className="hidden sm:inline">Deshacer punto</span>
                        </button>
                      </TooltipFvf>
                    </div>

                    {/* Contenido principal + botón de cierre */}
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        {partidoDefinidoPendiente ? (
                          <>
                            <h3 className="font-serif text-base sm:text-lg font-black leading-tight">
                              ¡Ganó {ganadorPartido === "home" ? planilla.local : planilla.visitante}{" "}
                              ({setsGanados.home} - {setsGanados.away} en sets)!
                            </h3>
                            <p className="text-xs text-slate-200 mt-1">
                              El parcial del set decisivo ya está guardado. Completá las firmas
                              secuenciales para emitir la Planilla Oficial A4, o tocá la{" "}
                              <strong>X</strong> arriba si el último punto fue cargado por error.
                            </p>
                          </>
                        ) : evalCierre.cierraPartido ? (
                          <>
                            <h3 className="font-serif text-base sm:text-lg font-black leading-tight">
                              ¡
                              {evalCierre.ganadorPartido === "local"
                                ? planilla.local
                                : planilla.visitante}{" "}
                              define el partido {evalCierre.setsLocalProyectado} -{" "}
                              {evalCierre.setsVisitanteProyectado} en el Set {setActual.numero}!
                            </h3>
                            <p className="text-xs text-slate-200 mt-1">
                              Parcial {setActual.home} - {setActual.away} en formato Bo{formatoSets}.
                              Confirmá para guardar el set decisivo y abrir las firmas de cierre de
                              planilla, o tocá la <strong>X</strong> arriba para deshacer el último
                              punto.
                            </p>
                          </>
                        ) : (
                          <>
                            <h3 className="font-serif text-base sm:text-lg font-black leading-tight">
                              Set {setActual.numero} ganado por{" "}
                              {evalCierre.ganadorSet === "local"
                                ? planilla.local
                                : planilla.visitante}{" "}
                              ({setActual.home} - {setActual.away})
                            </h3>
                            <p className="text-xs text-emerald-100 mt-1">
                              Confirmá para guardar el parcial e iniciar el descanso reglamentario de
                              3 min, o tocá la <strong>X</strong> arriba para corregir el último
                              punto.
                            </p>
                          </>
                        )}
                      </div>

                      <div className="shrink-0">
                        {partidoDefinidoPendiente ? (
                          <TooltipFvf
                            texto="Abrir Modal de Finalización y Firmas"
                            detalle="Completa los 4 pasos de firmas (Capitanes, Árbitro/s y Planillero) y genera el Acta A4"
                            posicion="left"
                          >
                            <button
                              type="button"
                              onClick={() => setModalFinalAbierto(true)}
                              className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg shadow-orange-500/30 transition cursor-pointer"
                            >
                              <FileBadge className="w-4 h-4" />
                              Firmar y Cerrar Planilla
                            </button>
                          </TooltipFvf>
                        ) : (
                          <TooltipFvf
                            texto={evalCierre.etiquetaBotonCierre}
                            detalle={
                              evalCierre.cierraPartido
                                ? "Cierra el set decisivo y abre automáticamente el Modal de Finalización de planilla"
                                : "Guarda el parcial oficial e inicia el descanso reglamentario de 3 min"
                            }
                            posicion="left"
                          >
                            <button
                              type="button"
                              disabled={cerrandoSet || deshaciendo}
                              onClick={() => void cerrarSetActual()}
                              className={`w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-2xl text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg transition cursor-pointer disabled:opacity-50 ${
                                evalCierre.cierraPartido
                                  ? "bg-[#F97316] hover:bg-[#EA580C] shadow-orange-500/30"
                                  : "bg-emerald-500 hover:bg-emerald-400 shadow-emerald-950/30"
                              }`}
                            >
                              <Trophy className="w-4 h-4" />
                              {cerrandoSet ? "Guardando..." : evalCierre.etiquetaBotonCierre}
                            </button>
                          </TooltipFvf>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
            </AnimatePresence>

            {/* MARCADOR DE SETS Y PUNTOS */}
            <div className="bg-gradient-to-br from-[#1A2A44] via-[#1E3354] to-[#1A2A44] text-white rounded-3xl p-4 md:p-5 shadow-xl border border-white/10">
              <div
                className={`grid grid-cols-3 items-center gap-2 ${
                  isSidesSwapped ? "direction-rtl" : ""
                }`}
              >
                {/* Marcador Local */}
                <div
                  className={`flex flex-col items-center gap-2 ${
                    isSidesSwapped ? "order-3" : "order-1"
                  }`}
                >
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-300 text-center truncate max-w-[140px]">
                    {planilla.local}
                  </span>
                  <motion.span
                    key={`h-${setActual.home}`}
                    initial={{ scale: 1.18 }}
                    animate={{ scale: 1 }}
                    className="font-mono text-5xl md:text-6xl font-black tabular-nums text-white"
                  >
                    {setActual.home}
                  </motion.span>

                  {!soloLectura && (
                    <div className="flex items-center gap-2">
                      <TooltipFvf
                        texto={`Sumar +1 punto a ${planilla.local}`}
                        detalle="Abre el modal de 5 opciones (Saque/Ace, Bloqueo, Remate, De juego o Error rival)"
                      >
                        <button
                          type="button"
                          disabled={
                            !enVivo ||
                            Boolean(ganadorPartido) ||
                            evalCierre.setListoParaCerrar ||
                            partidoCerradoOficial
                          }
                          onClick={() => setModalPuntoEquipo("home")}
                          className="w-12 h-11 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-black text-xl shadow-lg shadow-orange-500/30 active:scale-95 transition flex items-center justify-center disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Plus className="w-5 h-5" />
                        </button>
                      </TooltipFvf>
                      <TooltipFvf texto="Deshacer último punto">
                        <button
                          type="button"
                          disabled={!puedeDeshacerUltimo || deshaciendo}
                          onClick={() => void deshacerUltimo()}
                          className="w-9 h-11 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center disabled:opacity-30 transition cursor-pointer"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                      </TooltipFvf>
                    </div>
                  )}

                  {/* Tiempos pedidos (2 por set) */}
                  <div className="flex items-center gap-2 mt-1">
                    <div className="flex gap-1">
                      {[1, 2].map((n) => (
                        <span
                          key={n}
                          className={`w-2.5 h-2.5 rounded-full ${
                            timeouts.home >= n ? "bg-[#F97316]" : "bg-white/20"
                          }`}
                        />
                      ))}
                    </div>
                    {!soloLectura && (
                      <TooltipFvf
                        texto="Pedir Tiempo Muerto (30 segundos)"
                        detalle={`Usados: ${timeouts.home} de ${MAX_TIEMPOS_POR_SET} en este set`}
                      >
                        <button
                          type="button"
                          onClick={() => pedirTiempo("home")}
                          className="inline-flex items-center gap-1 text-[10px] font-black uppercase bg-white/10 hover:bg-white/20 px-2.5 py-1 rounded-full transition cursor-pointer"
                        >
                          <Timer className="w-3 h-3 text-[#F97316]" /> Tiempo
                        </button>
                      </TooltipFvf>
                    )}
                  </div>
                </div>

                {/* Centro: Sets ganados + parciales + controles de set */}
                <div className="order-2 flex flex-col items-center gap-2 text-center">
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#F97316]">
                    SET {setActual.numero} · Objetivo {puntajeObjetivoSet(setIdx, formatoSets)} pts
                  </span>

                  <div className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-2xl px-4 py-1.5">
                    <span className="font-mono text-2xl font-black">{setsGanados.home}</span>
                    <span className="text-[10px] font-black uppercase text-slate-300">SETS</span>
                    <span className="font-mono text-2xl font-black">{setsGanados.away}</span>
                  </div>

                  {/* Parciales de sets */}
                  <div className="flex flex-wrap items-center justify-center gap-1">
                    {sets.map((s) => (
                      <span
                        key={s.numero}
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md ${
                          s.numero === setActual.numero
                            ? "bg-[#F97316] text-white"
                            : "bg-white/10 text-slate-200"
                        }`}
                      >
                        S{s.numero}: {s.home}-{s.away}
                      </span>
                    ))}
                  </div>

                  {!soloLectura && (
                    <div className="flex flex-wrap items-center justify-center gap-1.5 mt-1">
                      {evalCierre.setListoParaCerrar && !setActual.finalizado && !partidoCerradoOficial && (
                        <TooltipFvf
                          texto={evalCierre.etiquetaBotonCierre}
                          detalle={
                            evalCierre.cierraPartido
                              ? "Cierra el set decisivo y abre la finalización de planilla"
                              : "Guarda el parcial oficial e inicia el descanso reglamentario de 3 min"
                          }
                        >
                          <button
                            type="button"
                            disabled={cerrandoSet || deshaciendo}
                            onClick={() => void cerrarSetActual()}
                            className={`px-3 py-1.5 rounded-xl text-white text-[11px] font-black uppercase tracking-wide shadow-md animate-pulse cursor-pointer disabled:opacity-50 ${
                              evalCierre.cierraPartido
                                ? "bg-[#F97316] hover:bg-[#EA580C]"
                                : "bg-emerald-500 hover:bg-emerald-600"
                            }`}
                          >
                            <Trophy className="w-3.5 h-3.5 inline mr-1" />
                            {evalCierre.etiquetaBotonCierre}
                          </button>
                        </TooltipFvf>
                      )}
                      {partidoDefinidoPendiente && (
                        <TooltipFvf
                          texto="Finalizar planilla y firmar"
                          detalle="Abre el Modal de Finalización con los 4 pasos de firmas oficiales"
                        >
                          <button
                            type="button"
                            onClick={() => setModalFinalAbierto(true)}
                            className="px-3 py-1.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-[11px] font-black uppercase tracking-wide shadow-md animate-pulse cursor-pointer"
                          >
                            <FileBadge className="w-3.5 h-3.5 inline mr-1" />
                            Cerrar Planilla
                          </button>
                        </TooltipFvf>
                      )}

                      <TooltipFvf
                        texto="Cambiar equipo al saque"
                        detalle="Ajusta manualmente quién tiene la pelota en Z1 (para Saque/Ace)"
                      >
                        <button
                          type="button"
                          onClick={() => setServingTeam((s) => (s === "home" ? "away" : "home"))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold transition cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3 h-3" /> Saque
                        </button>
                      </TooltipFvf>

                      <TooltipFvf
                        texto="Invertir lados de la cancha"
                        detalle="Cambia visualmente Local y Visitante de izquierda a derecha"
                      >
                        <button
                          type="button"
                          onClick={() => setCambioLadoManual((v) => !v)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold transition cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" /> Lado
                        </button>
                      </TooltipFvf>
                    </div>
                  )}
                </div>

                {/* Marcador Visitante */}
                <div
                  className={`flex flex-col items-center gap-2 ${
                    isSidesSwapped ? "order-1" : "order-3"
                  }`}
                >
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-300 text-center truncate max-w-[140px]">
                    {planilla.visitante}
                  </span>
                  <motion.span
                    key={`a-${setActual.away}`}
                    initial={{ scale: 1.18 }}
                    animate={{ scale: 1 }}
                    className="font-mono text-5xl md:text-6xl font-black tabular-nums text-white"
                  >
                    {setActual.away}
                  </motion.span>

                  {!soloLectura && (
                    <div className="flex items-center gap-2">
                      <TooltipFvf
                        texto={`Sumar +1 punto a ${planilla.visitante}`}
                        detalle="Abre el modal de 5 opciones (Saque/Ace, Bloqueo, Remate, De juego o Error rival)"
                      >
                        <button
                          type="button"
                          disabled={
                            !enVivo ||
                            Boolean(ganadorPartido) ||
                            evalCierre.setListoParaCerrar ||
                            partidoCerradoOficial
                          }
                          onClick={() => setModalPuntoEquipo("away")}
                          className="w-12 h-11 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-black text-xl shadow-lg shadow-orange-500/30 active:scale-95 transition flex items-center justify-center disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Plus className="w-5 h-5" />
                        </button>
                      </TooltipFvf>
                      <TooltipFvf texto="Deshacer último punto">
                        <button
                          type="button"
                          disabled={!puedeDeshacerUltimo || deshaciendo}
                          onClick={() => void deshacerUltimo()}
                          className="w-9 h-11 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center disabled:opacity-30 transition cursor-pointer"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                      </TooltipFvf>
                    </div>
                  )}

                  <div className="flex items-center gap-2 mt-1">
                    <div className="flex gap-1">
                      {[1, 2].map((n) => (
                        <span
                          key={n}
                          className={`w-2.5 h-2.5 rounded-full ${
                            timeouts.away >= n ? "bg-[#F97316]" : "bg-white/20"
                          }`}
                        />
                      ))}
                    </div>
                    {!soloLectura && (
                      <TooltipFvf
                        texto="Pedir Tiempo Muerto (30 segundos)"
                        detalle={`Usados: ${timeouts.away} de ${MAX_TIEMPOS_POR_SET} en este set`}
                      >
                        <button
                          type="button"
                          onClick={() => pedirTiempo("away")}
                          className="inline-flex items-center gap-1 text-[10px] font-black uppercase bg-white/10 hover:bg-white/20 px-2.5 py-1 rounded-full transition cursor-pointer"
                        >
                          <Timer className="w-3 h-3 text-[#F97316]" /> Tiempo
                        </button>
                      </TooltipFvf>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* CANCHA INTERACTIVA DE VOLEIBOL */}
            <CanchaVoley
              readOnly={soloLectura}
              setActual={setActual}
              servingTeam={servingTeam}
              posHome={posHome}
              posAway={posAway}
              fullRosterHome={fullRosterHome}
              fullRosterAway={fullRosterAway}
              subHistory={subHistory}
              isSidesSwapped={isSidesSwapped}
              localNombre={planilla.local}
              visitanteNombre={planilla.visitante}
              coloresEquipo={coloresEquipo}
              colorLocalSecundario={colorLocalSecundario}
              colorVisitanteSecundario={colorVisitanteSecundario}
              canchaExpandida={canchaExpandida}
              onAbrirR5={(team) => setModalR5Equipo(team)}
              onClickJugador={(jugador, team) => {
                setJugadorAccion({ jugador, team });
                setDorsalModalValor(String(jugador.numero));
                setModoSubModal(null);
              }}
            />

            {/* Recordatorio reglamentario visible bajo la cancha */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-purple-600" />
                <strong>Regla Líbero Z4 activa:</strong> al rotar de Z5 a Z4 el Líbero sale
                automáticamente por su titular.
              </span>
              <span className="inline-flex items-center gap-1">
                <Lock className="w-3 h-3 text-slate-400" /> Errores rivales son privados para cada
                club.
              </span>
            </div>
          </div>

          {/* Sidebar Visitante */}
          {renderSidebarPlantel("away", sidebarDerAbierto, () => setSidebarDerAbierto((v) => !v))}
        </div>
      </div>

      {/* MODAL OBLIGATORIO / EDITABLE DE CUERPO ARBITRAL */}
      {modalArbitrosAbierto && (
        <ModalArbitrosPlanilla
          abierto={modalArbitrosAbierto}
          obligatorio={modalArbitrosObligatorio}
          arbitrosDisponibles={arbitrosDisponibles}
          inicial={cuerpoArbitral}
          guardando={guardandoArbitros}
          onConfirmar={(datos) => void confirmarCuerpoArbitral(datos)}
          onCerrar={() => {
            if (!modalArbitrosObligatorio) setModalArbitrosAbierto(false);
          }}
        />
      )}

      {/* MODAL PRE-PARTIDO DE FIRMAS OBLIGATORIAS DE DIRECTORES TÉCNICOS (DT) */}
      <ModalFirmasDtPrePartido
        abierto={modalDtAbierto}
        matchId={planilla.matchId}
        nombreLocal={planilla.local}
        nombreVisitante={planilla.visitante}
        dtLocalNombreInicial={planilla.cuerpoTecnico?.dtLocal ?? ""}
        dtVisitanteNombreInicial={planilla.cuerpoTecnico?.dtVisitante ?? ""}
        firmas={firmas}
        soloLectura={soloLectura || partidoCerradoOficial}
        onFirmasActualizadas={(
          nuevasFirmasDt: FirmasDtPrePartidoEstado,
          mapaActualizado?: MapaFirmas
        ) => {
          if (mapaActualizado) {
            setFirmasOverride((prev) => ({ ...prev, ...mapaActualizado }));
          } else {
            setFirmasOverride((prev) => ({
              ...prev,
              dt_local: {
                path: nuevasFirmasDt.local.path ?? prev.dt_local?.path ?? null,
                nombre: nuevasFirmasDt.local.nombre,
                firmo: nuevasFirmasDt.local.firmo,
                firmadoAt: nuevasFirmasDt.local.firmadoAt ?? null,
                dataUrl: nuevasFirmasDt.local.imagenUrl ?? prev.dt_local?.dataUrl ?? null,
              },
              dt_visitante: {
                path: nuevasFirmasDt.visitante.path ?? prev.dt_visitante?.path ?? null,
                nombre: nuevasFirmasDt.visitante.nombre,
                firmo: nuevasFirmasDt.visitante.firmo,
                firmadoAt: nuevasFirmasDt.visitante.firmadoAt ?? null,
                dataUrl: nuevasFirmasDt.visitante.imagenUrl ?? prev.dt_visitante?.dataUrl ?? null,
              },
            }));
          }
          router.refresh();
          if (
            autoIniciarTrasDt &&
            nuevasFirmasDt.local.firmo &&
            nuevasFirmasDt.visitante.firmo
          ) {
            setModalDtAbierto(false);
            void iniciarPartidoEnVivo(true);
          }
        }}
        onCerrar={() => {
          setAutoIniciarTrasDt(false);
          setModalDtAbierto(false);
        }}
      />

      {/* MODAL DE WALKOVER (W.O.) */}
      <AnimatePresence>
        {woModalAbierto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[130] bg-[#1A2A44]/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setWoModalAbierto(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200"
            >
              <div className="bg-gradient-to-r from-[#1A2A44] to-[#243B61] px-5 py-4 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Flag className="w-5 h-5 text-[#F97316]" />
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-orange-300">
                      Resolución reglamentaria FVF
                    </p>
                    <h3 className="font-serif text-lg font-black">Declarar Walkover (W.O.)</h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWoModalAbierto(false)}
                  className="min-h-[40px] min-w-[40px] rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <div>
                  <p className="text-xs font-black text-[#1A2A44] mb-2">
                    ¿Qué equipo NO se presentó? (se asigna {Math.ceil(formatoSets / 2)}-0 con
                    parciales 25-0 al rival)
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(["home", "away"] as LadoEquipo[]).map((lado) => {
                      const nombre = lado === "home" ? planilla.local : planilla.visitante;
                      const sel = woEquipoAusente === lado;
                      return (
                        <button
                          key={lado}
                          type="button"
                          onClick={() => setWoEquipoAusente(lado)}
                          className={`min-h-[48px] px-3 py-2.5 rounded-2xl border text-xs font-black transition cursor-pointer ${
                            sel
                              ? "border-rose-500 bg-rose-50 text-rose-900 ring-2 ring-rose-200"
                              : "border-slate-200 bg-slate-50 text-[#1A2A44] hover:border-slate-300"
                          }`}
                        >
                          <span className="block text-[9px] uppercase tracking-wider opacity-70">
                            Ausente ({lado === "home" ? "Local" : "Visitante"})
                          </span>
                          <span className="truncate block">{nombre}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="wo-obs-input"
                    className="block text-xs font-black text-[#1A2A44] mb-1"
                  >
                    Observaciones del W.O. (obligatorias)
                  </label>
                  <textarea
                    id="wo-obs-input"
                    rows={3}
                    value={woObservacionesInput}
                    onChange={(e) => setWoObservacionesInput(e.target.value)}
                    placeholder="Ej: Cumplido el tiempo reglamentario de tolerancia (15 min), el equipo no presentó mínimo de 6 jugadores."
                    className="w-full rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#1A2A44] focus:border-[#F97316] focus:outline-none resize-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setWoModalAbierto(false)}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmWalkover}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    Continuar a firmas W.O.
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL SECUENCIAL DE FINALIZACIÓN DE PARTIDO (4 PASOS OBLIGATORIOS + DESTACADOS + HOMOLOGACIÓN) */}
      {modalFinalAbierto && (
        <ModalFinalizacionVoley
          abierto={modalFinalAbierto}
          matchId={planilla.matchId}
          localNombre={planilla.local}
          visitanteNombre={planilla.visitante}
          torneo={planilla.torneo}
          categoria={planilla.categoria}
          sets={sets}
          formatoSets={formatoSets}
          ganador={ganadorPartido}
          modoCierre={modoCierreModal}
          isAdminOverride={modoSecretaria}
          jugadoresDisponibles={jugadoresDisponiblesDestacados}
          destacadosIniciales={destacadosSugeridos}
          observacionesIniciales={observacionesCierre}
          capitanLocalNombreInicial={capitanLocalNombre}
          capitanVisitanteNombreInicial={capitanVisitanteNombre}
          primerArbitroNombreInicial={cuerpoArbitral.arbitroPrincipalNombre}
          tieneSegundoArbitro={tieneSegundoArbitro}
          segundoArbitroNombreInicial={segundoArbitroNombreEfectivo}
          planilleroNombreSesion={planilleroNombreSesionEfectivo}
          firmasPrevias={{
            capitanLocal: firmas.capitan_local?.dataUrl ?? null,
            capitanVisitante: firmas.capitan_visitante?.dataUrl ?? null,
            primerArbitro: firmas.principal?.dataUrl ?? null,
            segundoArbitro: firmas.segundo_arbitro?.dataUrl ?? null,
            planillero: firmas.planillero?.dataUrl ?? null,
          }}
          onConfirmarCierre={finalizarPartidoConFirmas}
          onHomologarAdmin={
            modoSecretaria
              ? async (payload: PayloadHomologacionAdminVoley) => {
                  const setsGan = setsGanadosPorLado(sets);
                  const res = await homologateMatchSheetAction({
                    matchId: planilla.matchId,
                    passwordInput: payload.passwordInput,
                    adminNotes: payload.adminNotes,
                    adminSignature: payload.adminSignature,
                    homeScore: setsGan.home,
                    awayScore: setsGan.away,
                    status:
                      payload.modoCierre === "wo"
                        ? "wo"
                        : payload.modoCierre === "suspendido"
                          ? "suspendido"
                          : "jugado",
                    finalSheetData: {
                      ...armarSheetData({
                        sets,
                        setIdx,
                        serving: servingTeam,
                        posHome,
                        posAway,
                        benchHome,
                        benchAway,
                        eventos: eventosPunto,
                      }),
                      observaciones: payload.observaciones,
                      destacados: payload.destacados,
                      firmas,
                    },
                  });
                  if (!res.success) {
                    return { ok: false, error: res.error };
                  }
                  setCierreOficialConfirmado(true);
                  setModalFinalAbierto(false);
                  setEnVivo(false);
                  notificar("ok", "¡Planilla homologada oficialmente por Secretaría FVF!");
                  router.refresh();
                  return { ok: true };
                }
              : undefined
          }
          onCerrar={() => setModalFinalAbierto(false)}
        />
      )}

      {/* MODAL DE 5 OPCIONES DE PUNTO */}
      {modalPuntoEquipo !== null && (
        <ModalTipoPunto
          abierto={modalPuntoEquipo !== null}
          equipoAnotador={modalPuntoEquipo}
          nombreAnotador={modalPuntoEquipo === "away" ? planilla.visitante : planilla.local}
          nombreRival={modalPuntoEquipo === "away" ? planilla.local : planilla.visitante}
          colorAnotador={
            modalPuntoEquipo === "away" ? coloresEquipo.away[0] : coloresEquipo.home[0]
          }
          colorRival={
            modalPuntoEquipo === "away" ? coloresEquipo.home[0] : coloresEquipo.away[0]
          }
          canchaAnotador={canchaAnotadorModal}
          canchaRival={canchaRivalModal}
          sacadorAnotador={obtenerSacadorEnCancha(
            modalPuntoEquipo === "away" ? posAway : posHome
          )}
          onCancelar={() => setModalPuntoEquipo(null)}
          onConfirmar={(res) => {
            void confirmarPuntoConOrigen(modalPuntoEquipo, res);
          }}
        />
      )}

      {/* MODAL R5 INICIAL */}
      {modalR5Equipo !== null && (
        <ModalR5Voley
          abierto={modalR5Equipo !== null}
          team={modalR5Equipo}
          teamNombre={modalR5Equipo === "away" ? planilla.visitante : planilla.local}
          setNumero={setActual.numero}
          colorPrimario={
            modalR5Equipo === "away" ? coloresEquipo.away[0] : coloresEquipo.home[0]
          }
          plantelDisponible={modalR5Equipo === "away" ? fullRosterAway : fullRosterHome}
          onCerrar={() => setModalR5Equipo(null)}
          onConfirmar={(titulares, liberosIds) => {
            confirmarR5(modalR5Equipo, titulares, liberosIds);
          }}
        />
      )}

      {/* MODAL SELECTOR DE COLORES DE CAMISETA (16 PRESETS + PICKER LIBRE PRIMARIO/SECUNDARIO) */}
      {editandoColor !== null && (
        <ModalColoresCamiseta
          abierto={editandoColor !== null}
          equipoNombre={editandoColor === "away" ? planilla.visitante : planilla.local}
          primarioActual={
            editandoColor === "away" ? colorVisitantePrimario : colorLocalPrimario
          }
          secundarioActual={
            editandoColor === "away" ? colorVisitanteSecundario : colorLocalSecundario
          }
          onCerrar={() => setEditandoColor(null)}
          onConfirmar={(primario, secundario) => {
            void confirmarColoresCamiseta(editandoColor, primario, secundario);
          }}
        />
      )}

      {/* MODAL RÁPIDO DE SELECCIÓN DE CAPITÁN (DESDE CHECKLIST) */}
      <AnimatePresence>
        {modalCapitanEquipo && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[115] bg-[#1A2A44]/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setModalCapitanEquipo(null)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 flex flex-col max-h-[85vh]"
            >
              <div className="bg-gradient-to-r from-[#1A2A44] to-[#243B61] text-white px-5 py-4 flex items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                    Designar Capitán (C) en 1 clic
                  </span>
                  <h3 className="font-serif text-lg font-black leading-tight">
                    {modalCapitanEquipo === "home" ? planilla.local : planilla.visitante}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setModalCapitanEquipo(null)}
                  className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Pestañas Local / Visitante para elegir ambos capitanes rápido */}
              <div className="grid grid-cols-2 gap-1.5 p-3 bg-slate-50 border-b border-slate-200">
                {(["home", "away"] as LadoEquipo[]).map((lado) => {
                  const roster = lado === "home" ? fullRosterHome : fullRosterAway;
                  const tieneCap = roster.some((p) => p.esCapitan);
                  const activo = modalCapitanEquipo === lado;
                  return (
                    <button
                      key={lado}
                      type="button"
                      onClick={() => setModalCapitanEquipo(lado)}
                      className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        activo
                          ? "bg-[#1A2A44] text-white shadow-sm"
                          : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <span className="truncate">
                        {lado === "home" ? planilla.local : planilla.visitante}
                      </span>
                      {tieneCap ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="p-4 overflow-y-auto flex flex-col gap-2">
                {(modalCapitanEquipo === "home" ? fullRosterHome : fullRosterAway).length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6 italic">
                    No hay jugadores cargados en este plantel.
                  </p>
                ) : (
                  (modalCapitanEquipo === "home" ? fullRosterHome : fullRosterAway).map((j) => (
                    <button
                      key={j.id}
                      type="button"
                      onClick={async () => {
                        const ladoActual = modalCapitanEquipo;
                        await designarCapitanEquipo(ladoActual, j.id);
                        const otroLado: LadoEquipo = ladoActual === "home" ? "away" : "home";
                        const otroRoster = otroLado === "home" ? fullRosterHome : fullRosterAway;
                        if (!otroRoster.some((p) => p.esCapitan)) {
                          setModalCapitanEquipo(otroLado);
                        } else {
                          setModalCapitanEquipo(null);
                        }
                      }}
                      className={`min-h-[44px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border transition cursor-pointer ${
                        j.esCapitan
                          ? "border-amber-400 bg-amber-50 text-[#1A2A44] shadow-xs"
                          : "border-slate-200 bg-white hover:border-[#F97316] hover:bg-orange-50/40 text-[#1A2A44]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-9 h-9 rounded-xl bg-[#1A2A44] text-white font-black text-xs flex items-center justify-center shrink-0">
                          #{j.numero}
                        </span>
                        <div className="text-left min-w-0">
                          <p className="text-xs font-black truncate">{j.nombre}</p>
                          <p className="text-[10px] text-slate-500 font-bold">
                            {j.zona ? `En cancha · Z${j.zona}` : "En banco"}
                            {j.esLibero ? " · Líbero" : ""}
                          </p>
                        </div>
                      </div>
                      {j.esCapitan ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 text-[#1A2A44] px-2.5 py-1 text-[10px] font-black uppercase shrink-0">
                          <Crown className="w-3 h-3 fill-current" /> Capitán
                        </span>
                      ) : (
                        <span className="text-[10px] font-black uppercase text-[#F97316] shrink-0">
                          Marcar C
                        </span>
                      )}
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL ACCIÓN DE JUGADOR (DORSAL / CAPITÁN / SUSTITUCIÓN / LÍBERO / TARJETAS FIVB) */}
      <AnimatePresence>
        {jugadorAccion && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[115] bg-[#1A2A44]/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => {
              setJugadorAccion(null);
              setModoSubModal(null);
            }}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 flex flex-col gap-4 border border-slate-200"
            >
              <div className="flex items-center justify-between">
                <div className="min-w-0 pr-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-[#F97316]">
                    Zona Z{jugadorAccion.jugador.zona ?? "—"} ·{" "}
                    {jugadorAccion.team === "home" ? planilla.local : planilla.visitante}
                  </span>
                  <h3 className="font-serif text-lg font-black text-[#1A2A44] truncate">
                    #{jugadorAccion.jugador.numero} {jugadorAccion.jugador.nombre}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setJugadorAccion(null);
                    setModoSubModal(null);
                  }}
                  className="p-1.5 rounded-full hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4 text-slate-500" />
                </button>
              </div>

              {!modoSubModal ? (
                <div className="flex flex-col gap-2.5">
                  {/* Edición rápida de Dorsal (#) + Botón Capitán (C) */}
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 flex flex-col gap-2.5">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void guardarDorsalJugador(
                          jugadorAccion.team,
                          jugadorAccion.jugador.id,
                          dorsalModalValor
                        );
                      }}
                      className="flex items-center justify-between gap-2"
                    >
                      <label
                        htmlFor="dorsal-jugador-modal"
                        className="text-[11px] font-black uppercase tracking-wider text-slate-600"
                      >
                        Dorsal (#1–99)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          id="dorsal-jugador-modal"
                          type="number"
                          min={1}
                          max={99}
                          value={dorsalModalValor}
                          onChange={(e) => setDorsalModalValor(e.target.value.slice(0, 2))}
                          className="w-16 h-9 rounded-xl border border-slate-300 bg-white text-center font-mono font-black text-sm text-[#1A2A44] focus:border-[#F97316] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={guardandoJugadorId === jugadorAccion.jugador.id}
                          className="h-9 px-3 rounded-xl bg-[#1A2A44] hover:bg-[#243B61] text-white text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5 text-[#F97316]" /> Guardar
                        </button>
                      </div>
                    </form>

                    <TooltipFvf
                      texto={
                        jugadorAccion.jugador.esCapitan
                          ? "Capitán actual del equipo"
                          : "Designar como único Capitán (C) del equipo"
                      }
                      detalle="Actualiza el distintivo C en cancha, banco y checklist oficial"
                      className="w-full"
                    >
                      <button
                        type="button"
                        disabled={guardandoJugadorId === jugadorAccion.jugador.id}
                        onClick={() =>
                          void designarCapitanEquipo(jugadorAccion.team, jugadorAccion.jugador.id)
                        }
                        className={`w-full min-h-[40px] py-2 px-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer border ${
                          jugadorAccion.jugador.esCapitan
                            ? "bg-amber-400 border-amber-500 text-[#1A2A44] shadow-xs"
                            : "bg-white border-amber-300 text-amber-800 hover:bg-amber-50"
                        }`}
                      >
                        <Crown className="w-4 h-4 fill-current" />
                        {jugadorAccion.jugador.esCapitan
                          ? "Capitán actual (C)"
                          : "Designar Capitán (C)"}
                      </button>
                    </TooltipFvf>
                  </div>

                  <TooltipFvf
                    texto="Sustitución reglamentaria"
                    detalle={`Consume 1 de los ${MAX_SUSTITUCIONES_POR_SET} cambios por set y respeta emparejamiento`}
                    className="w-full"
                  >
                    <button
                      type="button"
                      onClick={() => setModoSubModal("regular")}
                      className="w-full py-3 rounded-2xl bg-[#1A2A44] hover:bg-[#243B61] text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4 text-[#F97316]" /> Sustitución (
                      {subsCount[jugadorAccion.team]}/{MAX_SUSTITUCIONES_POR_SET})
                    </button>
                  </TooltipFvf>

                  <TooltipFvf
                    texto="Reemplazo de Líbero (sin límite)"
                    detalle="Solo habilitado en zonas zagueras Z1, Z5 y Z6 (nunca en la red)"
                    className="w-full"
                  >
                    <button
                      type="button"
                      onClick={() => setModoSubModal("libero")}
                      className="w-full py-3 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Shield className="w-4 h-4" /> Reemplazo por Líbero
                    </button>
                  </TooltipFvf>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                    <TooltipFvf texto="Amonestación formal (sin punto rival)" className="w-full">
                      <button
                        type="button"
                        onClick={() => void aplicarSancionFivb("amarilla")}
                        className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-[#1A2A44] font-black text-[11px] uppercase cursor-pointer"
                      >
                        🟨 Amarilla
                      </button>
                    </TooltipFvf>
                    <TooltipFvf texto="Castigo: +1 punto y saque para el rival" className="w-full">
                      <button
                        type="button"
                        onClick={() => void aplicarSancionFivb("roja")}
                        className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-[11px] uppercase cursor-pointer"
                      >
                        🟥 Roja (+1)
                      </button>
                    </TooltipFvf>
                    <TooltipFvf texto="Amarilla + Roja juntas: expulsión del set" className="w-full">
                      <button
                        type="button"
                        onClick={() => void aplicarSancionFivb("expulsion_set")}
                        className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-red-600 text-white font-black text-[11px] uppercase cursor-pointer"
                      >
                        Expulsión Set
                      </button>
                    </TooltipFvf>
                    <TooltipFvf texto="Amarilla + Roja separadas: fuera del partido" className="w-full">
                      <button
                        type="button"
                        onClick={() => void aplicarSancionFivb("descalificacion")}
                        className="w-full py-2.5 rounded-xl bg-slate-900 text-red-400 border border-red-500 font-black text-[11px] uppercase cursor-pointer"
                      >
                        Descalificación
                      </button>
                    </TooltipFvf>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
                  <p className="text-[11px] font-bold text-slate-500">
                    {modoSubModal === "libero"
                      ? "Elegí el Líbero (o titular de regreso) del banco:"
                      : "Elegí el suplente para ingresar:"}
                  </p>
                  {(jugadorAccion.team === "home" ? benchHome : benchAway)
                    .filter((b) =>
                      modoSubModal === "libero"
                        ? jugadorAccion.jugador.esLibero
                          ? !b.esLibero
                          : Boolean(b.esLibero)
                        : !b.esLibero
                    )
                    .map((suplente) => (
                      <button
                        key={suplente.id}
                        type="button"
                        onClick={() =>
                          ejecutarCambioJugador(suplente, modoSubModal === "libero")
                        }
                        className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 hover:border-[#F97316] hover:bg-orange-50/40 transition cursor-pointer"
                      >
                        <span className="font-bold text-xs text-[#1A2A44]">
                          #{suplente.numero} {suplente.nombre}
                        </span>
                        <span className="text-[10px] font-black text-[#F97316] uppercase">
                          Ingresar
                        </span>
                      </button>
                    ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TEMPORIZADOR DE TIEMPO MUERTO (30s) O DESCANSO ENTRE SETS (3 min, minimizable) */}
      <AnimatePresence>
        {timerModal && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className={
              timerModal.minimizado
                ? "fixed bottom-5 right-5 z-[120] w-72 bg-white rounded-2xl shadow-2xl border-2 border-[#1A2A44] overflow-hidden"
                : "fixed inset-0 z-[120] bg-[#1A2A44]/75 backdrop-blur-sm flex items-center justify-center p-4"
            }
          >
            <div
              className={
                timerModal.minimizado
                  ? "w-full"
                  : "bg-white rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden border border-slate-200"
              }
            >
              <div className="bg-gradient-to-r from-[#1A2A44] to-[#243B61] px-4 py-3 text-white flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider">
                  {timerModal.tipo === "descanso"
                    ? "Descanso entre sets (3 min)"
                    : `Tiempo Muerto · ${
                        timerModal.tipo === "home" ? planilla.local : planilla.visitante
                      }`}
                </span>
                <div className="flex items-center gap-1">
                  {timerModal.tipo === "descanso" && (
                    <button
                      type="button"
                      onClick={() =>
                        setTimerModal((prev) =>
                          prev ? { ...prev, minimizado: !prev.minimizado } : null
                        )
                      }
                      className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
                    >
                      {timerModal.minimizado ? (
                        <Maximize2 className="w-3.5 h-3.5" />
                      ) : (
                        <Minimize2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTimerModal(null)}
                    className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="p-6 text-center flex flex-col items-center gap-2">
                <span className="font-mono text-6xl font-black text-[#1A2A44] tabular-nums">
                  {Math.floor(timerModal.restante / 60)
                    .toString()
                    .padStart(2, "0")}
                  :{(timerModal.restante % 60).toString().padStart(2, "0")}
                </span>
                {timerModal.restante === 0 ? (
                  <span className="text-xs font-black uppercase text-red-600 animate-pulse">
                    ¡Tiempo cumplido! Reanudar el juego
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400 font-bold">
                    Cronómetro oficial FVF
                  </span>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
