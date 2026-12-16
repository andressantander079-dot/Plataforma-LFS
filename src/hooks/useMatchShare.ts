"use client";

import { useState, type RefObject } from "react";
import type { DetalleResultadoCompartible } from "@/lib/actions/voley.actions";
import { setupColorCompatibilityProxy } from "@/lib/utils/colorCompatibilityProxy";
import { fechaDiaMesArg } from "@/lib/core/rules/mensajeriaRules";

interface UseMatchShareProps {
  cardRef?: RefObject<HTMLElement | null>;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback abajo
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function cargarImagenSegura(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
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
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function textoTruncado(ctx: CanvasRenderingContext2D, texto: string, maxW: number): string {
  if (ctx.measureText(texto).width <= maxW) return texto;
  let actual = texto;
  while (actual.length > 2 && ctx.measureText(`${actual}…`).width > maxW) {
    actual = actual.slice(0, -1);
  }
  return `${actual}…`;
}

/**
 * Genera la Placa Deportiva Oficial FVF en formato 600x800px (@2x = 1200x1600px JPEG)
 * con escudos, marcador global, tabla de sets, bloque de hasta 4 Jugadores Destacados
 * y autoridades del encuentro.
 */
async function renderizarPlacaDeportivaBlob(
  match: DetalleResultadoCompartible
): Promise<Blob | null> {
  const W = 600;
  const H = 800;
  const SCALE = 2;

  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.scale(SCALE, SCALE);

  // Fondo institucional oscuro premium
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#0F172A");
  grad.addColorStop(0.5, "#111827");
  grad.addColorStop(1, "#09090B");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Acento sutil radial superior naranja FVF
  const glow = ctx.createRadialGradient(W / 2, 120, 10, W / 2, 120, 290);
  glow.addColorStop(0, "rgba(249, 115, 22, 0.16)");
  glow.addColorStop(1, "rgba(249, 115, 22, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 380);

  // Marco sutil
  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.lineWidth = 1;
  dibujarRectRedondeado(ctx, 16, 16, W - 32, H - 32, 22);
  ctx.stroke();

  const [logoFvf, escudoHome, escudoAway] = await Promise.all([
    cargarImagenSegura("/logo-fvf.png"),
    cargarImagenSegura(match.homeEscudo),
    cargarImagenSegura(match.awayEscudo),
  ]);

  // --- CABECERA ---
  let y = 38;
  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(82, y + 18, 20, 0, Math.PI * 2);
  ctx.fill();
  if (logoFvf) {
    ctx.drawImage(logoFvf, 67, y + 3, 30, 30);
  } else {
    ctx.fillStyle = "#1A2A44";
    ctx.font = "900 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("FVF", 82, y + 23);
  }
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 16px system-ui, sans-serif";
  ctx.fillText("FEDERACIÓN DE VOLEIBOL FUEGUINA", 114, y + 15);
  ctx.fillStyle = "#F97316";
  ctx.font = "800 11px system-ui, sans-serif";
  ctx.fillText(
    textoTruncado(
      ctx,
      `RESULTADO OFICIAL · ${match.torneo.toUpperCase()} · ${match.categoria.toUpperCase()}`,
      W - 150
    ),
    114,
    y + 33
  );

  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.beginPath();
  ctx.moveTo(36, 94);
  ctx.lineTo(W - 36, 94);
  ctx.stroke();

  // --- MARCADOR Y ESCUDOS ---
  const centroY = 175;
  const dibujarEscudo = (cx: number, img: HTMLImageElement | null, nombre: string) => {
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, centroY - 12, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (img) {
      ctx.beginPath();
      ctx.arc(cx, centroY - 12, 34, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, cx - 34, centroY - 46, 68, 68);
    } else {
      ctx.fillStyle = "#E2E8F0";
      ctx.font = "900 22px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(nombre.slice(0, 2).toUpperCase(), cx, centroY - 4);
    }
    ctx.restore();
  };

  dibujarEscudo(122, escudoHome, match.homeNombre);
  dibujarEscudo(W - 122, escudoAway, match.awayNombre);

  // Caja marcador central
  ctx.fillStyle = "rgba(0,0,0,0.48)";
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  dibujarRectRedondeado(ctx, W / 2 - 76, centroY - 48, 152, 72, 16);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 44px system-ui, sans-serif";
  ctx.fillText(`${match.homeScore} - ${match.awayScore}`, W / 2, centroY + 4);

  // Nombres de equipos y badge Ganador
  ctx.font = "800 14px system-ui, sans-serif";
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(textoTruncado(ctx, match.homeNombre, 165), 122, centroY + 52);
  ctx.fillText(textoTruncado(ctx, match.awayNombre, 165), W - 122, centroY + 52);

  if (match.homeScore !== match.awayScore) {
    const winX = match.homeScore > match.awayScore ? 122 : W - 122;
    ctx.fillStyle = "rgba(249, 115, 22, 0.18)";
    dibujarRectRedondeado(ctx, winX - 42, centroY + 60, 84, 19, 10);
    ctx.fill();
    ctx.fillStyle = "#FB923C";
    ctx.font = "900 9px system-ui, sans-serif";
    ctx.fillText("GANADOR", winX, centroY + 73);
  }

  // --- TABLA DE SETS ---
  y = 272;
  if (match.setScores.length > 0) {
    const tableW = W - 72;
    const tableH = 92;
    ctx.fillStyle = "rgba(0,0,0,0.36)";
    ctx.strokeStyle = "rgba(255,255,255,0.09)";
    dibujarRectRedondeado(ctx, 36, y, tableW, tableH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,0.05)";
    dibujarRectRedondeado(ctx, 36, y, tableW, 28, 14);
    ctx.fill();

    const teamColW = 210;
    const setColW = (tableW - teamColW) / match.setScores.length;

    ctx.textAlign = "left";
    ctx.fillStyle = "#94A3B8";
    ctx.font = "800 10px system-ui, sans-serif";
    ctx.fillText("EQUIPO", 52, y + 18);

    ctx.textAlign = "center";
    match.setScores.forEach((_, idx) => {
      ctx.fillText(`SET ${idx + 1}`, 36 + teamColW + setColW * idx + setColW / 2, y + 18);
    });

    const dibujarFilaSet = (rowY: number, nombre: string, isHome: boolean) => {
      ctx.textAlign = "left";
      ctx.fillStyle = "#E2E8F0";
      ctx.font = "700 12px system-ui, sans-serif";
      ctx.fillText(textoTruncado(ctx, nombre, teamColW - 24), 52, rowY);

      ctx.textAlign = "center";
      match.setScores.forEach((sc, idx) => {
        const [hp, ap] = sc.split("-").map((n) => Number.parseInt(n, 10) || 0);
        const val = isHome ? hp : ap;
        const rival = isHome ? ap : hp;
        ctx.fillStyle = val > rival ? "#FFFFFF" : "#64748B";
        ctx.font = val > rival ? "900 14px monospace" : "600 13px monospace";
        ctx.fillText(String(val), 36 + teamColW + setColW * idx + setColW / 2, rowY);
      });
    };

    dibujarFilaSet(y + 52, match.homeNombre, true);
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.beginPath();
    ctx.moveTo(46, y + 62);
    ctx.lineTo(W - 46, y + 62);
    ctx.stroke();
    dibujarFilaSet(y + 80, match.awayNombre, false);
    y += tableH + 22;
  }

  // --- BLOQUE DE 4 JUGADORES DESTACADOS ---
  const destacados = match.destacados.slice(0, 4);
  if (destacados.length > 0) {
    ctx.textAlign = "left";
    ctx.fillStyle = "#FB923C";
    ctx.font = "900 10px system-ui, sans-serif";
    ctx.fillText("★  JUGADORES DESTACADOS DEL ENCUENTRO", 38, y + 10);
    y += 20;

    const gap = 12;
    const cardW = (W - 72 - gap) / 2;
    const cardH = 74;

    destacados.forEach((jug, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = 36 + col * (cardW + gap);
      const cy = y + row * (cardH + gap);

      ctx.fillStyle = "rgba(255,255,255,0.045)";
      ctx.strokeStyle =
        jug.lado === "home" ? "rgba(249,115,22,0.35)" : "rgba(56,189,248,0.35)";
      ctx.lineWidth = 1;
      dibujarRectRedondeado(ctx, cx, cy, cardW, cardH, 14);
      ctx.fill();
      ctx.stroke();

      // Dorsal badge
      ctx.fillStyle = jug.lado === "home" ? "#F97316" : "#0284C7";
      dibujarRectRedondeado(ctx, cx + 12, cy + 15, 42, 42, 11);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "900 17px monospace";
      ctx.fillText(`#${jug.numero}`, cx + 33, cy + 42);

      // Nombre y equipo
      ctx.textAlign = "left";
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "800 13px system-ui, sans-serif";
      ctx.fillText(textoTruncado(ctx, jug.nombre, cardW - 68), cx + 64, cy + 33);

      ctx.fillStyle = "#94A3B8";
      ctx.font = "700 10px system-ui, sans-serif";
      ctx.fillText(textoTruncado(ctx, jug.equipoNombre, cardW - 68), cx + 64, cy + 51);
    });
  }

  // --- PIE INSTITUCIONAL Y AUTORIDADES ---
  const footerY = H - 134;
  ctx.strokeStyle = "rgba(255,255,255,0.10)";
  ctx.beginPath();
  ctx.moveTo(36, footerY);
  ctx.lineTo(W - 36, footerY);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#F97316";
  ctx.font = "900 11px system-ui, sans-serif";
  ctx.fillText(`CATEGORÍA: ${match.categoria.toUpperCase()} (${match.rama.toUpperCase()})`, 36, footerY + 26);
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "700 11px system-ui, sans-serif";
  ctx.fillText(`Sede: ${match.sede || "Sin sede"}`, 36, footerY + 46);
  const fechaTxt = match.fechaProgramada ? fechaDiaMesArg(match.fechaProgramada) : "Fecha oficial";
  ctx.fillStyle = "#64748B";
  ctx.font = "600 10px system-ui, sans-serif";
  ctx.fillText(`Emitido por Plataforma FVF · ${fechaTxt}`, 36, footerY + 66);

  // Caja autoridades
  const authX = W - 266;
  ctx.fillStyle = "rgba(0,0,0,0.42)";
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  dibujarRectRedondeado(ctx, authX, footerY + 12, 230, 88, 12);
  ctx.fill();
  ctx.stroke();

  let ay = footerY + 34;
  const dibujarAut = (label: string, val: string) => {
    ctx.textAlign = "left";
    ctx.fillStyle = "#64748B";
    ctx.font = "800 9px system-ui, sans-serif";
    ctx.fillText(label, authX + 12, ay);
    ctx.textAlign = "right";
    ctx.fillStyle = "#E2E8F0";
    ctx.font = "700 10px system-ui, sans-serif";
    ctx.fillText(textoTruncado(ctx, val, 132), authX + 218, ay);
    ay += 22;
  };
  dibujarAut("1° ÁRBITRO", match.firstRefereeName);
  if (match.secondRefereeName) dibujarAut("2° ÁRBITRO", match.secondRefereeName);
  if (match.scorerName) dibujarAut("PLANILLERO/A", match.scorerName);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.9);
  });
}

