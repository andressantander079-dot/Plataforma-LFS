"use client";

import { useRef } from "react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { Download } from "lucide-react";

interface QrValidacionProps {
  url: string;
  size?: number;
  /** Ruta opcional del escudo institucional para incrustar en el centro del QR (ej.: "/escudo-fvf.png"). */
  logoSrc?: string;
  /** Muestra un botón compacto para descargar el código QR como PNG. */
  descargable?: boolean;
  nombreArchivo?: string;
}

/**
 * QR de validación digital (qrcode.react):
 * Apunta a la planilla oficial o credencial digital, con corrección de errores nivel H,
 * soporte para escudo institucional centrado y descarga opcional en PNG.
 */
export function QrValidacion({
  url,
  size = 84,
  logoSrc = "/logo-fvf.png",
  descargable = false,
  nombreArchivo = "qr-validacion-fvf.png",
}: QrValidacionProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoSize = Math.round(size * 0.24);
  const imageSettings = logoSrc
    ? {
        src: logoSrc,
        height: logoSize,
        width: logoSize,
        excavate: true,
      }
    : undefined;

  const descargarPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = nombreArchivo.endsWith(".png") ? nombreArchivo : `${nombreArchivo}.png`;
    link.click();
  };

  return (
    <div className="inline-flex flex-col items-center gap-1.5">
      <div className="bg-white p-1.5 inline-block rounded-lg border border-slate-300">
        {descargable ? (
          <QRCodeCanvas
            ref={canvasRef}
            value={url}
            size={size}
            level="H"
            imageSettings={imageSettings}
          />
        ) : (
          <QRCodeSVG
            value={url}
            size={size}
            level="H"
            imageSettings={imageSettings}
          />
        )}
      </div>
      {descargable && (
        <button
          type="button"
          onClick={descargarPng}
          className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1A2A44] hover:text-[#F97316] transition-colors print:hidden"
        >
          <Download className="w-3 h-3" /> Descargar QR
        </button>
      )}
    </div>
  );
}
