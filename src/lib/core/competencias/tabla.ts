/**
 * TABLA DE POSICIONES — Cálculo automático
 * Se alimenta solo de partidos con resultado CONFIRMADO por la federación.
 * Puntos configurables por torneo y dos criterios de desempate:
 *  - diferencia_gol: DIF descendente, luego goles a favor
 *  - enfrentamiento_directo: mini-tabla entre los empatados, luego DIF general
 */

export interface PartidoParaTabla {
  homeTeamId: string;
  awayTeamId: string;
  homeScore: number;
  awayScore: number;
}

export interface ConfigTabla {
  pointsWin: number;
  pointsDraw: number;
  pointsLoss: number;
  tiebreaker: "diferencia_gol" | "enfrentamiento_directo";
}

export interface FilaTabla {
  teamId: string;
  puntos: number;
  pj: number; // partidos jugados
  pg: number; // ganados
  pe: number; // empatados
  pp: number; // perdidos
  gf: number; // goles a favor
  gc: number; // goles en contra
  dif: number; // diferencia de gol
}

export function calcularTabla(
  teamIds: string[],
  partidos: PartidoParaTabla[],
  config: ConfigTabla
): FilaTabla[] {
  const filas = new Map<string, FilaTabla>();
  for (const id of teamIds) {
    filas.set(id, { teamId: id, puntos: 0, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dif: 0 });
  }

  for (const p of partidos) {
    const local = filas.get(p.homeTeamId);
    const visitante = filas.get(p.awayTeamId);
    if (!local || !visitante) continue;

    local.pj++;
    visitante.pj++;
    local.gf += p.homeScore;
    local.gc += p.awayScore;
    visitante.gf += p.awayScore;
    visitante.gc += p.homeScore;

    if (p.homeScore > p.awayScore) {
      local.pg++;
      local.puntos += config.pointsWin;
      visitante.pp++;
      visitante.puntos += config.pointsLoss;
    } else if (p.homeScore < p.awayScore) {
      visitante.pg++;
      visitante.puntos += config.pointsWin;
      local.pp++;
      local.puntos += config.pointsLoss;
    } else {
      local.pe++;
      visitante.pe++;
      local.puntos += config.pointsDraw;
      visitante.puntos += config.pointsDraw;
    }
  }

  for (const fila of filas.values()) {
    fila.dif = fila.gf - fila.gc;
  }

  const resultado = Array.from(filas.values());

  resultado.sort((a, b) => {
    if (b.puntos !== a.puntos) return b.puntos - a.puntos;
    if (config.tiebreaker === "enfrentamiento_directo") {
      return desempateDirecto(a, b, partidos, config);
    }
    // diferencia_gol
    if (b.dif !== a.dif) return b.dif - a.dif;
    if (b.gf !== a.gf) return b.gf - a.gf;
    return 0;
  });

  return resultado;
}

/**
 * Desempate por enfrentamiento directo: mini-tabla con los partidos
 * entre los dos equipos empatados. Si persisten, DIF general y GF general.
 */
function desempateDirecto(
  a: FilaTabla,
  b: FilaTabla,
  partidos: PartidoParaTabla[],
  config: ConfigTabla
): number {
  const entreEllos = partidos.filter(
    (p) =>
      (p.homeTeamId === a.teamId && p.awayTeamId === b.teamId) ||
      (p.homeTeamId === b.teamId && p.awayTeamId === a.teamId)
  );

  const mini = calcularTabla([a.teamId, b.teamId], entreEllos, {
    ...config,
    tiebreaker: "diferencia_gol", // dentro del mini-cruce manda la diferencia de gol
  });

  const posA = mini.findIndex((f) => f.teamId === a.teamId);
  const posB = mini.findIndex((f) => f.teamId === b.teamId);
  if (posA !== posB && mini[posA].puntos !== mini[posB].puntos) return posA - posB;
  if (mini[posA].dif !== mini[posB].dif) return mini[posB].dif - mini[posA].dif;

  // Si ni el cruce directo los separa, vale la diferencia de gol general
  if (b.dif !== a.dif) return b.dif - a.dif;
  if (b.gf !== a.gf) return b.gf - a.gf;
  return 0;
}

