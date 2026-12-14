"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
  Play,
  Maximize2,
  Minimize2,
  Lock,
} from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import { CanchaVoley, colorContrasteTexto } from "./CanchaVoley";
import { ModalTipoPunto } from "./ModalTipoPunto";
import { ModalR5Voley } from "./ModalR5Voley";
import {
  DURACION_DESCANSO_SET_SEG,
  DURACION_TIEMPO_VOLEY_SEG,
  MAX_SUSTITUCIONES_POR_SET,
  MAX_TIEMPOS_POR_SET,
  TITULARES_VOLEY,
  esCambioDeLadoTieBreak,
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
  type LadoEquipo,
  type OrigenPuntoVoley,
  type SetVoley,
  type TipoSancionFivb,
} from "@/lib/core/rules/voleyRules";
import {
  eliminarEventoVoleyAction,
  guardarEstadoPlanillaVoley,
  registrarPuntoVoleyAction,
  registrarSancionFivbAction,
} from "@/lib/actions/voley.actions";
import type { PlanillaEnVivo } from "@/lib/actions/planilla-en-vivo.actions";

const PALETA_CAMISETAS = [
  "#1A2A44",
  "#F97316",
  "#2563EB",
  "#E11D48",
  "#16A34A",
  "#7C3AED",
  "#D97706",
  "#111827",
  "#FFFFFF",
];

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

/**
 * PLANILLA DE VOLEIBOL EN VIVO ULTRA PREMIUM — FVF 2027
 * -----------------------------------------------------
 * - Sidebars de planteles colapsables en ambos costados para expandir la cancha al máximo.
 * - Checklist Pre-Partido (árbitros, convocatorias, R5 6 titulares, capitanes, dorsales únicos).
 * - Formato de sets configurable en vivo (Bo3 o Bo5, adaptable en fase regular y Play-Offs).
 * - Regla automática obligatoria del Líbero en Z4 (al rotar Z5 → Z4 reingresa el titular).
 * - Modal inteligente de 5 tipos de punto al tocar +1 (Saque/Ace automático Z1, Bloqueo,
 *   Remate, De juego y Error rival sobre las 6 camisetas en cancha).
 * - Cartelitos TooltipFvf explicativos en cada botón.
 */
