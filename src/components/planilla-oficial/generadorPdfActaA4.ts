import {
  construirNombreArchivoActa,
  formatearDuracionMin,
  formatearFechaLargaArg,
  formatearHoraArg,
  type DatosActaOficialA4,
  type FirmaActaA4,
  type JugadorActaA4,
  type TipoSancionActa,
} from "./types";

/**
 * GENERADOR PDF 1.4 PURO EN A4 VERTICAL (210mm × 297mm = 595.28 × 841.89 pt)
 * ---------------------------------------------------------------------------
 * Sin dependencias externas, 100% seguro en SSR y Turbopack.
 * - `construirPdfA4DesdeJpegs`: ensambla un archivo PDF 1.4 válido con tabla xref
 *   exacta a nivel de byte y soporte multipágina.
 * - `generarYDescargarPdfActaA4`: dibuja el Acta Oficial FVF en alta resolución
 *   (1240×1754 px, 150 DPI exactos A4) con logo institucional, tablas, nóminas,
 *   sanciones, QR y TODAS las firmas digitales reales, y descarga el `.pdf`.
 */

const A4_PT_WIDTH = 595.28;
const A4_PT_HEIGHT = 841.89;

// Resolución exacta A4 (210:297) a 150 DPI para nitidez de impresión
const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 64;
const MARGIN_TOP = 54;
const MARGIN_BOTTOM = 66;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

const COLOR_NAVY = "#1A2A44";
const COLOR_NAVY_SOFT = "#243758";
const COLOR_ORANGE = "#F97316";
const COLOR_SLATE_900 = "#0F172A";
const COLOR_SLATE_700 = "#334155";
const COLOR_SLATE_500 = "#64748B";
const COLOR_SLATE_400 = "#94A3B8";
const COLOR_BORDER = "#CBD5E1";
const COLOR_BORDER_LIGHT = "#E2E8F0";
const COLOR_BG_SUBTLE = "#F8FAFC";
const COLOR_BG_MUTED = "#F1F5F9";

