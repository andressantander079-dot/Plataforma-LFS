"use client";

import { useState } from "react";
import { FileSpreadsheet, Loader2 } from "lucide-react";

export interface ColumnaExcel {
  titulo: string;
  ancho?: number;
}

/**
 * Descarga un archivo Excel (.xlsx) real usando write-excel-file/browser v4
 * (listo para el contador, con encabezados institucionales FVF #1A2A44).
 */
export function BotonExportarExcel({
  nombreArchivo,
  etiqueta = "Exportar Excel (.xlsx)",
  columnas,
  filas,
}: {
  nombreArchivo: string;
  etiqueta?: string;
  columnas: ColumnaExcel[];
  filas: (string | number)[][];
}) {
  const [exportando, setExportando] = useState(false);

  const exportar = async () => {
    setExportando(true);
    try {
      const { default: writeXlsxFile } = await import("write-excel-file/browser");

      const headerRow = columnas.map((c) => ({
        value: c.titulo,
        fontWeight: "bold" as const,
        backgroundColor: "#1A2A44",
        textColor: "#FFFFFF",
      }));

      const dataRows = filas.map((fila) =>
        fila.map((celda) =>
          typeof celda === "number"
            ? { type: Number, value: celda, format: "#,##0.00" }
            : { type: String, value: String(celda ?? "") }
        )
      );

      const archivo = nombreArchivo.endsWith(".xlsx") ? nombreArchivo : `${nombreArchivo}.xlsx`;

      await writeXlsxFile(
        [
          {
            sheet: "Tesoreria FVF",
            columns: columnas.map((c) => ({ width: c.ancho ?? 20 })),
            data: [headerRow, ...dataRows],
          },
        ],
        { fontFamily: "Arial", fontSize: 11 }
      ).toFile(archivo);
    } finally {
      setExportando(false);
    }
  };

  return (
    <button
      type="button"
      onClick={exportar}
      disabled={exportando}
      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black transition shadow-xs disabled:opacity-50 cursor-pointer"
    >
      {exportando ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <FileSpreadsheet className="w-3.5 h-3.5" />
      )}
      {etiqueta}
    </button>
  );
}