/** Valla menos vencida: el equipo con menos goles en contra (null si no hay datos). */
export function vallaMenosVencida(tabla: FilaTabla[]): FilaTabla | null {
  const conPartidos = tabla.filter((f) => f.pj > 0);
  if (conPartidos.length === 0) return null;
  return conPartidos.reduce((min, f) => (f.gc < min.gc ? f : min), conPartidos[0]);
}

// =============================================================================
// FEDERACIÓN DE VOLEIBOL FUEGUINA (FVF) — TABLA OFICIAL Y DESEMPATE FEDERATIVO
// =============================================================================
// Jerarquía estricta (compareFederativeStandings):
//   1. Puntos Acumulados (PTS) — Sistema 3-2-1-0
//   2. Partidos Ganados (PG)
//   3. Cociente de Sets General (SF / SC; si SC=0 y SF>0 => 999999 + SF; tol 0.0001)
//   4. Cociente de Tantos General (PF / PC; misma regla de denominador 0; tol 0.0001)
//   5. Duelo Directo Agregado de Fase Regular (Head-to-Head ida y vuelta):
//        a) Partidos ganados directos
//        b) Puntos federativos directos (3-2-1-0)
//        c) Cociente de sets directo
//        d) Cociente de tantos directo
//   6. Diferencia Aritmética de Puntos General (PF - PC)
//   7. Empate absoluto:
//        - Tabla visual: orden determinista alfabético (localeCompare)
//        - Play-Offs (calculateStandings con paraPlayoffs: true): lanza AbsoluteTieException
// =============================================================================

const TOLERANCIA_COCIENTE = 0.0001;

export interface EquipoBaseVoley {
  teamId: string;
  nombre: string;
}

export interface PartidoVoleyParaTabla {
  homeTeamId: string;
  awayTeamId: string;
  homeSets: number;
  awaySets: number;
  homePoints: number;
  awayPoints: number;
  formatoSets?: 3 | 5;
}

export interface FilaTablaVoley {
  teamId: string;
  nombre: string;
  puntos: number;
  pj: number;
  pg: number;
  pp: number;
  setsFavor: number;
  setsContra: number;
  cocienteSets: number;
  puntosFavor: number;
  puntosContra: number;
  cocienteTantos: number;
  diferenciaPuntos: number;
}

export class AbsoluteTieException extends Error {
  public readonly tiedTeams: FilaTablaVoley[];

  constructor(tiedTeams: FilaTablaVoley[]) {
    const nombres = tiedTeams.map((t) => t.nombre).join(", ");
    super(
      `Empate absoluto detectado entre: ${nombres}. Administración debe definir el orden manualmente antes de generar los Play-Offs.`
    );
    this.name = "AbsoluteTieException";
    this.tiedTeams = tiedTeams;
  }
}

/**
 * Cociente federativo continuo:
 * Si denominador === 0 y numerador > 0, usa `999999 + numerador` para preservar orden continuo.
 */
export function calcularCocienteFederativo(favor: number, contra: number): number {
  if (contra === 0) {
    return favor > 0 ? 999999 + favor : 0;
  }
  return favor / contra;
}

/**
 * Puntos federativos de voleibol (sistema 3-2-1-0):
 * - Bo5: 3-0 o 3-1 => ganador 3 pts / perdedor 0 pts; 3-2 => ganador 2 pts / perdedor 1 pt.
 * - Bo3: 2-0 => ganador 3 pts / perdedor 0 pts; 2-1 => ganador 2 pts / perdedor 1 pt.
 */
