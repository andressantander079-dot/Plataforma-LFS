/**
 * REGLAS DE VOLEIBOL FVF / FIVB — Motor de dominio puro (sin dependencias de servidor)
 * -------------------------------------------------------------------------------------
 * Incluye:
 *  - Sets Bo3 y Bo5 (25 pts dif. 2 · Tie-break 15 pts dif. 2 · cambio de lado a los 8).
 *  - Zonas oficiales FIVB (Z1..Z6), rotación horaria exacta y sacador en Z1.
 *  - Regla obligatoria del Líbero en Z4: al rotar Z5 → Z4, el líbero sale automáticamente
 *    por el jugador que había reemplazado (nunca queda en primera línea / red).
 *  - 5 orígenes de punto: Saque/Ace, Bloqueo, Remate, De juego, Error rival.
 *  - Sustituciones reglamentarias (máx. 6/set + emparejamiento) y 2 tiempos de 30 s.
 *  - Estadísticas individuales por partido con privacidad estricta de errores propios.
 */

export type FormatoSets = 3 | 5;
export type ZonaCancha = 1 | 2 | 3 | 4 | 5 | 6;
export type LadoEquipo = "home" | "away";

export type OrigenPuntoVoley =
  | "saque_ace"
  | "bloqueo"
  | "remate"
  | "de_juego"
  | "error_rival";

export type TipoSancionFivb =
  | "amarilla"
  | "roja"
  | "expulsion_set"
  | "descalificacion";

export const ZONAS_RED: readonly ZonaCancha[] = [4, 3, 2] as const;
export const ZONAS_ZAGUERAS: readonly ZonaCancha[] = [1, 6, 5] as const;
export const TITULARES_VOLEY = 6;
export const MAX_SUSTITUCIONES_POR_SET = 6;
export const MAX_TIEMPOS_POR_SET = 2;
export const DURACION_TIEMPO_VOLEY_SEG = 30;
export const DURACION_DESCANSO_SET_SEG = 180;
export const MAX_DESTACADOS_PARTIDO = 4;

export interface JugadorDestacadoPartido {
  playerId: string;
  teamId: string;
  lado: LadoEquipo;
  equipoNombre: string;
  nombre: string;
  numero: number;
  fotoUrl?: string | null;
  escudoUrl?: string | null;
}

export interface FirmasUnificadasPlanilla {
  capHome: string | null;
  capAway: string | null;
  ref1: string | null;
  ref2: string | null;
  scorer: string | null;
  dtHome: string | null;
  dtAway: string | null;
}

/**
 * Genera los sets reglamentarios 25-0 para un partido ganado por Walkover (W.O.)
 * respetando Bo3 (2-0) o Bo5 (3-0).
 */
export function generarSetsWalkoverVoley(
  formatoSets: FormatoSets,
  ganador: LadoEquipo,
  timestampIso?: string
): SetVoley[] {
  const setsObjetivo = Math.ceil(formatoSets / 2);
  const ts = timestampIso ?? new Date().toISOString();
  return Array.from({ length: setsObjetivo }, (_, i) => ({
    numero: i + 1,
    home: ganador === "home" ? 25 : 0,
    away: ganador === "away" ? 25 : 0,
    finalizado: true,
    iniciadoAt: ts,
    finalizadoAt: ts,
    duracionMin: 0,
  }));
}

/**
 * Valida el nombre del Planillero/a: exige texto real de persona (solo letras,
 * espacios, guiones o apóstrofes, sin dígitos ni símbolos), mínimo 2 caracteres.
 */