export function useMatchShare(_props?: UseMatchShareProps) {
  const [isSharing, setIsSharing] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  const generateShareText = (match: DetalleResultadoCompartible): string => {
    const setsTxt = match.setScores.length > 0 ? match.setScores.join(" · ") : "Sin parciales";
    const autoridades: string[] = [];
    if (match.firstRefereeName && match.firstRefereeName !== "Sin designar") {
      autoridades.push(`1° Árbitro: ${match.firstRefereeName}`);
    }
    if (match.secondRefereeName) autoridades.push(`2° Árbitro: ${match.secondRefereeName}`);
    if (match.scorerName) autoridades.push(`Planillero/a: ${match.scorerName}`);

    const destacadosTxt =
      match.destacados.length > 0
        ? `\n★ Destacados: ${match.destacados
            .slice(0, 4)
            .map((d) => `#${d.numero} ${d.nombre} (${d.equipoNombre})`)
            .join(" | ")}`
        : "";

    return [
      "🏐 Resultado Oficial FVF",
      `${match.homeNombre} ${match.homeScore} - ${match.awayScore} ${match.awayNombre}`,
      `${match.torneo} · ${match.categoria} (${match.rama})`,
      `Sets: ${setsTxt}`,
      destacadosTxt.trim(),
      autoridades.length > 0 ? `Autoridades: ${autoridades.join(" · ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  };

  const shareMatch = async (match: DetalleResultadoCompartible) => {
    setIsSharing(true);
    setFeedback(null);
    const restoreProxy = setupColorCompatibilityProxy();

    const shareText = generateShareText(match);
    const slugHome = match.homeNombre.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const slugAway = match.awayNombre.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const filename = `resultado-fvf-${slugHome}-vs-${slugAway}.jpg`;

    let blob: Blob | null = null;
    try {
      blob = await renderizarPlacaDeportivaBlob(match);
      if (!blob) throw new Error("No se pudo generar la placa deportiva.");

      const file = new File([blob], filename, { type: "image/jpeg" });
      const canShareFiles =
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] });

      if (canShareFiles && typeof navigator.share === "function") {
        await navigator.share({
          title: "Resultado Oficial FVF",
          text: shareText,
          files: [file],
        });
        setFeedback({ tipo: "ok", texto: "¡Placa compartida con éxito!" });
      } else {
        throw new Error("Web Share API de archivos no disponible");
      }
    } catch {
      // Plan B: descarga directa + copia de resumen al portapapeles
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
      const copied = await copyToClipboard(shareText);
      setFeedback({
        tipo: "ok",
        texto: copied
          ? "Placa descargada y resumen copiado al portapapeles."
          : "Placa deportiva descargada en tu dispositivo.",
      });
    } finally {
      restoreProxy();
      setIsSharing(false);
    }
  };

  return { shareMatch, isSharing, feedback };
}