export interface PaginaJpegPdf {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

function sanitizarTextoPdfAscii(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Construye un documento PDF 1.4 válido en A4 vertical (210mm x 297mm) a partir de
 * una o más páginas codificadas como JPEG (`/DCTDecode`).
 */
export function construirPdfA4DesdeJpegs(
  paginas: PaginaJpegPdf[],
  metadata?: { title?: string; author?: string }
): Uint8Array {
  if (paginas.length === 0) {
    throw new Error("Se requiere al menos una página para generar el PDF.");
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let cursor = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    cursor += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    cursor += b.length;
  };

  // Cabecera PDF 1.4 + marca binaria estándar
  pushStr("%PDF-1.4\n");
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // Objetos:
  // 1: Catalog
  // 2: Pages
  // 3: Info
  // Por cada página i (0..N-1):
  //   pageObj = 4 + i*3
  //   contentObj = 5 + i*3
  //   imgObj = 6 + i*3
  const totalObjetos = 3 + paginas.length * 3;
  const offsets: number[] = new Array(totalObjetos + 1).fill(0);

  const pageObjIds: number[] = [];
  for (let i = 0; i < paginas.length; i++) {
    pageObjIds.push(4 + i * 3);
  }

  // Obj 1: Catalog
  offsets[1] = cursor;
  pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // Obj 2: Pages
  offsets[2] = cursor;
  const kidsStr = pageObjIds.map((id) => `${id} 0 R`).join(" ");
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${kidsStr}] /Count ${paginas.length} >>\nendobj\n`
  );

  // Obj 3: Info
  offsets[3] = cursor;
  const titlePdf = sanitizarTextoPdfAscii(
    metadata?.title ?? "Acta Oficial de Partido - FVF"
  );
  const authorPdf = sanitizarTextoPdfAscii(
    metadata?.author ?? "Federacion de Voleibol Fueguina"
  );
  pushStr(
    `3 0 obj\n<< /Title (${titlePdf}) /Author (${authorPdf}) /Creator (Plataforma FVF) /Producer (Plataforma FVF PDF 1.4) >>\nendobj\n`
  );

  // Páginas
  for (let i = 0; i < paginas.length; i++) {
    const page = paginas[i];
    const pageObjId = 4 + i * 3;
    const contentObjId = 5 + i * 3;
    const imgObjId = 6 + i * 3;

    offsets[pageObjId] = cursor;
    pushStr(
      `${pageObjId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R ` +
        `/MediaBox [0 0 ${A4_PT_WIDTH.toFixed(2)} ${A4_PT_HEIGHT.toFixed(2)}] ` +
        `/Resources << /XObject << /Im1 ${imgObjId} 0 R >> >> ` +
        `/Contents ${contentObjId} 0 R >>\n` +
        `endobj\n`
    );

    const contentStream = `q\n${A4_PT_WIDTH.toFixed(2)} 0 0 ${A4_PT_HEIGHT.toFixed(2)} 0 0 cm\n/Im1 Do\nQ\n`;
    const contentBytes = encoder.encode(contentStream);
    offsets[contentObjId] = cursor;
    pushStr(
      `${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`
    );
    pushBytes(contentBytes);
    pushStr("endstream\nendobj\n");

    offsets[imgObjId] = cursor;
    pushStr(
      `${imgObjId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image ` +
        `/Width ${page.widthPx} /Height ${page.heightPx} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 ` +
        `/Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(page.jpegBytes);
    pushStr("\nendstream\nendobj\n");
  }

  // Tabla xref
  const xrefStart = cursor;
  pushStr(`xref\n0 ${totalObjetos + 1}\n`);
  pushStr("0000000000 65535 f \n");
  for (let id = 1; id <= totalObjetos; id++) {
    const offStr = String(offsets[id]).padStart(10, "0");
    pushStr(`${offStr} 00000 n \n`);
  }

  // Trailer
  pushStr(
    `trailer\n<< /Size ${totalObjetos + 1} /Root 1 0 R /Info 3 0 R >>\n` +
      `startxref\n${xrefStart}\n%%EOF\n`
  );

  return concatUint8Arrays(chunks);
}

function dataUrlAJpegBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return new Uint8Array(0);
  const base64 = dataUrl.slice(commaIdx + 1);
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

function cargarImagenSegura(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = "anonymous";
    }
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function dibujarRectRedondeado(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function truncarTexto(
  ctx: CanvasRenderingContext2D,
  texto: string,
  maxWidth: number
): string {
  if (ctx.measureText(texto).width <= maxWidth) return texto;
  let t = texto;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) {
    t = t.slice(0, -1);
  }
  return `${t.trimEnd()}…`;
}

function envolverLineas(
  ctx: CanvasRenderingContext2D,
  texto: string,
  maxWidth: number,
  maxLineas: number
): string[] {
  const palabras = texto.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [];
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of palabras) {
    const candidato = actual ? `${actual} ${palabra}` : palabra;
    if (ctx.measureText(candidato).width <= maxWidth) {
      actual = candidato;
    } else {
      if (actual) lineas.push(actual);
      actual = palabra;
      if (lineas.length >= maxLineas - 1) break;
    }
  }
  if (actual && lineas.length < maxLineas) {
    lineas.push(truncarTexto(ctx, actual, maxWidth));
  }
  return lineas;
}

function dibujarImagenContenida(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  if (!img.naturalWidth || !img.naturalHeight) return;
  const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const drawX = x + (w - drawW) / 2;
  const drawY = y + (h - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function colorBadgeSancion(tipo: TipoSancionActa): {
  bg: string;
  fg: string;
  border: string;
} {
  switch (tipo) {
    case "amarilla":
      return { bg: "#FEF3C7", fg: "#92400E", border: "#F59E0B" };
    case "roja":
      return { bg: "#FEE2E2", fg: "#991B1B", border: "#EF4444" };
    case "expulsion_set":
      return { bg: "#FFEDD5", fg: "#9A3412", border: "#EA580C" };
    case "descalificacion":
      return { bg: "#FCE7F3", fg: "#831843", border: "#BE123C" };
    default:
      return { bg: "#F1F5F9", fg: "#334155", border: "#94A3B8" };
  }
}

function dibujarTituloSeccion(
  ctx: CanvasRenderingContext2D,
  titulo: string,
  y: number,
  subtituloDerecha?: string
): number {
  ctx.fillStyle = COLOR_ORANGE;
  ctx.fillRect(MARGIN_X, y + 3, 4, 15);

  ctx.fillStyle = COLOR_NAVY;
  ctx.font = "700 15px Inter, system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(titulo.toUpperCase(), MARGIN_X + 12, y + 16);

  if (subtituloDerecha) {
    ctx.fillStyle = COLOR_SLATE_500;
    ctx.font = "600 12px Inter, system-ui, -apple-system, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(subtituloDerecha, PAGE_W - MARGIN_X, y + 16);
    ctx.textAlign = "left";
  }

  ctx.strokeStyle = COLOR_BORDER_LIGHT;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, y + 24);
  ctx.lineTo(PAGE_W - MARGIN_X, y + 24);
  ctx.stroke();

  return y + 34;
}

class PaginadorActaCanvas {
  paginas: HTMLCanvasElement[] = [];
  ctx!: CanvasRenderingContext2D;
  y = MARGIN_TOP;
  readonly acta: DatosActaOficialA4;
  readonly logoImg: HTMLImageElement | null;

  constructor(acta: DatosActaOficialA4, logoImg: HTMLImageElement | null) {
    this.acta = acta;
    this.logoImg = logoImg;
    this.nuevaPagina(false);
  }

  nuevaPagina(esContinuacion: boolean) {
    const canvas = document.createElement("canvas");
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo inicializar el lienzo PDF.");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    // Barra superior institucional sutil
    ctx.fillStyle = COLOR_NAVY;
    ctx.fillRect(0, 0, PAGE_W, 10);
    ctx.fillStyle = COLOR_ORANGE;
    ctx.fillRect(PAGE_W - 260, 0, 260, 10);

    this.paginas.push(canvas);
    this.ctx = ctx;
    this.y = MARGIN_TOP;

    if (esContinuacion) {
      this.dibujarCabeceraContinuacion();
    }
  }

  asegurarEspacio(altoNecesario: number) {
    if (this.y + altoNecesario > PAGE_H - MARGIN_BOTTOM) {
      this.nuevaPagina(true);
    }
  }

  private dibujarCabeceraContinuacion() {
    const ctx = this.ctx;
    const y0 = 32;
    if (this.logoImg) {
      dibujarImagenContenida(ctx, this.logoImg, MARGIN_X, y0, 32, 32);
    }
    ctx.fillStyle = COLOR_NAVY;
    ctx.font = "700 14px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      "FEDERACIÓN DE VOLEIBOL FUEGUINA · ACTA OFICIAL DE PARTIDO (CONTINUACIÓN)",
      MARGIN_X + (this.logoImg ? 42 : 0),
      y0 + 14
    );
    ctx.fillStyle = COLOR_SLATE_500;
    ctx.font = "500 12px Inter, system-ui, sans-serif";
    ctx.fillText(
      `${this.acta.equipoLocal.nombre} vs ${this.acta.equipoVisitante.nombre} · ${this.acta.torneo} (${this.acta.categoria})`,
      MARGIN_X + (this.logoImg ? 42 : 0),
      y0 + 30
    );
    ctx.textAlign = "right";
    ctx.fillStyle = COLOR_SLATE_500;
    ctx.font = "600 12px monospace";
    ctx.fillText(this.acta.codigoActa, PAGE_W - MARGIN_X, y0 + 22);
    ctx.textAlign = "left";

    ctx.strokeStyle = COLOR_BORDER;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, y0 + 42);
    ctx.lineTo(PAGE_W - MARGIN_X, y0 + 42);
    ctx.stroke();

    this.y = y0 + 58;
  }

  dibujarNumerosDePagina() {
    const total = this.paginas.length;
    for (let i = 0; i < total; i++) {
      const ctx = this.paginas[i].getContext("2d");
      if (!ctx) continue;
      ctx.strokeStyle = COLOR_BORDER_LIGHT;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, PAGE_H - 40);
      ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 40);
      ctx.stroke();

      ctx.fillStyle = COLOR_SLATE_400;
      ctx.font = "500 11px Inter, system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(
        `Federación de Voleibol Fueguina (FVF) · Acta ${this.acta.codigoActa} · Documento oficial A4`,
        MARGIN_X,
        PAGE_H - 22
      );
      ctx.textAlign = "right";
      ctx.fillText(`Página ${i + 1} de ${total}`, PAGE_W - MARGIN_X, PAGE_H - 22);
      ctx.textAlign = "left";
    }
  }
}

