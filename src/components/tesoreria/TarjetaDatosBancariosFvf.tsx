"use client";

import { useState } from "react";
import { Landmark, Copy, Check } from "lucide-react";

interface TarjetaDatosBancariosFvfProps {
  alias: string | null;
  cbu: string | null;
  banco: string | null;
  titular: string | null;
}

/**
 * Tarjeta bancaria oficial de la FVF visible en /club/finanzas.
 * Permite al tesorero del club copiar el Alias o CBU en 1 toque sin errores.
 */
export function TarjetaDatosBancariosFvf({
  alias,
  cbu,
  banco,
  titular,
}: TarjetaDatosBancariosFvfProps) {
  const [copiado, setCopiado] = useState<"alias" | "cbu" | null>(null);

  if (!alias && !cbu) return null;

  const copiar = async (valor: string, tipo: "alias" | "cbu") => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(tipo);
      setTimeout(() => setCopiado(null), 2200);
    } catch {
      // ignorar
    }
  };

  return (
    <div className="rounded-2xl bg-gradient-to-br from-[#1A2A44] to-[#23395D] text-white p-4 sm:p-5 shadow-md border border-white/10 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-[#F97316] flex items-center justify-center shrink-0">
            <Landmark className="w-4 h-4 text-white" />
          </span>
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-[#F97316]">
              Datos para transferir a la FVF
            </p>
            <p className="text-xs sm:text-sm font-bold text-white">
              {titular || "Federación de Voleibol Fueguina"}
              {banco ? ` · ${banco}` : ""}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {alias && (
          <div className="bg-white/10 border border-white/15 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">
                Alias
              </span>
              <span className="font-mono text-sm font-black text-white truncate block">
                {alias}
              </span>
            </div>
            <button
              type="button"
              onClick={() => copiar(alias, "alias")}
              className="min-h-[38px] shrink-0 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#F97316] hover:bg-orange-500 text-xs font-black text-white transition cursor-pointer"
            >
              {copiado === "alias" ? (
                <>
                  <Check className="w-3.5 h-3.5" /> Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copiar
                </>
              )}
            </button>
          </div>
        )}

        {cbu && (
          <div className="bg-white/10 border border-white/15 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">
                CBU / CVU
              </span>
              <span className="font-mono text-xs sm:text-sm font-black text-white truncate block">
                {cbu}
              </span>
            </div>
            <button
              type="button"
              onClick={() => copiar(cbu, "cbu")}
              className="min-h-[38px] shrink-0 inline-flex items-center gap-1.5 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-black text-white transition cursor-pointer"
            >
              {copiado === "cbu" ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" /> Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copiar
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