export function puntosFederativosPartido(
  setsFavor: number,
  setsContra: number,
  formatoSets?: 3 | 5
): { puntosFavor: number; puntosContra: number } {
  if (setsFavor === setsContra) return { puntosFavor: 0, puntosContra: 0 };

  const esBo3 = formatoSets === 3 || (!formatoSets && Math.max(setsFavor, setsContra) === 2);
  const ganadorGanaPorTieBreak = esBo3
    ? Math.min(setsFavor, setsContra) === 1
    : Math.min(setsFavor, setsContra) === 2;

  const ptsGanador = ganadorGanaPorTieBreak ? 2 : 3;
  const ptsPerdedor = ganadorGanaPorTieBreak ? 1 : 0;

  return setsFavor > setsContra
    ? { puntosFavor: ptsGanador, puntosContra: ptsPerdedor }
    : { puntosFavor: ptsPerdedor, puntosContra: ptsGanador };
}

function compararConTolerancia(valA: number, valB: number, tol = TOLERANCIA_COCIENTE): number {
  if (Math.abs(valB - valA) <= tol) return 0;
  return valB > valA ? 1 : -1;
}

function acumularFilasVoley(
  equipos: EquipoBaseVoley[],
  partidos: PartidoVoleyParaTabla[]
): Map<string, FilaTablaVoley> {
  const filas = new Map<string, FilaTablaVoley>();
  for (const eq of equipos) {
    filas.set(eq.teamId, {
      teamId: eq.teamId,
      nombre: eq.nombre,
      puntos: 0,
      pj: 0,
      pg: 0,
      pp: 0,
      setsFavor: 0,
      setsContra: 0,
      cocienteSets: 0,
      puntosFavor: 0,
      puntosContra: 0,
      cocienteTantos: 0,
      diferenciaPuntos: 0,
    });
  }

  for (const p of partidos) {
    const local = filas.get(p.homeTeamId);
    const visitante = filas.get(p.awayTeamId);
    if (!local || !visitante) continue;

    local.pj += 1;
    visitante.pj += 1;

    local.setsFavor += p.homeSets;
    local.setsContra += p.awaySets;
    visitante.setsFavor += p.awaySets;
    visitante.setsContra += p.homeSets;

    local.puntosFavor += p.homePoints;
    local.puntosContra += p.awayPoints;
    visitante.puntosFavor += p.awayPoints;
    visitante.puntosContra += p.homePoints;

    const { puntosFavor: ptsL, puntosContra: ptsV } = puntosFederativosPartido(
      p.homeSets,
      p.awaySets,
      p.formatoSets
    );
    local.puntos += ptsL;
    visitante.puntos += ptsV;

    if (p.homeSets > p.awaySets) {
      local.pg += 1;
      visitante.pp += 1;
    } else if (p.awaySets > p.homeSets) {
      visitante.pg += 1;
      local.pp += 1;
    }
  }

  for (const f of filas.values()) {
    f.cocienteSets = calcularCocienteFederativo(f.setsFavor, f.setsContra);
    f.cocienteTantos = calcularCocienteFederativo(f.puntosFavor, f.puntosContra);
    f.diferenciaPuntos = f.puntosFavor - f.puntosContra;
  }

  return filas;
}

/**
 * Comparador federativo oficial FVF (pasos 1 al 6).
 * Devuelve:
 *  - número negativo si `a` va arriba de `b`
 *  - número positivo si `b` va arriba de `a`
 *  - `0` si persiste empate absoluto tras los 6 criterios deportivos (sin alfabético).
 */
