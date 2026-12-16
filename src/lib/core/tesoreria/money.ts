/**
 * TESORERÍA FVF — Cálculos puros y moneda argentina (ARS)
 * Sin base de datos: funciones de dinero, parseo argentino, recargos y estado de cargos.
 *
 * Convención argentina estricta:
 *  · Punto (.) = separador de miles: $1.500.000, $150.000, $15.000, $1.500
 *  · Coma (,)  = separador decimal opcional: $1.500,50
 */

/** Redondeo a 2 decimales (evita errores de punto flotante). */
export function redondear(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Formatea un monto como moneda argentina:
 *  · Si es entero: $ 1.500.000 / $ 150.000 / $ 15.000 / $ 1.500 (sin ",00")
 *  · Si tiene centavos: $ 1.500,50 (con coma decimal argentina)
 */
export function formatoPesos(monto: number): string {
  const limpio = redondear(Number.isFinite(monto) ? monto : 0);
  const tieneCentavos = Math.abs(limpio - Math.trunc(limpio)) > 0.001;
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: tieneCentavos ? 2 : 0,
    maximumFractionDigits: tieneCentavos ? 2 : 0,
  }).format(limpio);
}

/**
 * Parsea un monto ingresado en formato argentino (o numérico estándar de DB):
 *  · "1.500.000"    -> 1500000
 *  · "$ 150.000"    -> 150000
 *  · "15.000"       -> 15000
 *  · "1.500"        -> 1500
 *  · "1.500,50"     -> 1500.5
 *  · "150000"       -> 150000
 *  · "1500.5"       -> 1500.5 (1 o 2 dígitos tras único punto -> decimal técnico)
 *  · "" / inválido  -> 0
 */
export function parsearPesosAr(valor: string | number | null | undefined): number {
  if (typeof valor === "number") {
    return Number.isFinite(valor) ? redondear(valor) : 0;
  }
  if (!valor) return 0;

  let s = String(valor).trim();
  if (!s) return 0;

  // Quitar símbolo $, espacios y caracteres no numéricos salvo . , y -
  s = s.replace(/\$/g, "").replace(/\s+/g, "").replace(/[^0-9.,-]/g, "");
  if (!s || s === "-" || s === "." || s === ",") return 0;

  const negativo = s.startsWith("-");
  s = s.replace(/-/g, "");

  // Caso 1: contiene coma -> formato argentino claro (puntos son miles, última coma es decimal)
  if (s.includes(",")) {
    const partes = s.split(",");
    const dec = partes.pop() ?? "";
    const ent = partes.join("").replace(/\./g, "");
    const n = Number(`${ent || "0"}.${dec.slice(0, 2)}`);
    return Number.isFinite(n) ? redondear(negativo ? -n : n) : 0;
  }

  // Caso 2: contiene puntos
  if (s.includes(".")) {
    const segmentos = s.split(".");
    // Más de un punto (ej: 1.500.000) -> todos son miles
    if (segmentos.length > 2) {
      const n = Number(segmentos.join(""));
      return Number.isFinite(n) ? redondear(negativo ? -n : n) : 0;
    }
    // Un solo punto: si la parte derecha tiene EXACTAMENTE 3 dígitos (ej: 1.500, 15.000, 150.000)
    // en Argentina SIEMPRE representa miles, nunca milésimas.
    const [izq, der] = segmentos;
    if (der.length === 3) {
      const n = Number(`${izq}${der}`);
      return Number.isFinite(n) ? redondear(negativo ? -n : n) : 0;
    }
    // 1 o 2 dígitos tras el punto (ej: "1500.50" desde DB/hidden input) -> decimal estándar
    const n = Number(`${izq || "0"}.${der.slice(0, 2)}`);
    return Number.isFinite(n) ? redondear(negativo ? -n : n) : 0;
  }

  // Caso 3: solo dígitos enteros
  const n = Number(s);
  return Number.isFinite(n) ? redondear(negativo ? -n : n) : 0;
}

/**
 * Formatea en vivo lo que tipea el usuario dentro de un InputPesosAr:
 *  · "150000"    -> { display: "150.000", numero: 150000 }
 *  · "1500000"   -> { display: "1.500.000", numero: 1500000 }
 *  · "1500,5"    -> { display: "1.500,5", numero: 1500.5 }
 *  · "1.500,50"  -> { display: "1.500,50", numero: 1500.5 }
 */
export function formatearInputPesosAr(crudo: string): { display: string; numero: number } {
  const soloValidos = crudo.replace(/[^0-9,]/g, "");
  if (!soloValidos) return { display: "", numero: 0 };

  const tieneComa = soloValidos.includes(",");
  const [parteEnteraRaw, ...restoComa] = soloValidos.split(",");
  const parteEnteraSinCeros = parteEnteraRaw.replace(/^0+(?=\d)/, "");
  const parteDecimal = restoComa.join("").slice(0, 2);

  const enteroFormateado = parteEnteraSinCeros
    ? parteEnteraSinCeros.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
    : tieneComa
      ? "0"
      : "";

  const display = tieneComa ? `${enteroFormateado},${parteDecimal}` : enteroFormateado;
  const numero = parsearPesosAr(display);

  return { display, numero };
}

