import type { RolFirma } from "@/lib/core/rules/firmasRules";

export type TipoSancionActa =
  | "amarilla"
  | "roja"
  | "expulsion_set"
  | "descalificacion"
  | "otra";

export interface SetActaA4 {
  numero: number;
  puntosLocal: number;
  puntosVisitante: number;
  duracionMin: number | null;
  ganadorLado: "local" | "visitante" | null;
  ganadorNombre: string | null;
  finalizado: boolean;
  iniciadoAt?: string | null;
  finalizadoAt?: string | null;
}

export interface JugadorActaA4 {
  id: string;
  dorsal: number | null;
  nombreCompleto: string;
  esCapitan: boolean;
  esLibero: boolean;
  dni: string | null;
}

export interface EquipoActaA4 {
  id: string;
  nombre: string;
  setsGanados: number;
  puntosTotales: number;
  colorPrimario: string | null;
  directorTecnico: string;
  ayudanteTecnico: string;
  jugadores: JugadorActaA4[];
}

export interface SancionActaA4 {
  id: string;
  jugadorNombre: string;
  jugadorNumero?: number | null;
  equipoNombre: string;
  equipoLado: "local" | "visitante";
  tipo: TipoSancionActa;
  etiqueta: string;
  setNumero: number;
  marcador: string;
  createdAt?: string | null;
}

export interface FirmaActaA4 {
  rol: RolFirma;
  etiqueta: string;
  nombre: string;
  imagenSrc: string | null;
  firmo: boolean;
  firmadoAt: string | null;
}

export interface DatosActaOficialA4 {
  matchId: string;
  codigoActa: string;
  urlValidacion: string;
  urlVolver: string;
  torneo: string;
  temporada: string | null;
  categoria: string;
  rama: string | null;
  sede: string;
  sedeDireccion?: string | null;
  fechaIso: string | null;
  iniciadoAt: string | null;
  finalizadoAt: string | null;
  duracionTotalMin: number | null;
  statusPartido: string;
  motivoEstado: string | null;
  ausenteNombre: string | null;
  formatoSets: 3 | 5;
  equipoLocal: EquipoActaA4;
  equipoVisitante: EquipoActaA4;
  ganadorLado: "local" | "visitante" | null;
  ganadorNombre: string | null;
  sets: SetActaA4[];
  sanciones: SancionActaA4[];
  observaciones: string | null;
  oficiales: {
    primerArbitro: string;
    segundoArbitro: string | null;
    tieneSegundoArbitro: boolean;
    planillero: string;
  };
  firmas: FirmaActaA4[];
}

const TZ_ARGENTINA = "America/Argentina/Buenos_Aires";

const MESES_ES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

function parseIsoSeguro(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function obtenerPartesArgentina(date: Date): {
  year: string;
  month: number;
  day: string;
  hour: string;
  minute: string;
} {
  const fmt = new Intl.DateTimeFormat("es-AR", {
    timeZone: TZ_ARGENTINA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const map = new Map<string, string>();
  for (const p of parts) {
    map.set(p.type, p.value);
  }
  const rawHour = map.get("hour") ?? "00";
  const normalizedHour = rawHour === "24" ? "00" : rawHour.padStart(2, "0");
  return {
    year: map.get("year") ?? "2026",
    month: Math.max(1, Math.min(12, Number(map.get("month") ?? "1"))),
    day: (map.get("day") ?? "01").padStart(2, "0"),
    hour: normalizedHour,
    minute: (map.get("minute") ?? "00").padStart(2, "0"),
  };
}

/**
 * Formatea fecha en español argentino de forma 100% determinista
 * (idéntico en SSR Node y navegador, sin hydration mismatch).
 * Ej.: "15 de diciembre de 2026"
 */
export function formatearFechaLargaArg(iso: string | null | undefined): string {
  const d = parseIsoSeguro(iso);
  if (!d) return "Sin fecha registrada";
  const p = obtenerPartesArgentina(d);
  const diaNum = Number(p.day);
  const mesNombre = MESES_ES[p.month - 1] ?? "";
  return `${diaNum} de ${mesNombre} de ${p.year}`;
}

/** Formatea fecha corta determinista: "15/12/2026" */
export function formatearFechaCortaArg(iso: string | null | undefined): string {
  const d = parseIsoSeguro(iso);
  if (!d) return "—";
  const p = obtenerPartesArgentina(d);
  return `${p.day}/${p.month.toString().padStart(2, "0")}/${p.year}`;
}

/** Formatea hora exacta 24h determinista Argentina: "20:15 hs" */
export function formatearHoraArg(iso: string | null | undefined): string {
  const d = parseIsoSeguro(iso);
  if (!d) return "—";
  const p = obtenerPartesArgentina(d);
  return `${p.hour}:${p.minute} hs`;
}

/** Calcula duración en minutos entre dos timestamps ISO si ambos son válidos. */
export function calcularDuracionMinutos(
  inicioIso: string | null | undefined,
  finIso: string | null | undefined
): number | null {
  const d1 = parseIsoSeguro(inicioIso);
  const d2 = parseIsoSeguro(finIso);
  if (!d1 || !d2) return null;
  const diffMs = d2.getTime() - d1.getTime();
  if (diffMs < 0) return null;
  return Math.max(1, Math.round(diffMs / 60000));
}

export function formatearDuracionMin(min: number | null | undefined): string {
  if (min === null || min === undefined || !Number.isFinite(min) || min < 0) return "—";
  if (min < 60) return `${min} min`;
  const hs = Math.floor(min / 60);
  const resto = min % 60;
  return resto === 0 ? `${hs} h` : `${hs} h ${resto} min`;
}

/** Nombre limpio ASCII para descarga del archivo PDF y título de impresión. */
export function construirNombreArchivoActa(
  local: string,
  visitante: string,
  extension?: "pdf"
): string {
  const limpiar = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 28) || "Equipo";

  const base = `Acta-Oficial-FVF-${limpiar(local)}-vs-${limpiar(visitante)}`;
  return extension ? `${base}.${extension}` : base;
}

export function etiquetaSancionDisciplinaria(tipo: string): {
  tipoNormalizado: TipoSancionActa;
  etiqueta: string;
} {
  const t = tipo.toLowerCase();
  if (t === "amarilla" || t === "tarjeta_amarilla" || t === "advertencia") {
    return { tipoNormalizado: "amarilla", etiqueta: "Advertencia (Tarjeta Amarilla)" };
  }
  if (t === "roja" || t === "tarjeta_roja" || t === "castigo") {
    return { tipoNormalizado: "roja", etiqueta: "Castigo (Tarjeta Roja)" };
  }
  if (t === "expulsion_set" || t === "expulsion") {
    return { tipoNormalizado: "expulsion_set", etiqueta: "Expulsión del Set" };
  }
  if (t === "descalificacion" || t === "descalificacion_partido") {
    return { tipoNormalizado: "descalificacion", etiqueta: "Descalificación" };
  }
  return { tipoNormalizado: "otra", etiqueta: tipo || "Sanción disciplinaria" };
}
