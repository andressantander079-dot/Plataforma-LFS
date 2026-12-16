"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Download, FileText, Loader2, Printer } from "lucide-react";
import {
  construirNombreArchivoActa,
  type DatosActaOficialA4,
} from "./types";
import { generarYDescargarPdfActaA4 } from "./generadorPdfActaA4";
import { setupColorCompatibilityProxy } from "@/lib/utils/colorCompatibilityProxy";

interface BotonesExportarActaA4Props {
  acta: DatosActaOficialA4;
  qrContainerId?: string;
}

/**
 * Extrae el QR renderizado en el DOM (`<canvas>` o `<svg>` de `QrValidacion`)
 * como Data URL PNG para incrustarlo con nitidez dentro del PDF A4 descargable.
 */
async function extraerQrDataUrlDesdeDom(containerId: string): Promise<string | null> {
  if (typeof document === "undefined") return null;
  const cont = document.getElementById(containerId);
  if (!cont) return null;

  const canvas = cont.querySelector("canvas");
  if (canvas) {
    try {
      return canvas.toDataURL("image/png");
    } catch {
      return null;
    }
  }

  const svg = cont.querySelector("svg");
  if (!svg) return null;

  try {
    const clone = svg.cloneNode(true) as SVGSVGElement;
    // Quitar imágenes externas dentro del SVG si pudieran contaminar el canvas
    const imgs = clone.querySelectorAll("image");
    imgs.forEach((im) => {
      const href = im.getAttribute("href") ?? im.getAttribute("xlink:href") ?? "";
      if (/^https?:\/\//i.test(href)) {
        im.remove();
      }
    });
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(clone);
    const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    return await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const out = document.createElement("canvas");
          out.width = 240;
          out.height = 240;
          const ctx = out.getContext("2d");
          if (ctx) {
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, 240, 240);
            ctx.drawImage(img, 0, 0, 240, 240);
            resolve(out.toDataURL("image/png"));
          } else {
            resolve(null);
          }
        } catch {
          resolve(null);
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  } catch {
    return null;
  }
}

/**
 * Barra superior de acciones de exportación de la Planilla Oficial A4.
 * Oculta automáticamente al imprimir (`print:hidden`).
 */
export function BotonesExportarActaA4({
  acta,
  qrContainerId = "acta-fvf-qr-validacion",
}: BotonesExportarActaA4Props) {
  const [descargandoPdf, setDescargandoPdf] = useState(false);
  const [pdfExito, setPdfExito] = useState(false);
  const [errorPdf, setErrorPdf] = useState<string | null>(null);

  const manejarImprimirA4 = () => {
    const tituloOriginal = document.title;
    const tituloLimpio = construirNombreArchivoActa(
      acta.equipoLocal.nombre,
      acta.equipoVisitante.nombre
    );
    document.title = tituloLimpio;

    const restaurar = () => {
      document.title = tituloOriginal;
      window.removeEventListener("afterprint", restaurar);
    };
    window.addEventListener("afterprint", restaurar);
    window.print();
    window.setTimeout(restaurar, 2500);
  };

  const manejarDescargarPdf = async () => {
    if (descargandoPdf) return;
    setErrorPdf(null);
    setPdfExito(false);
    setDescargandoPdf(true);

    const restaurarColores = setupColorCompatibilityProxy();
    try {
      const qrDataUrl = await extraerQrDataUrlDesdeDom(qrContainerId);
      await generarYDescargarPdfActaA4(acta, qrDataUrl);
      setPdfExito(true);
      window.setTimeout(() => setPdfExito(false), 3000);
    } catch (err) {
      setErrorPdf(
        err instanceof Error
          ? err.message
          : "No se pudo generar el PDF. Podés usar Imprimir A4 → Guardar como PDF."
      );
    } finally {
      restaurarColores();
      setDescargandoPdf(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md shadow-xs print:hidden">
      <div className="max-w-[224mm] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={acta.urlVolver}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 px-3.5 py-2 text-xs font-semibold text-[#1A2A44] transition-colors shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
            <span>Volver a la planilla</span>
          </Link>

          <div className="hidden md:flex items-center gap-2 pl-2 border-l border-slate-200">
            <FileText className="w-4 h-4 text-[#F97316] shrink-0" />
            <div className="leading-tight">
              <p className="text-xs font-bold text-[#1A2A44]">
                Planilla Oficial FVF · A4 Vertical
              </p>
              <p className="text-[11px] text-slate-500 font-mono">
                {acta.codigoActa} · 210 × 297 mm
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 ml-auto">
          <button
            type="button"
            onClick={manejarImprimirA4}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 hover:border-[#1A2A44]/40 text-[#1A2A44] font-semibold text-xs sm:text-sm px-4 py-2.5 transition-all shadow-2xs cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#1A2A44]" />
            <span>Imprimir A4</span>
          </button>

          <button
            type="button"
            onClick={manejarDescargarPdf}
            disabled={descargandoPdf}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1A2A44] hover:bg-[#243758] disabled:opacity-70 text-white font-semibold text-xs sm:text-sm px-4 py-2.5 transition-all shadow-sm cursor-pointer disabled:cursor-wait"
          >
            {descargandoPdf ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" />
                <span>Generando PDF…</span>
              </>
            ) : pdfExito ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span>PDF descargado</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-[#F97316]" />
                <span>Descargar en PDF</span>
              </>
            )}
          </button>
        </div>
      </div>

      {errorPdf && (
        <div className="max-w-[224mm] mx-auto px-4 sm:px-6 pb-2.5">
          <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
            {errorPdf}
          </p>
        </div>
      )}
    </header>
  );
}