/**
 * Lectura humana corta debajo del input para evitar errores de un cero de más o de menos:
 *  · 1500000 -> "1 millón 500 mil pesos"
 *  · 150000  -> "150 mil pesos"
 *  · 15000   -> "15 mil pesos"
 *  · 1500    -> "1 mil 500 pesos"
 */
export function montoEnLecturaRapida(monto: number): string {
  const limpio = redondear(monto);
  if (!Number.isFinite(limpio) || limpio <= 0) return "";

  const entero = Math.trunc(limpio);
  const centavos = Math.round((limpio - entero) * 100);

  const millones = Math.floor(entero / 1_000_000);
  const miles = Math.floor((entero % 1_000_000) / 1_000);
  const resto = entero % 1_000;

  const partes: string[] = [];
  if (millones > 0) partes.push(millones === 1 ? "1 millón" : `${millones} millones`);
  if (miles > 0) partes.push(`${miles} mil`);
  if (resto > 0 || partes.length === 0) partes.push(String(resto));

  const textoEntero = `${partes.join(" ")} ${entero === 1 ? "peso" : "pesos"}`;
  return centavos > 0
    ? `${textoEntero} con ${String(centavos).padStart(2, "0")} ctvs.`
    : textoEntero;
}

/**
 * Recargo por mora: si el cargo está vencido (hoy > fecha_vencimiento),
 * se aplica el porcentaje configurado sobre el monto original.
 */
export function totalConRecargo(
  monto: number,
  fechaVencimiento: string | null,
  lateFeePercent: number,
  hoy: Date = new Date()
): number {
  if (!fechaVencimiento || lateFeePercent <= 0) return redondear(monto);
  const venc = new Date(fechaVencimiento + "T23:59:59");
  if (hoy <= venc) return redondear(monto);
  return redondear(monto * (1 + lateFeePercent / 100));
}

/** ¿El cargo está vencido? (fecha de vencimiento pasada) */
export function estaVencido(fechaVencimiento: string | null, hoy: Date = new Date()): boolean {
  if (!fechaVencimiento) return false;
  return hoy > new Date(fechaVencimiento + "T23:59:59");
}

export type EstadoCargo = "pendiente" | "parcial" | "pagado" | "anulado" | "vencido";

export interface EstadoCuentaCargo {
  estado: EstadoCargo;
  total: number; // monto + recargo si corresponde
  pagado: number; // suma de pagos aprobados
  saldo: number; // lo que falta pagar
  recargo: number; // cuánto recargo se aplicó
}

/**
 * Estado completo de un cargo, considerando pagos aprobados y mora.
 */
export function estadoCargo(
  monto: number,
  fechaVencimiento: string | null,
  lateFeePercent: number,
  pagosAprobados: number,
  anulado: boolean,
  hoy: Date = new Date()
): EstadoCuentaCargo {
  if (anulado) {
    return {
      estado: "anulado",
      total: redondear(monto),
      pagado: redondear(pagosAprobados),
      saldo: 0,
      recargo: 0,
    };
  }
  const total = totalConRecargo(monto, fechaVencimiento, lateFeePercent, hoy);
  const recargo = redondear(total - monto);
  const pagado = redondear(pagosAprobados);
  const saldo = redondear(Math.max(0, total - pagado));

  let estado: EstadoCargo;
  if (saldo <= 0) estado = "pagado";
  else if (estaVencido(fechaVencimiento, hoy)) estado = "vencido";
  else if (pagado > 0) estado = "parcial";
  else estado = "pendiente";

  return { estado, total, pagado, saldo, recargo };
}

/** Etiquetas legibles para los tipos de cargo (FVF Voleibol). */
export const TIPO_CARGO_UI: Record<string, string> = {
  inscripcion_torneo: "Inscripción a torneo",
  inscripcion_jugador: "Inscripción de jugador/a",
  cuota_mensual: "Cuota mensual",
  cuota_anual: "Cuota anual / afiliación",
  multa_roja: "Multa · descalificación / expulsión",
  multa_wo: "Multa · W.O. (no presentación)",
  multa_acumulacion_amarillas: "Multa · reiteración de sanciones",
  derecho_pase: "Derecho de pase",
  otro: "Otro cargo",
};

/** Tipos que la tesorería puede cargar a mano (las multas son automáticas). */
export const TIPOS_CARGO_MANUALES = [
  "inscripcion_torneo",
  "cuota_mensual",
  "cuota_anual",
  "otro",
] as const;

export const METODO_PAGO_UI: Record<string, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia bancaria",
  deposito: "Depósito bancario",
};

export type OrigenCobro = "club_comprobante" | "caja_presencial" | "conciliacion_bancaria";

export const ORIGEN_COBRO_UI: Record<OrigenCobro, string> = {
  club_comprobante: "Comprobante del club",
  caja_presencial: "Caja presencial FVF",
  conciliacion_bancaria: "Conciliación bancaria FVF",
};

/** Etiquetas legibles para las categorías de gasto de la FVF. */
export const CATEGORIA_GASTO_UI: Record<string, string> = {
  canchas: "Alquiler de canchas / gimnasios",
  arbitros: "Honorarios arbitrales",
  indumentaria: "Indumentaria y premiación",
  pelotas: "Pelotas, redes y material",
  administracion: "Administración y gastos fijos",
  devoluciones: "Devolución a un club",
  otros: "Otros gastos",
};

export const CATEGORIAS_GASTO = Object.keys(CATEGORIA_GASTO_UI);