export function validarNombrePlanillero(nombre: string): { ok: boolean; error?: string } {
  const limpio = nombre.trim();
  if (limpio.length < 2) {
    return { ok: false, error: "Ingresá el nombre completo del Planillero/a." };
  }
  if (!/^[\p{L}\s'.-]+$/u.test(limpio)) {
    return {
      ok: false,
      error: "El nombre del Planillero/a debe contener únicamente letras (sin números ni símbolos).",
    };
  }
  return { ok: true };
}

export interface JugadorCanchaVoley {
  id: string;
  nombre: string;
  numero: number;
  fotoUrl?: string | null;
  esLibero?: boolean;
  esCapitan?: boolean;
  /** Zona oficial FIVB (1=saque, 6=zaguero centro, 5=zaguero izq, 4=red izq, 3=red centro, 2=red der) */
  zona?: ZonaCancha;
}

export interface SetVoley {
  numero: number;
  home: number;
  away: number;
  finalizado: boolean;
  iniciadoAt?: string | null;
  finalizadoAt?: string | null;
  duracionMin?: number | null;
}

export type GanadorVoley = "local" | "visitante";

export interface RegistroSancionVoley {
  id: string;
  setNumber: number;
  teamId: string;
  equipoNombre?: string;
  lado?: LadoEquipo;
  playerId: string | null;
  jugadorNombre: string;
  jugadorNumero?: number | null;
  sancion: TipoSancionFivb;
  scoreHome: number;
  scoreAway: number;
  marcador: string;
  createdAt: string;
}

export const ETIQUETA_SANCION_FIVB: Record<
  TipoSancionFivb,
  { titulo: string; codigo: string; descripcion: string }
> = {
  amarilla: {
    titulo: "Tarjeta Amarilla (Advertencia)",
    codigo: "A",
    descripcion: "Amonestación formal sin pérdida de punto",
  },
  roja: {
    titulo: "Tarjeta Roja (Castigo)",
    codigo: "R",
    descripcion: "Castigo: +1 punto y saque para el rival",
  },
  expulsion_set: {
    titulo: "Expulsión del Set (A+R juntas)",
    codigo: "E",
    descripcion: "Expulsado del set en curso; debe ser sustituido",
  },
  descalificacion: {
    titulo: "Descalificación (A+R separadas)",
    codigo: "D",
    descripcion: "Descalificado por el resto del partido",
  },
};

export interface EventoPuntoVoley {
  id: string;
  setNumber: number;
  /** Equipo que suma el punto en el marcador */
  scoringTeamId: string;
  origen: OrigenPuntoVoley;
  /** Jugador que anotó (saque_ace, bloqueo, remate, de_juego). Null en error_rival */
  scorerPlayerId: string | null;
  /** Jugador del equipo contrario que cometió el error (solo en error_rival) */
  errorPlayerId?: string | null;
  /** Equipo del jugador que cometió el error (solo en error_rival) */
  errorTeamId?: string | null;
  scoreHome: number;
  scoreAway: number;
  createdAt?: string;
}

// ---------------------------------------------------------------------------
// 1. REGLAS DE SETS Y TANTEADOR (Bo3 y Bo5)
// ---------------------------------------------------------------------------

export function setsParaGanar(formatoSets: FormatoSets): number {
  return formatoSets === 5 ? 3 : 2;
}

export function esSetDecisivo(setIndex0: number, formatoSets: FormatoSets): boolean {
  return formatoSets === 5 ? setIndex0 === 4 : setIndex0 === 2;
}

export function puntajeObjetivoSet(setIndex0: number, formatoSets: FormatoSets): number {
  return esSetDecisivo(setIndex0, formatoSets) ? 15 : 25;
}

export function puedeCerrarSetVoley(
  home: number,
  away: number,
  setIndex0: number,
  formatoSets: FormatoSets
): boolean {
  const objetivo = puntajeObjetivoSet(setIndex0, formatoSets);
  return (home >= objetivo || away >= objetivo) && Math.abs(home - away) >= 2;
}

export function esCambioDeLadoTieBreak(
  home: number,
  away: number,
  setIndex0: number,
  formatoSets: FormatoSets
): boolean {
  if (!esSetDecisivo(setIndex0, formatoSets)) return false;
  return (home === 8 && away < 8) || (away === 8 && home < 8);
}

export function setsGanadosPorLado(sets: SetVoley[]): { home: number; away: number } {
  let home = 0;
  let away = 0;
  for (const s of sets) {
    if (!s.finalizado) continue;
    if (s.home > s.away) home++;
    else if (s.away > s.home) away++;
  }
  return { home, away };
}

export function partidoTieneGanador(sets: SetVoley[], formatoSets: FormatoSets): LadoEquipo | null {
  const objetivo = setsParaGanar(formatoSets);
  const { home, away } = setsGanadosPorLado(sets);
  if (home >= objetivo) return "home";
  if (away >= objetivo) return "away";
  return null;
}

/**
 * Calcula duración en minutos entre dos timestamps ISO.
 * Devuelve mínimo 1 minuto cuando el intervalo es válido (>= 0 ms) y null si faltan datos o es inválido.
 */
export function calcularDuracionMinutos(
  iniciadoAt: string | null | undefined,
  finalizadoAt: string | null | undefined
): number | null {
  if (!iniciadoAt || !finalizadoAt) return null;
  const inicioMs = Date.parse(iniciadoAt);
  const finMs = Date.parse(finalizadoAt);
  if (!Number.isFinite(inicioMs) || !Number.isFinite(finMs) || finMs < inicioMs) {
    return null;
  }
  return Math.max(1, Math.round((finMs - inicioMs) / 60000));
}

export interface EvaluacionCierreSetVoley {
  setListoParaCerrar: boolean;
  ganadorSet: GanadorVoley | null;
  cierraPartido: boolean;
  ganadorPartido: GanadorVoley | null;
  setsLocalProyectado: number;
  setsVisitanteProyectado: number;
  etiquetaBotonCierre: string;
  puntajeObjetivo: number;
  esTieBreak: boolean;
}

/**
 * Evalúa el estado de cierre del set actual y determina si al confirmarlo
 * se define el partido (ej. 2-0 o 2-1 en Bo3; 3-0, 3-1 o 3-2 en Bo5).
 */
export function evaluarCierreSetVoley(params: {
  setsGanadosLocalPrevios: number;
  setsGanadosVisitantePrevios: number;
  bestOfSets: FormatoSets;
  setNumeroActual: number;
  puntosLocalActual: number;
  puntosVisitanteActual: number;
}): EvaluacionCierreSetVoley {
  const {
    setsGanadosLocalPrevios,
    setsGanadosVisitantePrevios,
    bestOfSets,
    setNumeroActual,
    puntosLocalActual,
    puntosVisitanteActual,
  } = params;

  const setNumSeguro = Math.max(1, Math.min(bestOfSets, Math.trunc(setNumeroActual)));
  const setIndex0 = setNumSeguro - 1;
  const puntajeObjetivo = puntajeObjetivoSet(setIndex0, bestOfSets);
  const esTieBreak = esSetDecisivo(setIndex0, bestOfSets);
  const setListoParaCerrar = puedeCerrarSetVoley(
    puntosLocalActual,
    puntosVisitanteActual,
    setIndex0,
    bestOfSets
  );

  const ganadorSet: GanadorVoley | null = !setListoParaCerrar
    ? null
    : puntosLocalActual > puntosVisitanteActual
      ? "local"
      : "visitante";

  const setsLocalProyectado = setsGanadosLocalPrevios + (ganadorSet === "local" ? 1 : 0);
  const setsVisitanteProyectado = setsGanadosVisitantePrevios + (ganadorSet === "visitante" ? 1 : 0);

  const objetivoSets = setsParaGanar(bestOfSets);
  let ganadorPartido: GanadorVoley | null = null;
  if (setsLocalProyectado >= objetivoSets) {
    ganadorPartido = "local";
  } else if (setsVisitanteProyectado >= objetivoSets) {
    ganadorPartido = "visitante";
  }

  const cierraPartido =
    setListoParaCerrar && (ganadorPartido !== null || setNumSeguro >= bestOfSets);

  const etiquetaBotonCierre = cierraPartido
    ? `CERRAR SET ${setNumSeguro} Y PLANILLA`
    : `CERRAR SET ${setNumSeguro}`;

  return {
    setListoParaCerrar,
    ganadorSet,
    cierraPartido,
    ganadorPartido,
    setsLocalProyectado,
    setsVisitanteProyectado,
    etiquetaBotonCierre,
    puntajeObjetivo,
    esTieBreak,
  };
}

export interface EstadoConvocatoriasVoley {
  localConfirmada: boolean;
  visitanteConfirmada: boolean;
  ambasConfirmadas: boolean;
  resueltoOperativamente: boolean;
  faltantes: LadoEquipo[];
  detalle: string;
}

/**
 * Evalúa si las convocatorias están verificadas sin quedar trabadas en "pendiente"
 * cuando el partido ya arrancó, finalizó o ambos equipos ya cargaron sus 6 titulares R5.
 */
export function evaluarEstadoConvocatoriasVoley(params: {
  confirmadaLocal: string | boolean | null | undefined;
  confirmadaVisitante: string | boolean | null | undefined;
  titularesLocalCount: number;
  titularesVisitanteCount: number;
  partidoEnVivo: boolean;
  partidoFinalizado: boolean;
  nombreLocal?: string;
  nombreVisitante?: string;
}): EstadoConvocatoriasVoley {
  const clubLocalOk = Boolean(params.confirmadaLocal);
  const clubVisitanteOk = Boolean(params.confirmadaVisitante);
  const r5LocalOk = params.titularesLocalCount >= TITULARES_VOLEY;
  const r5VisitanteOk = params.titularesVisitanteCount >= TITULARES_VOLEY;
  const enJuegoOFinalizado = params.partidoEnVivo || params.partidoFinalizado;

  const localConfirmada = clubLocalOk || enJuegoOFinalizado || r5LocalOk;
  const visitanteConfirmada = clubVisitanteOk || enJuegoOFinalizado || r5VisitanteOk;
  const ambasConfirmadas = localConfirmada && visitanteConfirmada;
  const resueltoOperativamente = ambasConfirmadas && (!clubLocalOk || !clubVisitanteOk);

  const faltantes: LadoEquipo[] = [];
  if (!localConfirmada) faltantes.push("home");
  if (!visitanteConfirmada) faltantes.push("away");

  let detalle: string;
  if (clubLocalOk && clubVisitanteOk) {
    detalle = "Ambos clubes confirmaron su lista oficial";
  } else if (ambasConfirmadas) {
    if (params.partidoFinalizado) {
      detalle = "Convocatorias validadas (partido finalizado)";
    } else if (params.partidoEnVivo) {
      detalle = "Convocatorias validadas en mesa (partido en vivo)";
    } else {
      detalle = "6 titulares cargados en ambos equipos (validado en mesa)";
    }
  } else {
    const nombresFaltantes: string[] = [];
    if (!localConfirmada) nombresFaltantes.push(params.nombreLocal || "Local");
    if (!visitanteConfirmada) nombresFaltantes.push(params.nombreVisitante || "Visitante");
    detalle = `Pendiente: ${nombresFaltantes.join(" y ")}`;
  }

  return {
    localConfirmada,
    visitanteConfirmada,
    ambasConfirmadas,
    resueltoOperativamente,
    faltantes,
    detalle,
  };
}

// ---------------------------------------------------------------------------
// 2. ROTACIÓN OFICIAL FIVB (Z1..Z6) Y REGLA OBLIGATORIA DEL LÍBERO EN Z4
// ---------------------------------------------------------------------------

/** Giro horario FIVB al recuperar saque: Z1→Z6→Z5→Z4→Z3→Z2→Z1 */
export function rotarZonaHorario(zona: ZonaCancha): ZonaCancha {
  return (zona === 1 ? 6 : zona - 1) as ZonaCancha;
}

/** Giro inverso (al deshacer un punto que produjo rotación): Z1→Z2→Z3→Z4→Z5→Z6→Z1 */
export function desrotarZonaAntihorario(zona: ZonaCancha): ZonaCancha {
  return (zona === 6 ? 1 : zona + 1) as ZonaCancha;
}

export function esZonaDeRed(zona: ZonaCancha): boolean {
  return zona === 4 || zona === 3 || zona === 2;
}

/** El Líbero solo puede actuar en zona zaguera (Z1, Z6, Z5). Nunca en Z4, Z3 o Z2. */
export function validarPosicionLibero(esLibero: boolean | undefined, zona: ZonaCancha): {
  ok: boolean;
  motivo?: string;
} {
  if (esLibero && esZonaDeRed(zona)) {
    return {
      ok: false,
      motivo: `El Líbero no puede posicionarse en Z${zona} (zona de red). Solo puede jugar en zonas zagueras (Z1, Z5 o Z6).`,
    };
  }
  return { ok: true };
}

/** Obtiene al jugador ubicado en Z1 (quien ejecuta el saque). */
export function obtenerSacadorEnCancha(
  enCancha: (JugadorCanchaVoley | null)[]
): JugadorCanchaVoley | null {
  return enCancha.find((p) => p !== null && p.zona === 1) ?? null;
}

export interface ResultadoRotacionConLibero {
  enCancha: (JugadorCanchaVoley | null)[];
  banco: JugadorCanchaVoley[];
  reemplazosLibero: Record<string, string>;
  /** Evento automático cuando el Líbero llegó a Z4 y volvió el jugador reemplazado */
  salidaAutomaticaLibero: {
    libero: JugadorCanchaVoley;
    jugadorReingresa: JugadorCanchaVoley | null;
    mensaje: string;
  } | null;
}

/**
 * Rota a los 6 jugadores en sentido horario y aplica la regla FIVB del Líbero en Z4:
 * Si un Líbero entra en Z4 (venía de Z5 hacia la red), sale automáticamente y reingresa
 * el jugador al que había reemplazado (registrado en `reemplazosLibero[liberoId]`).
 */
export function rotarFormacionConReglaLibero(
  enCancha: (JugadorCanchaVoley | null)[],
  banco: JugadorCanchaVoley[],
  reemplazosLibero: Record<string, string>
): ResultadoRotacionConLibero {
  const rotados = enCancha.map((p) => {
    if (!p || !p.zona) return p;
    return { ...p, zona: rotarZonaHorario(p.zona) };
  });

  const idxLiberoEnZ4 = rotados.findIndex((p) => p !== null && p.esLibero && p.zona === 4);
  if (idxLiberoEnZ4 === -1) {
    return {
      enCancha: rotados,
      banco,
      reemplazosLibero,
      salidaAutomaticaLibero: null,
    };
  }

  const libero = rotados[idxLiberoEnZ4]!;
  const originalId = reemplazosLibero[libero.id];
  const jugadorOriginal = originalId
    ? banco.find((b) => b.id === originalId) ?? null
    : null;

  const nuevosReemplazos = { ...reemplazosLibero };
  delete nuevosReemplazos[libero.id];

  if (jugadorOriginal) {
    const nuevaCancha = [...rotados];
    nuevaCancha[idxLiberoEnZ4] = { ...jugadorOriginal, zona: 4 };

    const liberoAlBanco: JugadorCanchaVoley = { ...libero };
    delete liberoAlBanco.zona;

    const nuevoBanco = [
      ...banco.filter((b) => b.id !== jugadorOriginal.id && b.id !== libero.id),
      liberoAlBanco,
    ].sort((a, b) => a.numero - b.numero);

    return {
      enCancha: nuevaCancha,
      banco: nuevoBanco,
      reemplazosLibero: nuevosReemplazos,
      salidaAutomaticaLibero: {
        libero,
        jugadorReingresa: jugadorOriginal,
        mensaje: `Regla Líbero Z4: salió #${libero.numero} ${libero.nombre} y reingresó automáticamente #${jugadorOriginal.numero} ${jugadorOriginal.nombre} en red (Z4).`,
      },
    };
  }

  // Caso borde: el líbero estaba en cancha sin pareja mapeada -> lo baja al banco y alerta
  const nuevaCancha = [...rotados];
  nuevaCancha[idxLiberoEnZ4] = null;
  const liberoAlBanco: JugadorCanchaVoley = { ...libero };
  delete liberoAlBanco.zona;
  const nuevoBanco = [...banco.filter((b) => b.id !== libero.id), liberoAlBanco].sort(
    (a, b) => a.numero - b.numero
  );

  return {
    enCancha: nuevaCancha,
    banco: nuevoBanco,
    reemplazosLibero: nuevosReemplazos,
    salidaAutomaticaLibero: {
      libero,
      jugadorReingresa: null,
      mensaje: `Regla Líbero Z4: #${libero.numero} ${libero.nombre} llegó a la red (Z4) y fue retirado al banco. Elegí el jugador titular para ocupar Z4.`,
    },
  };
}

// ---------------------------------------------------------------------------
// 3. SUSTITUCIONES REGLAMENTARIAS (6 cambios/set + emparejamiento)
// ---------------------------------------------------------------------------

export interface HistorialCambioVoley {
  team: LadoEquipo;
  playerOutId: string;
  playerInId: string;
  esAccionLibero: boolean;
}

export function validarSustitucionVoley(params: {
  team: LadoEquipo;
  playerOut: JugadorCanchaVoley;
  playerIn: JugadorCanchaVoley;
  esAccionLibero: boolean;
  cambiosRealizadosEquipo: number;
  historialSet: HistorialCambioVoley[];
}): { permitido: boolean; motivo?: string } {
  const { team, playerOut, playerIn, esAccionLibero, cambiosRealizadosEquipo, historialSet } = params;

  // Regla Líbero: no puede entrar en zona de red (Z4, Z3, Z2)
  if (playerIn.esLibero && playerOut.zona && esZonaDeRed(playerOut.zona)) {
    return {
      permitido: false,
      motivo: `El Líbero no puede ingresar en Z${playerOut.zona} (zona delantera/red).`,
    };
  }

  // Reemplazo de líbero no consume cupo de 6 cambios ni restricción de emparejamiento
  if (esAccionLibero || playerIn.esLibero || playerOut.esLibero) {
    return { permitido: true };
  }

  if (cambiosRealizadosEquipo >= MAX_SUSTITUCIONES_POR_SET) {
    return { permitido: false, motivo: `Límite de ${MAX_SUSTITUCIONES_POR_SET} cambios por set alcanzado.` };
  }

  const regulares = historialSet.filter((h) => h.team === team && !h.esAccionLibero);

  const histIn = regulares.filter(
    (h) => h.playerInId === playerIn.id || h.playerOutId === playerIn.id
  );
  if (histIn.length > 0) {
    const emparejado = histIn.every(
      (h) =>
        (h.playerInId === playerIn.id && h.playerOutId === playerOut.id) ||
        (h.playerOutId === playerIn.id && h.playerInId === playerOut.id)
    );
    if (!emparejado) {
      return { permitido: false, motivo: "Bloqueado por emparejamiento de sustitución en este set." };
    }
  }

  const histOut = regulares.filter(
    (h) => h.playerInId === playerOut.id || h.playerOutId === playerOut.id
  );
  if (histOut.length > 0) {
    const emparejado = histOut.every(
      (h) =>
        (h.playerInId === playerIn.id && h.playerOutId === playerOut.id) ||
        (h.playerOutId === playerIn.id && h.playerInId === playerOut.id)
    );
    if (!emparejado) {
      return { permitido: false, motivo: "Bloqueado por emparejamiento de sustitución en este set." };
    }
  }

  return { permitido: true };
}

// ---------------------------------------------------------------------------
// 4. ESTADÍSTICAS INDIVIDUALES DEL PARTIDO + PRIVACIDAD ESTRICTA DE ERRORES
// ---------------------------------------------------------------------------

export interface PerfilJugadorEstadistica {
  playerId: string;
  nombre: string;
  numero: number | null;
  fotoUrl: string | null;
  teamId: string;
  clubId: string;
  equipoNombre: string;
  esLibero?: boolean;
}

export interface EstadisticaJugadorPartido extends PerfilJugadorEstadistica {
  puntosTotales: number;
  saquesAce: number;
  bloqueos: number;
  remates: number;
  puntosJuego: number;
  /**
   * Cantidad de errores cometidos por este jugador ("pelota afuera" / error no forzado).
   * IMPORTANTE: es `null` cuando se entrega a un club que NO es dueño del jugador o en vistas públicas.
   */
  erroresPropios: number | null;
}

export interface ResumenLideresPartido {
  maximoAnotador: EstadisticaJugadorPartido | null;
  mejorBloqueador: EstadisticaJugadorPartido | null;
  mejorSacador: EstadisticaJugadorPartido | null;
  mejorRematador: EstadisticaJugadorPartido | null;
  /** Solo poblado dentro de la pestaña "De mi equipo" para el propio club (o admin). */
  masErrores: EstadisticaJugadorPartido | null;
}

export interface EstadisticasPartidoCompletas {
  jugadores: EstadisticaJugadorPartido[];
  lideresPartido: ResumenLideresPartido;
  lideresLocal: ResumenLideresPartido;
  lideresVisitante: ResumenLideresPartido;
  totalesLocal: { puntos: number; saquesAce: number; bloqueos: number; remates: number; puntosJuego: number; erroresRivalAFavor: number };
  totalesVisitante: { puntos: number; saquesAce: number; bloqueos: number; remates: number; puntosJuego: number; erroresRivalAFavor: number };
}

function elegirLider(
  lista: EstadisticaJugadorPartido[],
  selector: (j: EstadisticaJugadorPartido) => number
): EstadisticaJugadorPartido | null {
  let mejor: EstadisticaJugadorPartido | null = null;
  let mejorValor = 0;
  for (const j of lista) {
    const val = selector(j);
    if (val > mejorValor || (val > 0 && mejor && val === mejorValor && j.puntosTotales > mejor.puntosTotales)) {
      mejor = j;
      mejorValor = val;
    }
  }
  return mejor;
}

function resumirLideres(lista: EstadisticaJugadorPartido[], incluirErrores: boolean): ResumenLideresPartido {
  return {
    maximoAnotador: elegirLider(lista, (j) => j.puntosTotales),
    mejorBloqueador: elegirLider(lista, (j) => j.bloqueos),
    mejorSacador: elegirLider(lista, (j) => j.saquesAce),
    mejorRematador: elegirLider(lista, (j) => j.remates),
    masErrores: incluirErrores ? elegirLider(lista, (j) => j.erroresPropios ?? 0) : null,
  };
}

export function calcularEstadisticasPartidoVoley(
  eventos: EventoPuntoVoley[],
  jugadoresBase: PerfilJugadorEstadistica[],
  homeTeamId: string,
  awayTeamId: string
): EstadisticasPartidoCompletas {
  const mapa = new Map<string, EstadisticaJugadorPartido>();
  for (const j of jugadoresBase) {
    mapa.set(j.playerId, {
      ...j,
      puntosTotales: 0,
      saquesAce: 0,
      bloqueos: 0,
      remates: 0,
      puntosJuego: 0,
      erroresPropios: 0,
    });
  }

  const totalesLocal = { puntos: 0, saquesAce: 0, bloqueos: 0, remates: 0, puntosJuego: 0, erroresRivalAFavor: 0 };
  const totalesVisitante = { puntos: 0, saquesAce: 0, bloqueos: 0, remates: 0, puntosJuego: 0, erroresRivalAFavor: 0 };

  for (const ev of eventos) {
    const bucket = ev.scoringTeamId === homeTeamId ? totalesLocal : ev.scoringTeamId === awayTeamId ? totalesVisitante : null;
    if (bucket) {
      bucket.puntos += 1;
      if (ev.origen === "saque_ace") bucket.saquesAce += 1;
      else if (ev.origen === "bloqueo") bucket.bloqueos += 1;
      else if (ev.origen === "remate") bucket.remates += 1;
      else if (ev.origen === "de_juego") bucket.puntosJuego += 1;
      else if (ev.origen === "error_rival") bucket.erroresRivalAFavor += 1;
    }

    if (ev.origen === "error_rival") {
      if (ev.errorPlayerId) {
        const infractor = mapa.get(ev.errorPlayerId);
        if (infractor) {
          infractor.erroresPropios = (infractor.erroresPropios ?? 0) + 1;
        }
      }
      continue;
    }

    if (ev.scorerPlayerId) {
      const anotador = mapa.get(ev.scorerPlayerId);
      if (anotador) {
        anotador.puntosTotales += 1;
        if (ev.origen === "saque_ace") anotador.saquesAce += 1;
        else if (ev.origen === "bloqueo") anotador.bloqueos += 1;
        else if (ev.origen === "remate") anotador.remates += 1;
        else if (ev.origen === "de_juego") anotador.puntosJuego += 1;
      }
    }
  }

  const todos = Array.from(mapa.values()).sort(
    (a, b) => b.puntosTotales - a.puntosTotales || (a.numero ?? 999) - (b.numero ?? 999)
  );
  const locales = todos.filter((j) => j.teamId === homeTeamId);
  const visitantes = todos.filter((j) => j.teamId === awayTeamId);

  return {
    jugadores: todos,
    lideresPartido: resumirLideres(todos, false), // En "Del partido" jamás se exponen errores individuales
    lideresLocal: resumirLideres(locales, true),
    lideresVisitante: resumirLideres(visitantes, true),
    totalesLocal,
    totalesVisitante,
  };
}

export interface ContextoPrivacidadEstadisticas {
  rol: "admin" | "club" | "arbitro" | "publico";
  clubIdUsuario?: string | null;
}

/**
 * FILTRO DE PRIVACIDAD EN SERVIDOR (Regla crítica FVF):
 * - Un club ÚNICAMENTE puede ver los errores individuales (`erroresPropios` / `masErrores`)
 *   de los jugadores de SU PROPIO CLUB (pestaña "De mi equipo").
 * - Nunca se envían por red los errores individuales del equipo contrario ni en "Del partido".
 * - El rol `admin` (Federación) puede auditar ambos equipos.
 */
export function filtrarEstadisticasPorPermiso(
  stats: EstadisticasPartidoCompletas,
  contexto: ContextoPrivacidadEstadisticas,
  homeClubId: string,
  awayClubId: string
): EstadisticasPartidoCompletas {
  const puedeVerErroresLocal =
    contexto.rol === "admin" ||
    (contexto.rol === "club" && !!contexto.clubIdUsuario && contexto.clubIdUsuario === homeClubId);

  const puedeVerErroresVisitante =
    contexto.rol === "admin" ||
    (contexto.rol === "club" && !!contexto.clubIdUsuario && contexto.clubIdUsuario === awayClubId);

  const jugadoresSanitizados = stats.jugadores.map((j) => {
    const permitido =
      contexto.rol === "admin" ||
      (contexto.rol === "club" && !!contexto.clubIdUsuario && j.clubId === contexto.clubIdUsuario);
    return {
      ...j,
      erroresPropios: permitido ? j.erroresPropios : null,
    };
  });

  const sanitizarLider = (l: EstadisticaJugadorPartido | null): EstadisticaJugadorPartido | null => {
    if (!l) return null;
    const permitido =
      contexto.rol === "admin" ||
      (contexto.rol === "club" && !!contexto.clubIdUsuario && l.clubId === contexto.clubIdUsuario);
    return { ...l, erroresPropios: permitido ? l.erroresPropios : null };
  };

  const sanitizarResumen = (r: ResumenLideresPartido, permitirErrores: boolean): ResumenLideresPartido => ({
    maximoAnotador: sanitizarLider(r.maximoAnotador),
    mejorBloqueador: sanitizarLider(r.mejorBloqueador),
    mejorSacador: sanitizarLider(r.mejorSacador),
    mejorRematador: sanitizarLider(r.mejorRematador),
    masErrores: permitirErrores ? sanitizarLider(r.masErrores) : null,
  });

  return {
    ...stats,
    jugadores: jugadoresSanitizados,
    lideresPartido: sanitizarResumen(stats.lideresPartido, false),
    lideresLocal: sanitizarResumen(stats.lideresLocal, puedeVerErroresLocal),
    lideresVisitante: sanitizarResumen(stats.lideresVisitante, puedeVerErroresVisitante),
  };
}

export const METADATA_ORIGEN_PUNTO: Record<
  OrigenPuntoVoley,
  {
    etiqueta: string;
    corto: string;
    descripcion: string;
    requiereModalEquipo: "ninguno_saque_z1" | "anotador" | "contrario";
    colorBoton: string;
  }
> = {
  saque_ace: {
    etiqueta: "Saque / Ace",
    corto: "Ace",
    descripcion: "Asigna el punto automáticamente a quien está al saque (Z1) de este equipo.",
    requiereModalEquipo: "ninguno_saque_z1",
    colorBoton: "from-amber-500 to-orange-600 text-white",
  },
  bloqueo: {
    etiqueta: "Bloqueo",
    corto: "Bloqueo",
    descripcion: "Elegí cuál de las 6 camisetas en cancha realizó el bloqueo ganador.",
    requiereModalEquipo: "anotador",
    colorBoton: "from-indigo-600 to-blue-700 text-white",
  },
  remate: {
    etiqueta: "Remate",
    corto: "Remate",
    descripcion: "Elegí cuál de las 6 camisetas en cancha convirtió el remate.",
    requiereModalEquipo: "anotador",
    colorBoton: "from-emerald-600 to-teal-700 text-white",
  },
  de_juego: {
    etiqueta: "De juego",
    corto: "De juego",
    descripcion: "Elegí cuál de las 6 camisetas en cancha anotó por jugada/toque/colocada.",
    requiereModalEquipo: "anotador",
    colorBoton: "from-sky-600 to-cyan-700 text-white",
  },
  error_rival: {
    etiqueta: "Error rival",
    corto: "Error rival",
    descripcion: "Elegí qué jugador/a del equipo contrario sacó la pelota afuera o cometió el error.",
    requiereModalEquipo: "contrario",
    colorBoton: "from-rose-600 to-red-700 text-white",
  },
};
