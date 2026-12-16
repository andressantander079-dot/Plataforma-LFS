"use client";

import { useState, useTransition } from "react";
import { Send, CheckCircle2, Loader2, AlertCircle, Info } from "lucide-react";
import { enviarDatosPase } from "@/lib/actions/pases.actions";
import type { EnvioDatosPaseInfo } from "@/lib/core/rules/tramitesRules";
import { fechaCompletaConAnioArg } from "@/lib/core/rules/mensajeriaRules";

interface BotonEnviarDatosPaseProps {
  transferId: string;
  cantidadDocumentos: number;
  envioActual: EnvioDatosPaseInfo | null;
  nombreOtroClub: string;
  esTerminal: boolean;
}

/**
 * Botón explícito "Enviar" en el detalle del pase para el club.
 * Confirma que los datos y documentos están cargados correctamente y notifica
 * automáticamente al club contraparte (destino/origen) y a Administración.
 */
export function BotonEnviarDatosPase({
  transferId,
  cantidadDocumentos,
  envioActual,
  nombreOtroClub,
  esTerminal,
}: BotonEnviarDatosPaseProps) {
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  const sinDocumentos = cantidadDocumentos === 0;
  const yaEnviado = Boolean(envioActual);

  const manejarEnvio = () => {
    setError(null);
    setExito(null);
    startTransition(async () => {
      const res = await enviarDatosPase(transferId, nota);
      if (res.error) {
        setError(res.error);
      } else {
        setNota("");
        setExito(
          `Datos enviados correctamente. Se notificó a ${nombreOtroClub} y a Administración.`
        );
      }
    });
  };

  return (
    <div className="mt-3 pt-4 border-t border-slate-100 flex flex-col gap-3">
      {envioActual && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-emerald-900">
              Datos y documentos enviados por {envioActual.clubNombre}
            </p>
            <p className="text-[11px] text-emerald-800 mt-0.5">
              Confirmado el {fechaCompletaConAnioArg(envioActual.at)} hs (
              {envioActual.cantidadDocumentos}{" "}
              {envioActual.cantidadDocumentos === 1 ? "archivo" : "archivos"}). Tanto el club
              contraparte como Administración ya fueron notificados.
            </p>
            {envioActual.nota && (
              <p className="text-[11px] text-emerald-900/90 italic mt-1">
                “{envioActual.nota}”
              </p>
            )}
          </div>
        </div>
      )}

      {!esTerminal && (
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-1">
            <label
              htmlFor={`nota-envio-pase-${transferId}`}
              className="text-[11px] font-bold text-slate-600"
            >
              Aclaración opcional para {nombreOtroClub} y Administración
            </label>
            <input
              id={`nota-envio-pase-${transferId}`}
              type="text"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={400}
              disabled={pendiente || sinDocumentos}
              placeholder="Ej: Adjuntamos carta de liberación y DNI completos."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#F97316] focus:bg-white transition disabled:opacity-60"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              {sinDocumentos
                ? "Subí al menos un documento arriba para habilitar el botón de envío."
                : yaEnviado
                  ? "Si sumaste nuevos archivos, podés reenviar una actualización."
                  : `Al pulsar Enviar se avisa a ${nombreOtroClub} y a Administración que los datos están cargados.`}
            </p>

            <button
              type="button"
              onClick={manejarEnvio}
              disabled={pendiente || sinDocumentos}
              title={
                sinDocumentos
                  ? "Subí al menos un documento del pase para poder enviarlo"
                  : `Confirmar la carga y notificar a ${nombreOtroClub} y a Administración`
              }
              className="px-4 py-2.5 rounded-xl bg-[#F97316] text-white text-xs font-black tracking-wide hover:bg-[#ea6a0f] active:scale-[0.99] transition shadow-sm shadow-orange-500/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shrink-0 cursor-pointer"
            >
              {pendiente ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Enviando…
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  {yaEnviado ? "Reenviar actualización" : "Enviar"}
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {exito && (
        <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {exito}
        </p>
      )}

      {error && (
        <p className="text-xs font-semibold text-red-600 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </p>
      )}
    </div>
  );
}
