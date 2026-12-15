"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MapPin, Radio, Trophy, Clock } from "lucide-react";
import { createLfsClient } from "@/lib/infrastructure/supabase/client";
import { obtenerSeccionEnVivo } from "@/lib/actions/planilla-en-vivo.actions";
import { BotonVerResultadoPublico } from "@/components/resultados/BotonVerResultadoPublico";

/**
 * SECCIÓN EN VIVO — Voleibol FVF
 * Tarjetas de partidos en vivo (sets, tanteador del set actual, parciales,
 * saque, categoría, cancha y árbitro), próximos de hoy y últimos resultados.
 * Se actualiza automáticamente por Realtime + polling.
 */

export interface SetResumenHome {
  numero: number;
  home: number;
  away: number;
  finalizado: boolean;
}

export interface PartidoEnVivoHome {
  id: string;
  status: string;
  live_status: string;
  scheduled_at: string | null;
  home_score: number | null;
  away_score: number | null;
  local: string;
  visitante: string;
  categoria: string | null;
  torneo: string | null;
  cancha: string | null;
  arbitro: string | null;
  set_actual?: number | null;
  puntos_local?: number | null;
  puntos_visitante?: number | null;
  formato_sets?: number | null;
  sets?: SetResumenHome[];
  color_local?: string | null;
  color_visitante?: string | null;
  saque_lado?: "home" | "away" | null;
}

export interface DatosSeccion {
  enVivo: PartidoEnVivoHome[];
  proximosHoy: PartidoEnVivoHome[];
  ultimosResultados: PartidoEnVivoHome[];
}

function horaUshuaia(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Argentina/Ushuaia",
  });
}

/** Pelota de vóley que pica (animación CSS pura). */
function PelotaQuePica() {
  return (
    <div className="relative h-24 w-24 mx-auto" aria-hidden>
      <div
        className="w-16 h-16 rounded-full mx-auto shadow-xl border-4 border-[#1A2A44] flex items-center justify-center text-3xl"
        style={{
          background:
            "radial-gradient(circle at 32px 28px, #ffffff 0%, #fef3c7 45%, #F97316 100%)",
          animation: "fvf-pelota-pica 1.1s cubic-bezier(0.5, 0, 0.5, 1) infinite alternate",
        }}
      >
        🏐
      </div>
      <div
        className="absolute bottom-0 left-1/2 -translate-x-1/2 h-2 rounded-full bg-black/30 blur-sm"
        style={{
          animation: "fvf-pelota-sombra 1.1s cubic-bezier(0.5, 0, 0.5, 1) infinite alternate",
        }}
      />
      <style jsx>{`
        @keyframes fvf-pelota-pica {
          0% {
            transform: translateY(-52px) scale(1);
          }
          92% {
            transform: translateY(6px) scale(1.02, 0.98);
          }
          100% {
            transform: translateY(8px) scale(1.06, 0.9);
          }
        }
        @keyframes fvf-pelota-sombra {
          0% {
            width: 28px;
            opacity: 0.25;
          }
          100% {
            width: 58px;
            opacity: 0.55;
          }
        }
      `}</style>
    </div>
  );
}

