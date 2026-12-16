"use client";

import { useEffect, useRef, useState } from "react";
import { Link2, Check, ExternalLink } from "lucide-react";

interface LinkFirmaProps {
  token: string;
  mostrarRuta?: boolean;
}

/**
 * Link de firma digital del jugador: permite copiar la URL completa (para enviar
 * por WhatsApp/correo) y abrirla en una pestaña nueva.
 * Nunca lee `window.location.origin` durante el render SSR para evitar hydration mismatch.
 */
export function LinkFirma({ token, mostrarRuta = false }: LinkFirmaProps) {
  const [copiado, setCopiado] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const tokenLimpio = token.trim();
  const rutaRelativa = `/firmar-pase/${tokenLimpio}`;

  async function copiarLink() {
    const urlCompleta = `${window.location.origin}${rutaRelativa}`;
    try {
      await navigator.clipboard.writeText(urlCompleta);
      setCopiado(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiado(false), 2500);
    } catch {
      window.prompt("Copiá el link de firma:", urlCompleta);
    }
  }

  return (
    <div className={mostrarRuta ? "flex flex-col gap-2 w-full" : "inline-flex flex-wrap items-center gap-1.5"}>
      {mostrarRuta && (
        <a
          href={rutaRelativa}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-lg border border-purple-200 bg-white px-3 py-2 font-mono text-[11px] text-purple-800 hover:text-purple-950 hover:border-purple-300 underline decoration-purple-300 underline-offset-2 break-all transition"
        >
          {rutaRelativa}
        </a>
      )}
      <div className="inline-flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={copiarLink}
          className={`text-[11px] font-bold px-3 py-1.5 rounded-lg border transition inline-flex items-center gap-1.5 cursor-pointer ${
            copiado
              ? "border-emerald-300 bg-emerald-50 text-emerald-700"
              : "border-purple-300 bg-white text-purple-700 hover:bg-purple-50"
          }`}
        >
          {copiado ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Link2 className="w-3.5 h-3.5 shrink-0" />}
          {copiado ? "¡Link copiado!" : "Copiar link de firma"}
        </button>
        <a
          href={rutaRelativa}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-purple-600 text-white hover:bg-purple-700 transition inline-flex items-center gap-1.5"
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          Abrir firma
        </a>
      </div>
    </div>
  );
}