export function PlanillaVoleyEnVivo({
  planilla,
  formatoInicial = 5,
}: {
  planilla: PlanillaEnVivo;
  formatoInicial?: FormatoSets;
}) {
  const soloLectura = planilla.sheetStatus === "aprobada" && !planilla.esAdmin;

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
    planilla.statusPartido === "en_curso" || planilla.liveStatus !== "sin_iniciar"
  );
  const [sets, setSets] = useState<SetVoley[]>([{ numero: 1, home: 0, away: 0, finalizado: false }]);
  const [setIdx, setSetIdx] = useState(0);
  const [posHome, setPosHome] = useState<(JugadorCanchaVoley | null)[]>(Array(6).fill(null));
  const [posAway, setPosAway] = useState<(JugadorCanchaVoley | null)[]>(Array(6).fill(null));
  const [benchHome, setBenchHome] = useState<JugadorCanchaVoley[]>(inicialesHome);
  const [benchAway, setBenchAway] = useState<JugadorCanchaVoley[]>(inicialesAway);
  const [servingTeam, setServingTeam] = useState<LadoEquipo | null>("home");
  const [reemplazosLiberoHome, setReemplazosLiberoHome] = useState<Record<string, string>>({});
  const [reemplazosLiberoAway, setReemplazosLiberoAway] = useState<Record<string, string>>({});
  const [timeouts, setTimeouts] = useState({ home: 0, away: 0 });
  const [subsCount, setSubsCount] = useState({ home: 0, away: 0 });
  const [subHistory, setSubHistory] = useState<HistorialCambioVoley[]>([]);
  const [eventosPunto, setEventosPunto] = useState<EventoPuntoVoley[]>([]);
  const [historialUndo, setHistorialUndo] = useState<SnapshotVoley[]>([]);
  const [cambioLadoManual, setCambioLadoManual] = useState(false);

  // Colores dinámicos de camiseta
  const [coloresEquipo, setColoresEquipo] = useState<{
    home: [string, string];
    away: [string, string];
  }>({
    home: [planilla.colorLocal || "#1A2A44", "#94A3B8"],
    away: [planilla.colorVisitante || "#F97316", "#FDBA74"],
  });
  const [editandoColor, setEditandoColor] = useState<LadoEquipo | null>(null);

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
  const canchaExpandida = !sidebarIzqAbierto && !sidebarDerAbierto;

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

  // Checklist Pre-Partido FVF (fusionado)
  const checklist = useMemo(() => {
    const r5HomeOk = posHome.filter(Boolean).length === TITULARES_VOLEY;
    const r5AwayOk = posAway.filter(Boolean).length === TITULARES_VOLEY;
    const capHome = fullRosterHome.some((p) => p.esCapitan);
    const capAway = fullRosterAway.some((p) => p.esCapitan);
    const numHomeOk = new Set(fullRosterHome.map((p) => p.numero)).size === fullRosterHome.length;
    const numAwayOk = new Set(fullRosterAway.map((p) => p.numero)).size === fullRosterAway.length;
    const arbitroOk = Boolean(planilla.arbitroPrincipalId);
    return [
      {
        clave: "conv",
        titulo: "Convocatorias confirmadas",
        ok: Boolean(planilla.confirmadaLocal) && Boolean(planilla.confirmadaVisitante),
      },
      { clave: "arb", titulo: "1er Árbitro designado", ok: arbitroOk },
      {
        clave: "r5",
        titulo: `Formación R5 (${TITULARES_VOLEY} titulares c/u)`,
        ok: r5HomeOk && r5AwayOk,
      },
      { clave: "cap", titulo: "Capitanes marcados", ok: capHome && capAway },
      { clave: "num", titulo: "Camisetas sin repetidos", ok: numHomeOk && numAwayOk },
    ];
  }, [
    posHome,
    posAway,
    fullRosterHome,
    fullRosterAway,
    planilla.confirmadaLocal,
    planilla.confirmadaVisitante,
    planilla.arbitroPrincipalId,
  ]);

  const checklistCompleto = checklist.every((c) => c.ok);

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
    statusOpcional?: string
  ) => {
    setGuardando(true);
    await guardarEstadoPlanillaVoley({
      matchId: planilla.matchId,
      formatoSets,
      setActual: nextSetIdx + 1,
      saqueTeamId:
        nextServing === "home"
          ? planilla.homeTeamId
          : nextServing === "away"
            ? planilla.awayTeamId
            : null,
      sets: nextSets,
      homeTeamId: planilla.homeTeamId,
      awayTeamId: planilla.awayTeamId,
      statusPartido: statusOpcional,
      sheetData: {
        formatoSets,
        sets: nextSets,
        currentSetIdx: nextSetIdx,
        servingTeam: nextServing,
        posHome: nextPosHome,
        posAway: nextPosAway,
        benchHome: nextBenchHome,
        benchAway: nextBenchAway,
        teamColors: coloresEquipo,
        pointEvents: nextEventos,
      },
    });
    setGuardando(false);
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
    notificar("ok", `Formación R5 confirmada para ${team === "home" ? planilla.local : planilla.visitante}.`);
  };

  // Al confirmar el modal de 5 opciones del punto
  const confirmarPuntoConOrigen = async (
    team: LadoEquipo,
    detalle: { origen: OrigenPuntoVoley; scorerPlayerId: string | null; errorPlayerId: string | null }
  ) => {
    setModalPuntoEquipo(null);

    if (puedeCerrarSetVoley(setActual.home, setActual.away, setIdx, formatoSets)) {
      notificar("alerta", "Este set ya alcanzó el puntaje de cierre. Tocá 'Cerrar Set' para avanzar.");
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
    setHistorialUndo((prev) => [...prev.slice(-25), snap]);

    await sincronizarConServidor(
      nextSets,
      setIdx,
      team,
      nextPosHome,
      nextPosAway,
      nextBenchHome,
      nextBenchAway,
      nextEventos,
      "en_curso"
    );
  };

  // Deshacer último punto / rotación / salida líbero
  const deshacerUltimo = async () => {
    if (historialUndo.length === 0) return;
    const ultimo = historialUndo[historialUndo.length - 1];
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
    const nextEventos = eventosPunto.slice(0, -1);
    setEventosPunto(nextEventos);

    if (ultimo.ultimoEventoId) {
      await eliminarEventoVoleyAction(planilla.matchId, ultimo.ultimoEventoId);
    }
    await sincronizarConServidor(
      ultimo.sets,
      ultimo.setIdx,
      ultimo.servingTeam,
      ultimo.posHome,
      ultimo.posAway,
      ultimo.benchHome,
      ultimo.benchAway,
      nextEventos
    );
    notificar("info", "Se deshizo el último punto y se restauró la rotación anterior.");
  };

  // Cerrar set actual y pasar al descanso de 3 min (o fin de partido)
  const cerrarSetActual = async () => {
    if (!puedeCerrarSetVoley(setActual.home, setActual.away, setIdx, formatoSets)) {
      const obj = puntajeObjetivoSet(setIdx, formatoSets);
      notificar("alerta", `Para cerrar el Set ${setIdx + 1} se necesitan ${obj} puntos con diferencia de 2.`);
      return;
    }

    const nextSets = sets.map((s, i) => (i === setIdx ? { ...s, finalizado: true } : s));
    const ganador = partidoTieneGanador(nextSets, formatoSets);

    if (ganador || setIdx >= formatoSets - 1) {
      setSets(nextSets);
      await sincronizarConServidor(
        nextSets,
        setIdx,
        servingTeam,
        posHome,
        posAway,
        benchHome,
        benchAway,
        eventosPunto,
        "jugado"
      );
      notificar(
        "ok",
        `¡Partido finalizado! Ganó ${ganador === "home" ? planilla.local : planilla.visitante}.`
      );
      return;
    }

    // Pasar al siguiente set y limpiar cancha para nuevo R5
    const nextIdx = setIdx + 1;
    const setsConNuevo = [...nextSets, { numero: nextIdx + 1, home: 0, away: 0, finalizado: false }];
    const resetHome = fullRosterHome.map((p) => ({ ...p, zona: undefined }));
    const resetAway = fullRosterAway.map((p) => ({ ...p, zona: undefined }));

    setSets(setsConNuevo);
    setSetIdx(nextIdx);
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

    await sincronizarConServidor(
      setsConNuevo,
      nextIdx,
      servingTeam,
      Array(6).fill(null),
      Array(6).fill(null),
      resetHome,
      resetAway,
      eventosPunto
    );
  };

  // Tiempo muerto (30 segundos)
  const pedirTiempo = (team: LadoEquipo) => {
    if (timeouts[team] >= MAX_TIEMPOS_POR_SET) {
      notificar("alerta", `El equipo ya usó sus ${MAX_TIEMPOS_POR_SET} tiempos pedidos en este set.`);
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
        // Guardamos a quién reemplazó el Líbero para devolverlo automáticamente al llegar a Z4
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
    });

    if (sancion === "roja") {
      // Roja FIVB = +1 punto y saque para el rival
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

  const renderSidebarPlantel = (lado: LadoEquipo, abierto: boolean, onToggle: () => void) => {
    const esLocal = lado === "home";
    const nombre = esLocal ? planilla.local : planilla.visitante;
    const banco = esLocal ? benchHome : benchAway;
    const primario = coloresEquipo[lado][0];
    const contraste = colorContrasteTexto(primario);
    const esIzquierda = (lado === "home" && !isSidesSwapped) || (lado === "away" && isSidesSwapped);

    return (
      <motion.aside
        layout
        transition={{ type: "spring", stiffness: 320, damping: 30 }}
        className={`bg-white rounded-3xl border border-slate-200 shadow-sm flex flex-col overflow-hidden shrink-0 ${
          abierto ? "w-full lg:w-64" : "w-full lg:w-14"
        }`}
      >
        {/* Cabecera del sidebar con botón colapsable + color */}
        <div
          className={`flex items-center ${abierto ? "justify-between p-3.5" : "justify-center p-2.5 flex-col gap-2"}`}
          style={{ backgroundColor: primario, color: contraste }}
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
                texto="Personalizar color de camiseta"
                detalle="Cambia el color de las camisetas de este equipo en la cancha"
              >
                <button
                  type="button"
                  onClick={() => setEditandoColor(lado)}
                  className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30 transition cursor-pointer"
                >
                  <Palette className="w-3.5 h-3.5" />
                </button>
              </TooltipFvf>
            )}

            <TooltipFvf
              texto={abierto ? "Minimizar plantel" : `Expandir plantel ${nombre}`}
              detalle={
                abierto
                  ? "Oculta esta barra lateral para agrandar la cancha central"
                  : "Muestra el banco de suplentes y opciones de este equipo"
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
          <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-1.5 max-h-[380px] lg:max-h-[520px]">
            <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Banco ({banco.length})
              </span>
              <span className="text-[10px] font-bold text-slate-500">
                Cambios: {subsCount[lado]}/{MAX_SUSTITUCIONES_POR_SET}
              </span>
            </div>

            {banco.length === 0 ? (
              <p className="text-[11px] text-slate-400 italic text-center py-6">
                Sin suplentes en banco.
              </p>
            ) : (
              banco.map((j) => (
                <div
                  key={j.id}
                  className="flex items-center gap-2 p-2 rounded-xl border border-slate-100 hover:border-slate-300 hover:bg-slate-50 transition"
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs shrink-0 ${
                      j.esLibero
                        ? "bg-purple-600 text-white"
                        : "bg-slate-100 text-[#1A2A44]"
                    }`}
                  >
                    #{j.numero}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#1A2A44] truncate">{j.nombre}</p>
                    <div className="flex items-center gap-1 mt-0.5">
                      {j.esLibero && (
                        <span className="text-[8px] font-black uppercase bg-purple-100 text-purple-700 px-1.5 py-0.2 rounded">
                          Líbero
                        </span>
                      )}
                      {j.esCapitan && (
                        <span className="text-[8px] font-black uppercase bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded">
                          Capitán
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          /* Vista ultra compacta cuando el sidebar está minimizado */
          <div className="hidden lg:flex flex-col items-center gap-2 py-3 px-1">
            <span className="text-[10px] font-black text-slate-400 uppercase [writing-mode:vertical-rl] rotate-180 tracking-widest">
              {nombre.slice(0, 18)}
            </span>
            <span className="text-[10px] font-black bg-slate-100 text-[#1A2A44] rounded-full w-7 h-7 flex items-center justify-center">
              {banco.length}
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
    <div className="flex flex-col gap-4 w-full">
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

          {/* Botón rápido maximizar/restaurar ambos sidebars */}
          <TooltipFvf
            texto={canchaExpandida ? "Mostrar ambos planteles" : "Agrandar cancha al máximo"}
            detalle={
              canchaExpandida
                ? "Vuelve a abrir las barras laterales con los bancos de suplentes"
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
              {canchaExpandida ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              {canchaExpandida ? "Mostrar bancos" : "Agrandar cancha"}
            </button>
          </TooltipFvf>

          {!soloLectura && historialUndo.length > 0 && (
            <TooltipFvf
              texto="Deshacer último punto"
              detalle="Revierte el puntaje, la rotación y cualquier salida automática de Líbero"
            >
              <button
                type="button"
                onClick={deshacerUltimo}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold px-3 py-2 transition cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" /> Deshacer
              </button>
            </TooltipFvf>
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

      {/* CHECKLIST PRE-PARTIDO (antes de pasar a En Vivo) */}
      {!enVivo && !soloLectura && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-[#1A2A44]">
                Checklist Pre-Partido FVF
              </h3>
              <p className="text-[11px] text-slate-500">
                Verificá formaciones R5 (6 titulares), capitanes y dorsales antes de iniciar.
              </p>
            </div>
            <TooltipFvf
              texto="Iniciar encuentro en vivo"
              detalle="Activa la transmisión pública y habilita el tanteador oficial"
            >
              <button
                type="button"
                onClick={async () => {
                  setEnVivo(true);
                  await sincronizarConServidor(
                    sets,
                    setIdx,
                    servingTeam,
                    posHome,
                    posAway,
                    benchHome,
                    benchAway,
                    eventosPunto,
                    "en_curso"
                  );
                  notificar("ok", "¡Partido EN VIVO! Ya podés sumar puntos con estadística individual.");
                }}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer shadow ${
                  checklistCompleto
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-[#F97316] hover:bg-[#EA580C] text-white"
                }`}
              >
                <Play className="w-3.5 h-3.5" /> Iniciar Partido En Vivo
              </button>
            </TooltipFvf>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {checklist.map((item) => (
              <div
                key={item.clave}
                className={`rounded-xl px-3 py-2 border text-[11px] font-bold flex items-center gap-1.5 ${
                  item.ok
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-amber-50 border-amber-200 text-amber-800"
                }`}
              >
                {item.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                )}
                <span className="truncate">{item.titulo}</span>
              </div>
            ))}
          </div>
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
                        disabled={Boolean(ganadorPartido)}
                        onClick={() => setModalPuntoEquipo("home")}
                        className="w-12 h-11 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-black text-xl shadow-lg shadow-orange-500/30 active:scale-95 transition flex items-center justify-center disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-5 h-5" />
                      </button>
                    </TooltipFvf>
                    <TooltipFvf texto="Deshacer último punto">
                      <button
                        type="button"
                        disabled={historialUndo.length === 0}
                        onClick={deshacerUltimo}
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
                    {puedeCerrarSetVoley(setActual.home, setActual.away, setIdx, formatoSets) && (
                      <TooltipFvf
                        texto={`Cerrar Set ${setActual.numero}`}
                        detalle="Guarda el parcial oficial e inicia el descanso reglamentario de 3 min"
                      >
                        <button
                          type="button"
                          onClick={cerrarSetActual}
                          className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-black uppercase tracking-wide shadow-md animate-pulse cursor-pointer"
                        >
                          <Trophy className="w-3.5 h-3.5 inline mr-1" />
                          Cerrar Set {setActual.numero}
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
                        disabled={Boolean(ganadorPartido)}
                        onClick={() => setModalPuntoEquipo("away")}
                        className="w-12 h-11 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-black text-xl shadow-lg shadow-orange-500/30 active:scale-95 transition flex items-center justify-center disabled:opacity-40 cursor-pointer"
                      >
                        <Plus className="w-5 h-5" />
                      </button>
                    </TooltipFvf>
                    <TooltipFvf texto="Deshacer último punto">
                      <button
                        type="button"
                        disabled={historialUndo.length === 0}
                        onClick={deshacerUltimo}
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
            canchaExpandida={canchaExpandida}
            onAbrirR5={(team) => setModalR5Equipo(team)}
            onClickJugador={(jugador, team) => {
              setJugadorAccion({ jugador, team });
              setModoSubModal(null);
            }}
          />

          {/* Recordatorio reglamentario visible bajo la cancha */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-purple-600" />
              <strong>Regla Líbero Z4 activa:</strong> al rotar de Z5 a Z4 el Líbero sale automáticamente por su titular.
            </span>
            <span className="inline-flex items-center gap-1">
              <Lock className="w-3 h-3 text-slate-400" /> Errores rivales son privados para cada club.
            </span>
          </div>
        </div>

        {/* Sidebar Visitante */}
        {renderSidebarPlantel("away", sidebarDerAbierto, () => setSidebarDerAbierto((v) => !v))}
      </div>

      {/* MODAL DE 5 OPCIONES DE PUNTO */}
      <ModalTipoPunto
        abierto={modalPuntoEquipo !== null}
        equipoAnotador={modalPuntoEquipo ?? "home"}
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
          if (modalPuntoEquipo) void confirmarPuntoConOrigen(modalPuntoEquipo, res);
        }}
      />

      {/* MODAL R5 INICIAL */}
      <ModalR5Voley
        abierto={modalR5Equipo !== null}
        team={modalR5Equipo ?? "home"}
        teamNombre={modalR5Equipo === "away" ? planilla.visitante : planilla.local}
        setNumero={setActual.numero}
        colorPrimario={
          modalR5Equipo === "away" ? coloresEquipo.away[0] : coloresEquipo.home[0]
        }
        plantelDisponible={modalR5Equipo === "away" ? fullRosterAway : fullRosterHome}
        onCerrar={() => setModalR5Equipo(null)}
        onConfirmar={(titulares, liberosIds) => {
          if (modalR5Equipo) confirmarR5(modalR5Equipo, titulares, liberosIds);
        }}
      />

      {/* MODAL ACCIÓN DE JUGADOR (SUSTITUCIÓN / LÍBERO / TARJETAS FIVB) */}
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
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-[#F97316]">
                    Zona Z{jugadorAccion.jugador.zona ?? "—"}
                  </span>
                  <h3 className="font-serif text-lg font-black text-[#1A2A44]">
                    #{jugadorAccion.jugador.numero} {jugadorAccion.jugador.nombre}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setJugadorAccion(null);
                    setModoSubModal(null);
                  }}
                  className="p-1.5 rounded-full hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4 text-slate-500" />
                </button>
              </div>

              {!modoSubModal ? (
                <div className="flex flex-col gap-2.5">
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

      {/* MODAL SELECTOR DE COLOR DE CAMISETA */}
      <AnimatePresence>
        {editandoColor && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[115] bg-[#1A2A44]/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setEditandoColor(null)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-5 shadow-2xl w-full max-w-xs border border-slate-200 flex flex-col gap-4"
            >
              <h3 className="font-serif font-black text-base text-[#1A2A44]">
                Color de camiseta ({editandoColor === "home" ? planilla.local : planilla.visitante})
              </h3>
              <div className="flex flex-wrap gap-2.5 justify-center">
                {PALETA_CAMISETAS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setColoresEquipo((prev) => ({
                        ...prev,
                        [editandoColor]: [hex, prev[editandoColor][1]],
                      }));
                      setEditandoColor(null);
                    }}
                    className="w-10 h-10 rounded-full border-2 border-slate-300 shadow-sm hover:scale-110 transition cursor-pointer"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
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
                    : `Tiempo Muerto · ${timerModal.tipo === "home" ? planilla.local : planilla.visitante}`}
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