function TarjetaPartido({
  p,
  vivo,
  grande = false,
}: {
  p: PartidoEnVivoHome;
  vivo: boolean;
  grande?: boolean;
}) {
  const hora = horaUshuaia(p.scheduled_at);
  const tieneTanteadorSet =
    vivo &&
    typeof p.set_actual === "number" &&
    (typeof p.puntos_local === "number" || typeof p.puntos_visitante === "number");
  const setsParciales = p.sets ?? [];

  return (
    <Link
      href={`/en-vivo/${p.id}`}
      className={`flex flex-col gap-2.5 rounded-2xl border-2 ${grande ? "p-5" : "p-4"} transition-all hover:shadow-lg hover:-translate-y-0.5 ${
        vivo
          ? "border-red-300 bg-gradient-to-br from-red-50 via-white to-orange-50/40"
          : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 truncate">
          {p.categoria ?? p.torneo ?? "FVF"}
        </span>
        {vivo ? (
          <span className="inline-flex items-center gap-1.5 text-[10px] font-black text-red-600 shrink-0">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
            </span>
            EN VIVO{p.set_actual ? ` · SET ${p.set_actual}` : ""}
          </span>
        ) : (
          hora && (
            <span className="inline-flex items-center gap-1 text-[10px] font-black text-slate-400 shrink-0">
              <Clock className="w-3 h-3" /> {hora} hs
            </span>
          )
        )}
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="flex items-center justify-end gap-1.5 min-w-0">
          {vivo && p.saque_lado === "home" && (
            <span title="Al saque" className="text-xs shrink-0">
              🏐
            </span>
          )}
          <span className="font-bold text-sm text-[#1A2A44] text-right truncate">{p.local}</span>
          {p.color_local && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-300"
              style={{ backgroundColor: p.color_local }}
            />
          )}
        </div>

        <div className="flex flex-col items-center px-2">
          {tieneTanteadorSet ? (
            <>
              <span className="font-mono text-2xl font-black text-center text-[#1A2A44] tabular-nums leading-none">
                {p.puntos_local ?? 0} - {p.puntos_visitante ?? 0}
              </span>
              <span className="text-[10px] font-black uppercase tracking-wider text-[#F97316] mt-0.5 tabular-nums">
                Sets {p.home_score ?? 0}-{p.away_score ?? 0}
              </span>
            </>
          ) : (
            <span className="font-mono text-xl font-black text-center text-[#1A2A44] tabular-nums">
              {p.home_score ?? 0} - {p.away_score ?? 0}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          {p.color_visitante && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-slate-300"
              style={{ backgroundColor: p.color_visitante }}
            />
          )}
          <span className="font-bold text-sm text-[#1A2A44] truncate">{p.visitante}</span>
          {vivo && p.saque_lado === "away" && (
            <span title="Al saque" className="text-xs shrink-0">
              🏐
            </span>
          )}
        </div>
      </div>

      {setsParciales.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {setsParciales.map((s) => (
            <span
              key={s.numero}
              className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded-md border tabular-nums ${
                !s.finalizado && vivo
                  ? "bg-orange-50 border-[#F97316]/50 text-[#1A2A44]"
                  : "bg-slate-50 border-slate-200 text-slate-600"
              }`}
            >
              S{s.numero}: {s.home}-{s.away}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 min-w-0">
          {p.cancha && (
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3 text-[#F97316] shrink-0" /> {p.cancha}
            </span>
          )}
          {p.arbitro && <span className="truncate">Árbitro: {p.arbitro}</span>}
        </div>
        {vivo && (
          <span className="font-black text-[#F97316] shrink-0 text-[11px]">
            Ver en vivo →
          </span>
        )}
      </div>
    </Link>
  );
}

function useDatosSeccionVivo(datosIniciales: DatosSeccion, intervaloMs: number) {
  const [datos, setDatos] = useState<DatosSeccion>(datosIniciales);
  const cargandoRef = useRef(false);

  const refrescar = useCallback(async () => {
    if (cargandoRef.current) return;
    cargandoRef.current = true;
    try {
      const res = await obtenerSeccionEnVivo();
      if (res.data) setDatos(res.data as unknown as DatosSeccion);
    } finally {
      cargandoRef.current = false;
    }
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void refrescar();
    }, intervaloMs);

    const supabase = createLfsClient();
    const canal = supabase
      .channel(`seccion-en-vivo-${intervaloMs}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "matches" },
        () => void refrescar()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "match_sets" },
        () => void refrescar()
      )
      .subscribe();

    return () => {
      clearInterval(id);
      void supabase.removeChannel(canal);
    };
  }, [intervaloMs, refrescar]);

  return datos;
}

export function SeccionEnVivo({ datosIniciales }: { datosIniciales: DatosSeccion }) {
  const datos = useDatosSeccionVivo(
    datosIniciales,
    datosIniciales.enVivo.length > 0 ? 8_000 : 20_000
  );

  const hayAlgo =
    datos.enVivo.length > 0 || datos.proximosHoy.length > 0 || datos.ultimosResultados.length > 0;
  if (!hayAlgo) return null;

  return (
    <section className="bg-gradient-to-br from-slate-900 via-[#1A2A44] to-slate-900 rounded-2xl p-6 md:p-8 text-white border border-slate-700 shadow-xl">
      <div className="flex items-center gap-4 mb-6">
        <Link href="/en-vivo" title="Ver todos los partidos en vivo" className="shrink-0">
          <PelotaQuePica />
        </Link>
        <div>
          <h3 className="font-serif text-2xl md:text-3xl font-black flex items-center gap-2">
            <Radio className="w-6 h-6 text-red-500 animate-pulse" />
            Vóley en vivo
          </h3>
          <p className="text-slate-300 text-sm">
            Seguí los partidos punto a punto: sets, tanteador en tiempo real, saques, bloqueos y remates.
          </p>
        </div>
      </div>

      {datos.enVivo.length > 0 && (
        <div className="mb-6">
          <p className="text-[11px] font-black uppercase tracking-widest text-red-400 mb-3">
            Jugándose ahora
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {datos.enVivo.map((p) => (
              <TarjetaPartido key={p.id} p={p} vivo />
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {datos.proximosHoy.length > 0 && (
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-3">
              Hoy en las canchas
            </p>
            <div className="flex flex-col gap-2">
              {datos.proximosHoy.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-3 rounded-xl bg-white/5 border border-white/10 px-4 py-2.5"
                >
                  <span className="font-mono text-sm font-black text-[#F97316] w-14 shrink-0">
                    {horaUshuaia(p.scheduled_at) ?? "—"}
                  </span>
                  <span className="flex-1 min-w-0 text-sm font-semibold truncate">
                    {p.local} vs {p.visitante}
                  </span>
                  <span className="text-[10px] text-slate-400 truncate max-w-[35%]">{p.cancha}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {datos.ultimosResultados.length > 0 && (
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-3 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5" /> Últimos resultados
            </p>
            <div className="flex flex-col gap-2">
              {datos.ultimosResultados.map((p) => (
                <Link
                  key={p.id}
                  href={`/en-vivo/${p.id}`}
                  className="flex items-center gap-3 rounded-xl bg-white/5 border border-white/10 px-4 py-2.5 hover:bg-white/10 transition-colors"
                >
                  <span className="flex-1 min-w-0 text-sm font-semibold truncate">
                    {p.local} vs {p.visitante}
                  </span>
                  <span className="font-mono text-sm font-black tabular-nums shrink-0">
                    {p.home_score ?? 0} - {p.away_score ?? 0}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">{p.categoria}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Vista interactiva de `/en-vivo`: se actualiza automáticamente cada 5 segundos
 * y por Supabase Realtime cuando un partido arranca o suma puntos.
 */
export function ListaEnVivoInteractiva({
  datosIniciales,
}: {
  datosIniciales: DatosSeccion;
}) {
  const datos = useDatosSeccionVivo(datosIniciales, 5_000);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 flex flex-col gap-8">
      <section>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-xs font-black uppercase tracking-widest text-red-600 flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
            </span>
            Jugándose ahora ({datos.enVivo.length})
          </h2>
          <span className="text-[11px] font-semibold text-slate-400">
            Actualización en vivo automática
          </span>
        </div>

        {datos.enVivo.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-4xl mb-2">🏐</p>
            <p className="font-bold text-slate-600">Ahora mismo no hay partidos en juego.</p>
            <p className="text-sm text-slate-400">
              Cuando arranque uno, aparece acá automáticamente.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {datos.enVivo.map((p) => (
              <TarjetaPartido key={p.id} p={p} vivo grande />
            ))}
          </div>
        )}
      </section>

      {datos.proximosHoy.length > 0 && (
        <section>
          <h2 className="text-xs font-black uppercase tracking-widest text-slate-500 mb-3">
            Hoy en las canchas
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {datos.proximosHoy.map((p) => (
              <TarjetaPartido key={p.id} p={p} vivo={false} grande />
            ))}
          </div>
        </section>
      )}

      {datos.ultimosResultados.length > 0 && (
        <section>
          <h2 className="text-xs font-black uppercase tracking-widest text-slate-500 mb-3">
            Últimos resultados
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {datos.ultimosResultados.map((p) => (
              <div key={p.id} className="flex flex-col gap-2">
                <TarjetaPartido p={p} vivo={false} grande />
                <div className="flex justify-end px-1">
                  <BotonVerResultadoPublico matchId={p.id} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