export function compareFederativeStandingsSinAlfabetico(
  a: FilaTablaVoley,
  b: FilaTablaVoley,
  partidosFaseRegular: PartidoVoleyParaTabla[]
): number {
  // 1. Puntos Acumulados (PTS)
  if (b.puntos !== a.puntos) return b.puntos - a.puntos;

  // 2. Partidos Ganados (PG)
  if (b.pg !== a.pg) return b.pg - a.pg;

  // 3. Cociente de Sets General (SF / SC)
  const cmpSets = compararConTolerancia(a.cocienteSets, b.cocienteSets);
  if (cmpSets !== 0) return cmpSets;

  // 4. Cociente de Tantos General (PF / PC)
  const cmpTantos = compararConTolerancia(a.cocienteTantos, b.cocienteTantos);
  if (cmpTantos !== 0) return cmpTantos;

  // 5. Duelo Directo Agregado de Fase Regular (Head-to-Head ida y vuelta)
  const directos = partidosFaseRegular.filter(
    (p) =>
      (p.homeTeamId === a.teamId && p.awayTeamId === b.teamId) ||
      (p.homeTeamId === b.teamId && p.awayTeamId === a.teamId)
  );
  if (directos.length > 0) {
    const mini = acumularFilasVoley(
      [
        { teamId: a.teamId, nombre: a.nombre },
        { teamId: b.teamId, nombre: b.nombre },
      ],
      directos
    );
    const ma = mini.get(a.teamId)!;
    const mb = mini.get(b.teamId)!;

    // 5a. Partidos ganados directos
    if (mb.pg !== ma.pg) return mb.pg - ma.pg;
    // 5b. Puntos federativos directos (3-2-1-0)
    if (mb.puntos !== ma.puntos) return mb.puntos - ma.puntos;
    // 5c. Cociente de sets directo
    const cmpSetsDir = compararConTolerancia(ma.cocienteSets, mb.cocienteSets);
    if (cmpSetsDir !== 0) return cmpSetsDir;
    // 5d. Cociente de tantos directo
    const cmpTantosDir = compararConTolerancia(ma.cocienteTantos, mb.cocienteTantos);
    if (cmpTantosDir !== 0) return cmpTantosDir;
  }

  // 6. Diferencia Aritmética de Puntos General (PF - PC)
  if (b.diferenciaPuntos !== a.diferenciaPuntos) {
    return b.diferenciaPuntos - a.diferenciaPuntos;
  }

  return 0;
}

/**
 * Comparador completo para ordenamiento visual de tabla federativa FVF:
 * Aplica pasos 1..6 y, ante empate absoluto, desempata determinísticamente por nombre alfabético.
 */
export function compareFederativeStandings(
  a: FilaTablaVoley,
  b: FilaTablaVoley,
  partidosFaseRegular: PartidoVoleyParaTabla[]
): number {
  const cmp = compareFederativeStandingsSinAlfabetico(a, b, partidosFaseRegular);
  if (cmp !== 0) return cmp;
  return a.nombre.localeCompare(b.nombre, "es");
}

/**
 * Calcula la tabla federativa FVF.
 * Cuando `paraPlayoffs: true`, si dos o más equipos persisten en empate absoluto tras el paso 6,
 * detiene el proceso lanzando `AbsoluteTieException` para resolución manual de Administración.
 */
export function calculateStandings(
  equipos: EquipoBaseVoley[],
  partidosFaseRegular: PartidoVoleyParaTabla[],
  opciones: { paraPlayoffs?: boolean } = {}
): FilaTablaVoley[] {
  const filas = Array.from(acumularFilasVoley(equipos, partidosFaseRegular).values());

  filas.sort((a, b) => compareFederativeStandings(a, b, partidosFaseRegular));

  if (opciones.paraPlayoffs && filas.length > 1) {
    for (let i = 0; i < filas.length - 1; i++) {
      if (compareFederativeStandingsSinAlfabetico(filas[i], filas[i + 1], partidosFaseRegular) === 0) {
        // Recolectar todos los equipos del grupo empatado absolutamente
        const empatados: FilaTablaVoley[] = [filas[i]];
        let j = i + 1;
        while (
          j < filas.length &&
          compareFederativeStandingsSinAlfabetico(filas[i], filas[j], partidosFaseRegular) === 0
        ) {
          empatados.push(filas[j]);
          j++;
        }
        throw new AbsoluteTieException(empatados);
      }
    }
  }

  return filas;
}