/**
 * Genera el Acta Oficial FVF en formato PDF 1.4 A4 vertical (`210mm x 297mm`)
 * y dispara la descarga directa en el navegador.
 */
export async function generarYDescargarPdfActaA4(
  acta: DatosActaOficialA4,
  qrDataUrl?: string | null
): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("La descarga de PDF solo está disponible en el navegador.");
  }

  // Cargar logo, QR y todas las firmas digitales en paralelo
  const [logoImg, qrImg, ...firmaImgs] = await Promise.all([
    cargarImagenSegura("/logo-fvf.png"),
    cargarImagenSegura(qrDataUrl ?? null),
    ...acta.firmas.map((f) => cargarImagenSegura(f.imagenSrc)),
  ]);

  const mapaFirmaImg = new Map<string, HTMLImageElement | null>();
  acta.firmas.forEach((f, idx) => {
    mapaFirmaImg.set(f.rol, firmaImgs[idx] ?? null);
  });

  const pag = new PaginadorActaCanvas(acta, logoImg);

  // -------------------------------------------------------------------------
  // 1. ENCABEZADO INSTITUCIONAL FVF
  // -------------------------------------------------------------------------
  {
    const ctx = pag.ctx;
    const y0 = 34;

    if (logoImg) {
      dibujarRectRedondeado(ctx, MARGIN_X, y0, 68, 68, 12);
      ctx.fillStyle = COLOR_BG_SUBTLE;
      ctx.fill();
      ctx.strokeStyle = COLOR_BORDER_LIGHT;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      dibujarImagenContenida(ctx, logoImg, MARGIN_X + 6, y0 + 6, 56, 56);
    }

    const textX = MARGIN_X + (logoImg ? 84 : 0);
    ctx.fillStyle = COLOR_ORANGE;
    ctx.font = "700 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("FEDERACIÓN DE VOLEIBOL FUEGUINA · TIERRA DEL FUEGO", textX, y0 + 16);

    ctx.fillStyle = COLOR_NAVY;
    ctx.font = "800 24px Georgia, Cambria, serif";
    ctx.fillText("ACTA OFICIAL DE PARTIDO — VOLEIBOL", textX, y0 + 44);

    ctx.fillStyle = COLOR_SLATE_500;
    ctx.font = "500 12.5px Inter, system-ui, sans-serif";
    ctx.fillText("Ushuaia · Tolhuin · Río Grande · Protocolo Reglamentario FVF / FIVB", textX, y0 + 64);

    // Badge derecha: Código de acta + Formato
    const badgeW = 210;
    const badgeX = PAGE_W - MARGIN_X - badgeW;
    dibujarRectRedondeado(ctx, badgeX, y0 + 2, badgeW, 64, 10);
    ctx.fillStyle = COLOR_BG_SUBTLE;
    ctx.fill();
    ctx.strokeStyle = COLOR_BORDER;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = COLOR_SLATE_500;
    ctx.font = "700 10px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("CÓDIGO DE ACTA", badgeX + badgeW - 14, y0 + 20);

    ctx.fillStyle = COLOR_NAVY;
    ctx.font = "700 14px monospace";
    ctx.fillText(acta.codigoActa, badgeX + badgeW - 14, y0 + 39);

    ctx.fillStyle = COLOR_SLATE_500;
    ctx.font = "600 11px Inter, system-ui, sans-serif";
    ctx.fillText(
      `Mejor de ${acta.formatoSets} sets`,
      badgeX + badgeW - 14,
      y0 + 56
    );
    ctx.textAlign = "left";

    // Regla separadora doble elegante
    ctx.fillStyle = COLOR_NAVY;
    ctx.fillRect(MARGIN_X, y0 + 80, CONTENT_W, 2.5);
    ctx.fillStyle = COLOR_ORANGE;
    ctx.fillRect(MARGIN_X, y0 + 80, 140, 2.5);

    pag.y = y0 + 96;
  }

  // -------------------------------------------------------------------------
  // 2. METADATOS DEL ENCUENTRO (Torneo, Categoría/Rama, Sede, Fecha, Inicio/Fin)
  // -------------------------------------------------------------------------
  {
    const ctx = pag.ctx;
    const boxH = 88;
    dibujarRectRedondeado(ctx, MARGIN_X, pag.y, CONTENT_W, boxH, 10);
    ctx.fillStyle = COLOR_BG_SUBTLE;
    ctx.fill();
    ctx.strokeStyle = COLOR_BORDER_LIGHT;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const cols = 3;
    const colW = CONTENT_W / cols;
    const categoriaCompleta = acta.rama
      ? `${acta.categoria} · ${acta.rama}`
      : acta.categoria;

    const campos = [
      { label: "TORNEO / COMPETENCIA", value: acta.torneo || "Torneo Oficial FVF" },
      { label: "CATEGORÍA / RAMA", value: categoriaCompleta || "Primera" },
      {
        label: "SEDE / LUGAR",
        value: acta.sedeDireccion
          ? `${acta.sede} · ${acta.sedeDireccion}`
          : acta.sede || "Sede FVF",
      },
      { label: "FECHA DEL ENCUENTRO", value: formatearFechaLargaArg(acta.fechaIso) },
      {
        label: "HORA DE INICIO",
        value: formatearHoraArg(acta.iniciadoAt),
      },
      {
        label: "HORA DE FINALIZACIÓN",
        value:
          acta.finalizadoAt
            ? `${formatearHoraArg(acta.finalizadoAt)}${
                acta.duracionTotalMin ? ` (${formatearDuracionMin(acta.duracionTotalMin)})` : ""
              }`
            : "—",
      },
    ];

    campos.forEach((c, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = MARGIN_X + col * colW + 16;
      const cy = pag.y + row * 42 + 17;

      ctx.fillStyle = COLOR_SLATE_500;
      ctx.font = "700 9.5px Inter, system-ui, sans-serif";
      ctx.fillText(c.label, cx, cy);

      ctx.fillStyle = COLOR_NAVY;
      ctx.font = "600 13px Inter, system-ui, sans-serif";
      ctx.fillText(truncarTexto(ctx, c.value, colW - 28), cx, cy + 17);
    });

    // Línea horizontal interior sutil
    ctx.strokeStyle = COLOR_BORDER_LIGHT;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X + 12, pag.y + 44);
    ctx.lineTo(MARGIN_X + CONTENT_W - 12, pag.y + 44);
    ctx.stroke();

    pag.y += boxH + 16;
  }

  // Alerta de WO / Suspendido si aplica
  if (acta.statusPartido === "wo" || acta.statusPartido === "suspendido") {
    const ctx = pag.ctx;
    const alertH = acta.motivoEstado ? 48 : 34;
    dibujarRectRedondeado(ctx, MARGIN_X, pag.y, CONTENT_W, alertH, 8);
    ctx.fillStyle = "#FEF2F2";
    ctx.fill();
    ctx.strokeStyle = "#FECACA";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#991B1B";
    ctx.font = "700 13px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    const tituloEstado =
      acta.statusPartido === "wo"
        ? `WALKOVER (W.O.)${acta.ausenteNombre ? ` — Ausencia de ${acta.ausenteNombre}` : ""}`
        : "PARTIDO SUSPENDIDO";
    ctx.fillText(tituloEstado, PAGE_W / 2, pag.y + 21);
    if (acta.motivoEstado) {
      ctx.fillStyle = "#B91C1C";
      ctx.font = "500 11.5px Inter, system-ui, sans-serif";
      ctx.fillText(truncarTexto(ctx, acta.motivoEstado, CONTENT_W - 40), PAGE_W / 2, pag.y + 38);
    }
    ctx.textAlign = "left";
    pag.y += alertH + 14;
  }

  // -------------------------------------------------------------------------
  // 3. MARCADOR GLOBAL OFICIAL
  // -------------------------------------------------------------------------
  {
    const ctx = pag.ctx;
    const cardH = 88;
    dibujarRectRedondeado(ctx, MARGIN_X, pag.y, CONTENT_W, cardH, 12);
    ctx.fillStyle = COLOR_NAVY;
    ctx.fill();

    // Acento lateral sutil
    ctx.fillStyle = COLOR_ORANGE;
    ctx.fillRect(MARGIN_X, pag.y + 18, 5, cardH - 36);

    // Equipo Local
    ctx.fillStyle = "#94A3B8";
    ctx.font = "700 10px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("EQUIPO LOCAL", MARGIN_X + CONTENT_W * 0.21, pag.y + 28);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 19px Inter, system-ui, sans-serif";
    ctx.fillText(
      truncarTexto(ctx, acta.equipoLocal.nombre, CONTENT_W * 0.36),
      MARGIN_X + CONTENT_W * 0.21,
      pag.y + 56
    );

    // Marcador sets central
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 40px monospace";
    ctx.fillText(
      `${acta.equipoLocal.setsGanados}  -  ${acta.equipoVisitante.setsGanados}`,
      PAGE_W / 2,
      pag.y + 52
    );

    ctx.fillStyle = "#FDBA74";
    ctx.font = "700 10.5px Inter, system-ui, sans-serif";
    const subMarcador = acta.ganadorNombre
      ? `GANADOR OFICIAL: ${acta.ganadorNombre.toUpperCase()}`
      : "RESULTADO EN SETS";
    ctx.fillText(truncarTexto(ctx, subMarcador, 380), PAGE_W / 2, pag.y + 73);

    // Equipo Visitante
    ctx.fillStyle = "#94A3B8";
    ctx.font = "700 10px Inter, system-ui, sans-serif";
    ctx.fillText("EQUIPO VISITANTE", MARGIN_X + CONTENT_W * 0.79, pag.y + 28);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 19px Inter, system-ui, sans-serif";
    ctx.fillText(
      truncarTexto(ctx, acta.equipoVisitante.nombre, CONTENT_W * 0.36),
      MARGIN_X + CONTENT_W * 0.79,
      pag.y + 56
    );

    ctx.textAlign = "left";
    pag.y += cardH + 22;
  }

  // -------------------------------------------------------------------------
  // 4. TABLA DE RESULTADOS DETALLADA POR SET
  // -------------------------------------------------------------------------
  {
    const filas = acta.sets.length;
    const altoTabla = 34 + 32 + Math.max(1, filas) * 30 + 36 + 16;
    pag.asegurarEspacio(altoTabla);

    pag.y = dibujarTituloSeccion(
      pag.ctx,
      "Detalle de Parciales por Set",
      pag.y,
      `Resultado global: ${acta.equipoLocal.setsGanados} - ${acta.equipoVisitante.setsGanados}`
    );

    const ctx = pag.ctx;
    const colWidths = [110, 260, 260, 150, CONTENT_W - 780];
    const colXs: number[] = [];
    let accX = MARGIN_X;
    for (const w of colWidths) {
      colXs.push(accX);
      accX += w;
    }

    const rowH = 30;
    const headerH = 30;
    const footerH = 34;
    const bodyRows = Math.max(1, filas);
    const totalH = headerH + bodyRows * rowH + footerH;

    // Borde contenedor
    dibujarRectRedondeado(ctx, MARGIN_X, pag.y, CONTENT_W, totalH, 8);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = COLOR_BORDER;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Cabecera tabla
    ctx.fillStyle = COLOR_BG_MUTED;
    ctx.fillRect(MARGIN_X + 1, pag.y + 1, CONTENT_W - 2, headerH);

    ctx.fillStyle = COLOR_NAVY;
    ctx.font = "700 11px Inter, system-ui, sans-serif";
    const headers = [
      "SET",
      truncarTexto(ctx, acta.equipoLocal.nombre.toUpperCase(), colWidths[1] - 20),
      truncarTexto(ctx, acta.equipoVisitante.nombre.toUpperCase(), colWidths[2] - 20),
      "DURACIÓN",
      "GANADOR DEL SET",
    ];
    headers.forEach((h, idx) => {
      if (idx === 1 || idx === 2 || idx === 3) {
        ctx.textAlign = "center";
        ctx.fillText(h, colXs[idx] + colWidths[idx] / 2, pag.y + 19);
      } else {
        ctx.textAlign = "left";
        ctx.fillText(h, colXs[idx] + 14, pag.y + 19);
      }
    });
    ctx.textAlign = "left";

    let ry = pag.y + headerH;
    if (acta.sets.length === 0) {
      ctx.fillStyle = COLOR_SLATE_500;
      ctx.font = "italic 12px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Sin sets registrados en la planilla.", PAGE_W / 2, ry + 20);
      ctx.textAlign = "left";
      ry += rowH;
    } else {
      acta.sets.forEach((s, idx) => {
        if (idx % 2 === 1) {
          ctx.fillStyle = "#FAFCFF";
          ctx.fillRect(MARGIN_X + 1, ry, CONTENT_W - 2, rowH);
        }
        ctx.strokeStyle = COLOR_BORDER_LIGHT;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(MARGIN_X, ry);
        ctx.lineTo(MARGIN_X + CONTENT_W, ry);
        ctx.stroke();

        ctx.fillStyle = COLOR_NAVY;
        ctx.font = "700 12.5px Inter, system-ui, sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(`Set ${s.numero}`, colXs[0] + 14, ry + 20);

        ctx.textAlign = "center";
        ctx.font = s.ganadorLado === "local" ? "800 14px monospace" : "600 13.5px monospace";
        ctx.fillStyle = s.ganadorLado === "local" ? COLOR_NAVY : COLOR_SLATE_700;
        ctx.fillText(String(s.puntosLocal), colXs[1] + colWidths[1] / 2, ry + 20);

        ctx.font = s.ganadorLado === "visitante" ? "800 14px monospace" : "600 13.5px monospace";
        ctx.fillStyle = s.ganadorLado === "visitante" ? COLOR_NAVY : COLOR_SLATE_700;
        ctx.fillText(String(s.puntosVisitante), colXs[2] + colWidths[2] / 2, ry + 20);

        ctx.font = "500 12px Inter, system-ui, sans-serif";
        ctx.fillStyle = COLOR_SLATE_700;
        ctx.fillText(
          formatearDuracionMin(s.duracionMin),
          colXs[3] + colWidths[3] / 2,
          ry + 20
        );

        ctx.textAlign = "left";
        ctx.font = "600 12px Inter, system-ui, sans-serif";
        ctx.fillStyle = s.ganadorNombre ? COLOR_NAVY : COLOR_SLATE_400;
        ctx.fillText(
          truncarTexto(
            ctx,
            s.ganadorNombre ?? (s.finalizado ? "—" : "En juego"),
            colWidths[4] - 20
          ),
          colXs[4] + 14,
          ry + 20
        );

        ry += rowH;
      });
    }

    // Fila resumen totales
    ctx.fillStyle = "#EEF2F7";
    ctx.fillRect(MARGIN_X + 1, ry, CONTENT_W - 2, footerH - 1);
    ctx.strokeStyle = COLOR_BORDER;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, ry);
    ctx.lineTo(MARGIN_X + CONTENT_W, ry);
    ctx.stroke();

    ctx.fillStyle = COLOR_NAVY;
    ctx.font = "800 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("TOTALES", colXs[0] + 14, ry + 21);

    ctx.textAlign = "center";
    ctx.font = "800 14px monospace";
    ctx.fillText(
      `${acta.equipoLocal.puntosTotales} pts`,
      colXs[1] + colWidths[1] / 2,
      ry + 21
    );
    ctx.fillText(
      `${acta.equipoVisitante.puntosTotales} pts`,
      colXs[2] + colWidths[2] / 2,
      ry + 21
    );
    ctx.font = "700 12px Inter, system-ui, sans-serif";
    ctx.fillText(
      formatearDuracionMin(acta.duracionTotalMin),
      colXs[3] + colWidths[3] / 2,
      ry + 21
    );

    ctx.textAlign = "left";
    ctx.fillStyle = COLOR_ORANGE;
    ctx.font = "800 12px Inter, system-ui, sans-serif";
    const resumenGlobal = acta.ganadorNombre
      ? `${acta.equipoLocal.setsGanados}-${acta.equipoVisitante.setsGanados} · ${acta.ganadorNombre}`
      : `Sets: ${acta.equipoLocal.setsGanados} - ${acta.equipoVisitante.setsGanados}`;
    ctx.fillText(
      truncarTexto(ctx, resumenGlobal, colWidths[4] - 20),
      colXs[4] + 14,
      ry + 21
    );

    pag.y += totalH + 22;
  }

  // -------------------------------------------------------------------------
  // 5. NÓMINA DE JUGADORES Y CUERPOS TÉCNICOS (2 COLUMNAS)
  // -------------------------------------------------------------------------
  {
    const maxJug = Math.max(
      1,
      acta.equipoLocal.jugadores.length,
      acta.equipoVisitante.jugadores.length
    );
    const rowH = 23;
    const cardHeaderH = 34;
    const subHeaderH = 22;
    const ctFooterH = 44;
    const cardH = cardHeaderH + subHeaderH + maxJug * rowH + ctFooterH;

    pag.asegurarEspacio(34 + cardH + 16);
    pag.y = dibujarTituloSeccion(
      pag.ctx,
      "Nómina de Jugadores y Cuerpos Técnicos",
      pag.y,
      "(C) Capitán · (L) Líbero"
    );

    const gap = 20;
    const colW = (CONTENT_W - gap) / 2;

    const dibujarColumnaEquipo = (
      x: number,
      etiquetaLado: string,
      nombre: string,
      jugadores: JugadorActaA4[],
      dt: string,
      ayudante: string
    ) => {
      const ctx = pag.ctx;
      dibujarRectRedondeado(ctx, x, pag.y, colW, cardH, 8);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = COLOR_BORDER;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Header equipo
      ctx.fillStyle = COLOR_NAVY_SOFT;
      ctx.fillRect(x + 1, pag.y + 1, colW - 2, cardHeaderH);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "700 13px Inter, system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(truncarTexto(ctx, nombre, colW - 95), x + 12, pag.y + 22);

      ctx.fillStyle = "#CBD5E1";
      ctx.font = "700 9.5px Inter, system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(etiquetaLado, x + colW - 12, pag.y + 21);
      ctx.textAlign = "left";

      // Subheader columnas
      const sy = pag.y + cardHeaderH;
      ctx.fillStyle = COLOR_BG_MUTED;
      ctx.fillRect(x + 1, sy, colW - 2, subHeaderH);
      ctx.fillStyle = COLOR_SLATE_500;
      ctx.font = "700 9.5px Inter, system-ui, sans-serif";
      ctx.fillText("#", x + 12, sy + 15);
      ctx.fillText("APELLIDO Y NOMBRE", x + 46, sy + 15);
      ctx.textAlign = "right";
      ctx.fillText("DNI", x + colW - 12, sy + 15);
      ctx.textAlign = "left";

      let jy = sy + subHeaderH;
      if (jugadores.length === 0) {
        ctx.fillStyle = COLOR_SLATE_400;
        ctx.font = "italic 11.5px Inter, system-ui, sans-serif";
        ctx.fillText("Sin jugadores registrados.", x + 12, jy + 16);
      } else {
        jugadores.forEach((j, idx) => {
          if (idx % 2 === 1) {
            ctx.fillStyle = "#F8FAFC";
            ctx.fillRect(x + 1, jy, colW - 2, rowH);
          }
          ctx.strokeStyle = COLOR_BORDER_LIGHT;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(x + 1, jy);
          ctx.lineTo(x + colW - 1, jy);
          ctx.stroke();

          ctx.fillStyle = COLOR_NAVY;
          ctx.font = "700 11.5px monospace";
          ctx.fillText(
            j.dorsal !== null ? String(j.dorsal).padStart(2, "0") : "—",
            x + 12,
            jy + 16
          );

          const marcas: string[] = [];
          if (j.esCapitan) marcas.push("(C)");
          if (j.esLibero) marcas.push("(L)");
          const textoNombre = marcas.length
            ? `${j.nombreCompleto} ${marcas.join(" ")}`
            : j.nombreCompleto;

          ctx.fillStyle = COLOR_SLATE_900;
          ctx.font = j.esCapitan || j.esLibero ? "700 11.5px Inter, system-ui, sans-serif" : "500 11.5px Inter, system-ui, sans-serif";
          ctx.fillText(truncarTexto(ctx, textoNombre, colW - 140), x + 46, jy + 16);

          ctx.textAlign = "right";
          ctx.fillStyle = COLOR_SLATE_500;
          ctx.font = "500 10.5px monospace";
          ctx.fillText(j.dni || "—", x + colW - 12, jy + 16);
          ctx.textAlign = "left";

          jy += rowH;
        });
      }

      // Pie Cuerpo Técnico
      const fy = pag.y + cardH - ctFooterH;
      ctx.fillStyle = COLOR_BG_SUBTLE;
      ctx.fillRect(x + 1, fy, colW - 2, ctFooterH - 1);
      ctx.strokeStyle = COLOR_BORDER;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 1, fy);
      ctx.lineTo(x + colW - 1, fy);
      ctx.stroke();

      ctx.fillStyle = COLOR_NAVY;
      ctx.font = "700 10.5px Inter, system-ui, sans-serif";
      ctx.fillText(
        truncarTexto(ctx, `DT: ${dt || "No registrado"}`, colW - 24),
        x + 12,
        fy + 17
      );
      ctx.fillStyle = COLOR_SLATE_500;
      ctx.font = "500 10.5px Inter, system-ui, sans-serif";
      ctx.fillText(
        truncarTexto(ctx, `Ayudante: ${ayudante || "—"}`, colW - 24),
        x + 12,
        fy + 34
      );
    };

    dibujarColumnaEquipo(
      MARGIN_X,
      "LOCAL",
      acta.equipoLocal.nombre,
      acta.equipoLocal.jugadores,
      acta.equipoLocal.directorTecnico,
      acta.equipoLocal.ayudanteTecnico
    );
    dibujarColumnaEquipo(
      MARGIN_X + colW + gap,
      "VISITANTE",
      acta.equipoVisitante.nombre,
      acta.equipoVisitante.jugadores,
      acta.equipoVisitante.directorTecnico,
      acta.equipoVisitante.ayudanteTecnico
    );

    pag.y += cardH + 22;
  }

  // -------------------------------------------------------------------------
  // 6. REGISTRO COMPLETO DE SANCIONES DISCIPLINARIAS
  // -------------------------------------------------------------------------
  {
    const cant = acta.sanciones.length;
    const altoSanciones = cant === 0 ? 78 : 34 + 28 + cant * 30 + 18;
    pag.asegurarEspacio(altoSanciones);

    pag.y = dibujarTituloSeccion(
      pag.ctx,
      "Registro de Sanciones Disciplinarias",
      pag.y,
      cant === 0 ? "Sin incidencias" : `${cant} registrada${cant === 1 ? "" : "s"}`
    );

    const ctx = pag.ctx;
    if (cant === 0) {
      dibujarRectRedondeado(ctx, MARGIN_X, pag.y, CONTENT_W, 38, 8);
      ctx.fillStyle = COLOR_BG_SUBTLE;
      ctx.fill();
      ctx.strokeStyle = COLOR_BORDER_LIGHT;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = COLOR_SLATE_500;
      ctx.font = "italic 12.5px Inter, system-ui, sans-serif";
      ctx.fillText(
        "Sin sanciones disciplinarias registradas durante el encuentro.",
        MARGIN_X + 16,
        pag.y + 23
      );
      pag.y += 54;
    } else {
      const colWidths = [290, 230, 320, 100, CONTENT_W - 940];
      const colXs: number[] = [];
      let ax = MARGIN_X;
      for (const w of colWidths) {
        colXs.push(ax);
        ax += w;
      }
      const headerH = 28;
      const rowH = 30;
      const totalH = headerH + cant * rowH;

      dibujarRectRedondeado(ctx, MARGIN_X, pag.y, CONTENT_W, totalH, 8);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = COLOR_BORDER;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = COLOR_BG_MUTED;
      ctx.fillRect(MARGIN_X + 1, pag.y + 1, CONTENT_W - 2, headerH);
      ctx.fillStyle = COLOR_NAVY;
      ctx.font = "700 10.5px Inter, system-ui, sans-serif";
      ["JUGADOR / MIEMBRO", "EQUIPO", "SANCIÓN / TARJETA", "SET", "MARCADOR"].forEach(
        (h, i) => {
          if (i >= 3) {
            ctx.textAlign = "center";
            ctx.fillText(h, colXs[i] + colWidths[i] / 2, pag.y + 18);
          } else {
            ctx.textAlign = "left";
            ctx.fillText(h, colXs[i] + 12, pag.y + 18);
          }
        }
      );
      ctx.textAlign = "left";

      let sy = pag.y + headerH;
      acta.sanciones.forEach((s, idx) => {
        if (idx % 2 === 1) {
          ctx.fillStyle = "#FAFCFF";
          ctx.fillRect(MARGIN_X + 1, sy, CONTENT_W - 2, rowH);
        }
        ctx.strokeStyle = COLOR_BORDER_LIGHT;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(MARGIN_X, sy);
        ctx.lineTo(MARGIN_X + CONTENT_W, sy);
        ctx.stroke();

        ctx.fillStyle = COLOR_SLATE_900;
        ctx.font = "600 12px Inter, system-ui, sans-serif";
        const textoJugador =
          s.jugadorNumero !== null && s.jugadorNumero !== undefined
            ? `#${s.jugadorNumero} ${s.jugadorNombre}`
            : s.jugadorNombre;
        ctx.fillText(truncarTexto(ctx, textoJugador, colWidths[0] - 20), colXs[0] + 12, sy + 19);

        ctx.fillStyle = COLOR_SLATE_700;
        ctx.font = "500 12px Inter, system-ui, sans-serif";
        ctx.fillText(truncarTexto(ctx, s.equipoNombre, colWidths[1] - 20), colXs[1] + 12, sy + 19);

        const pal = colorBadgeSancion(s.tipo);
        const pillText = truncarTexto(ctx, s.etiqueta, colWidths[2] - 32);
        const pillW = Math.min(colWidths[2] - 20, ctx.measureText(pillText).width + 20);
        dibujarRectRedondeado(ctx, colXs[2] + 10, sy + 5, pillW, 20, 6);
        ctx.fillStyle = pal.bg;
        ctx.fill();
        ctx.strokeStyle = pal.border;
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.fillStyle = pal.fg;
        ctx.font = "700 10.5px Inter, system-ui, sans-serif";
        ctx.fillText(pillText, colXs[2] + 18, sy + 19);

        ctx.textAlign = "center";
        ctx.fillStyle = COLOR_NAVY;
        ctx.font = "700 12px Inter, system-ui, sans-serif";
        ctx.fillText(`Set ${s.setNumero}`, colXs[3] + colWidths[3] / 2, sy + 19);

        ctx.font = "700 12px monospace";
        ctx.fillText(s.marcador || "—", colXs[4] + colWidths[4] / 2, sy + 19);
        ctx.textAlign = "left";

        sy += rowH;
      });

      pag.y += totalH + 20;
    }
  }

  // -------------------------------------------------------------------------
  // 7. OBSERVACIONES DEL ENCUENTRO
  // -------------------------------------------------------------------------
  if (acta.observaciones && acta.observaciones.trim().length > 0) {
    pag.asegurarEspacio(94);
    pag.y = dibujarTituloSeccion(pag.ctx, "Observaciones Oficiales", pag.y);
    const ctx = pag.ctx;
    ctx.font = "500 12px Inter, system-ui, sans-serif";
    const lineas = envolverLineas(ctx, acta.observaciones, CONTENT_W - 32, 3);
    const obsH = Math.max(42, lineas.length * 18 + 20);
    dibujarRectRedondeado(ctx, MARGIN_X, pag.y, CONTENT_W, obsH, 8);
    ctx.fillStyle = "#FFFBEB";
    ctx.fill();
    ctx.strokeStyle = "#FDE68A";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = COLOR_SLATE_700;
    lineas.forEach((l, i) => {
      ctx.fillText(l, MARGIN_X + 16, pag.y + 22 + i * 18);
    });
    pag.y += obsH + 20;
  }

  // -------------------------------------------------------------------------
  // 8. BLOQUE INFERIOR DE VALIDACIÓN LEGAL + FIRMAS DIGITALES + PIE QR
  //    (Siempre indivisible: si no entra entero, salta limpio a la página 2)
  // -------------------------------------------------------------------------
  {
    const firmasEquipo = acta.firmas.filter(
      (f) =>
        f.rol === "capitan_local" ||
        f.rol === "capitan_visitante" ||
        f.rol === "dt_local" ||
        f.rol === "dt_visitante"
    );
    const firmasAutoridades = acta.firmas.filter(
      (f) =>
        f.rol === "principal" ||
        f.rol === "segundo_arbitro" ||
        f.rol === "planillero"
    );

    const altoBloqueLegal = 34 + 26 + 132 + 16 + 132 + 24 + 98;
    pag.asegurarEspacio(altoBloqueLegal);

    pag.y = dibujarTituloSeccion(
      pag.ctx,
      "Validación Legal y Firmas Digitales",
      pag.y,
      "Conformidad oficial FVF"
    );

    const ctx = pag.ctx;
    ctx.fillStyle = COLOR_SLATE_500;
    ctx.font = "500 11px Inter, system-ui, sans-serif";
    ctx.fillText(
      "Los abajo firmantes certifican la exactitud de los parciales, nóminas, sanciones y resultado oficial asentados en la presente Acta.",
      MARGIN_X,
      pag.y + 8
    );
    pag.y += 22;

    const dibujarFilaFirmas = (lista: FirmaActaA4[]) => {
      if (lista.length === 0) return;
      const gap = 16;
      const cardW = (CONTENT_W - gap * (lista.length - 1)) / lista.length;
      const cardH = 128;

      lista.forEach((f, idx) => {
        const fx = MARGIN_X + idx * (cardW + gap);
        dibujarRectRedondeado(ctx, fx, pag.y, cardW, cardH, 8);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.strokeStyle = COLOR_BORDER_LIGHT;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Área de imagen de firma
        const imgObj = mapaFirmaImg.get(f.rol) ?? null;
        if (imgObj) {
          dibujarImagenContenida(ctx, imgObj, fx + 12, pag.y + 8, cardW - 24, 62);
        } else {
          ctx.fillStyle = COLOR_SLATE_400;
          ctx.font = "italic 11px Inter, system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(
            f.firmo ? "Firma digital registrada" : "Sin firma registrada",
            fx + cardW / 2,
            pag.y + 46
          );
        }

        // Línea de firma
        ctx.strokeStyle = COLOR_SLATE_400;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(fx + 14, pag.y + 76);
        ctx.lineTo(fx + cardW - 14, pag.y + 76);
        ctx.stroke();

        // Rol
        ctx.textAlign = "center";
        ctx.fillStyle = COLOR_NAVY;
        ctx.font = "800 10px Inter, system-ui, sans-serif";
        ctx.fillText(
          truncarTexto(ctx, f.etiqueta.toUpperCase(), cardW - 18),
          fx + cardW / 2,
          pag.y + 92
        );

        // Nombre completo
        ctx.fillStyle = COLOR_SLATE_700;
        ctx.font = "600 11.5px Inter, system-ui, sans-serif";
        ctx.fillText(
          truncarTexto(ctx, f.nombre || "—", cardW - 18),
          fx + cardW / 2,
          pag.y + 108
        );

        // Hora de firma
        if (f.firmadoAt) {
          ctx.fillStyle = COLOR_SLATE_400;
          ctx.font = "500 9.5px Inter, system-ui, sans-serif";
          ctx.fillText(
            `Firmado ${formatearHoraArg(f.firmadoAt)}`,
            fx + cardW / 2,
            pag.y + 122
          );
        }
        ctx.textAlign = "left";
      });

      pag.y += cardH + 14;
    };

    dibujarFilaFirmas(firmasEquipo);
    dibujarFilaFirmas(firmasAutoridades);

    // Pie institucional con autoridades + QR
    pag.y += 4;
    dibujarRectRedondeado(ctx, MARGIN_X, pag.y, CONTENT_W, 92, 10);
    ctx.fillStyle = COLOR_BG_SUBTLE;
    ctx.fill();
    ctx.strokeStyle = COLOR_BORDER_LIGHT;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = COLOR_NAVY;
    ctx.font = "700 11px Inter, system-ui, sans-serif";
    ctx.fillText("AUTORIDADES DESIGNADAS", MARGIN_X + 16, pag.y + 22);

    ctx.fillStyle = COLOR_SLATE_700;
    ctx.font = "500 11.5px Inter, system-ui, sans-serif";
    ctx.fillText(
      `1.º Árbitro: ${acta.oficiales.primerArbitro || "—"}`,
      MARGIN_X + 16,
      pag.y + 42
    );
    const linea2 = acta.oficiales.tieneSegundoArbitro
      ? `2.º Árbitro: ${acta.oficiales.segundoArbitro || "—"}   ·   Planillero: ${acta.oficiales.planillero || "—"}`
      : `Planillero: ${acta.oficiales.planillero || "—"}`;
    ctx.fillText(truncarTexto(ctx, linea2, CONTENT_W - 260), MARGIN_X + 16, pag.y + 60);

    ctx.fillStyle = COLOR_SLATE_400;
    ctx.font = "500 10px Inter, system-ui, sans-serif";
    ctx.fillText(
      truncarTexto(ctx, `Validación online: ${acta.urlValidacion}`, CONTENT_W - 260),
      MARGIN_X + 16,
      pag.y + 78
    );

    if (qrImg) {
      dibujarRectRedondeado(ctx, PAGE_W - MARGIN_X - 88, pag.y + 8, 76, 76, 8);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = COLOR_BORDER;
      ctx.lineWidth = 1;
      ctx.stroke();
      dibujarImagenContenida(ctx, qrImg, PAGE_W - MARGIN_X - 84, pag.y + 12, 68, 68);
    }

    ctx.textAlign = "right";
    ctx.fillStyle = COLOR_NAVY;
    ctx.font = "700 10.5px Inter, system-ui, sans-serif";
    ctx.fillText(
      "VALIDACIÓN DIGITAL",
      PAGE_W - MARGIN_X - (qrImg ? 98 : 16),
      pag.y + 38
    );
    ctx.fillStyle = COLOR_SLATE_500;
    ctx.font = "500 10px Inter, system-ui, sans-serif";
    ctx.fillText(
      "Escaneá el QR para verificar",
      PAGE_W - MARGIN_X - (qrImg ? 98 : 16),
      pag.y + 54
    );
    ctx.fillText(
      "la autenticidad del acta FVF",
      PAGE_W - MARGIN_X - (qrImg ? 98 : 16),
      pag.y + 68
    );
    ctx.textAlign = "left";
  }

  pag.dibujarNumerosDePagina();

  // Convertir cada página canvas a JPEG de alta calidad y ensamblar PDF 1.4
  const paginasJpeg: PaginaJpegPdf[] = pag.paginas.map((canvas) => {
    const dataUrl = canvas.toDataURL("image/jpeg", 0.94);
    return {
      jpegBytes: dataUrlAJpegBytes(dataUrl),
      widthPx: canvas.width,
      heightPx: canvas.height,
    };
  });

  const nombreArchivo = construirNombreArchivoActa(
    acta.equipoLocal.nombre,
    acta.equipoVisitante.nombre,
    "pdf"
  );

  const pdfBytes = construirPdfA4DesdeJpegs(paginasJpeg, {
    title: `Acta Oficial FVF - ${acta.equipoLocal.nombre} vs ${acta.equipoVisitante.nombre}`,
    author: "Federación de Voleibol Fueguina",
  });

  // Disparar descarga directa de archivo `.pdf` A4 válido
  const buffer = new ArrayBuffer(pdfBytes.byteLength);
  new Uint8Array(buffer).set(pdfBytes);
  const blob = new Blob([buffer], { type: "application/pdf" });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = nombreArchivo;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}
