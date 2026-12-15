"use client";

import { useState } from "react";
import { motion } from "motion/react";
import {
  Trophy,
  Shield,
  Zap,
  Flame,
  AlertOctagon,
  Lock,
  Users,
  BarChart3,
} from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import { Tarjeta3DTilt } from "@/components/home/Tarjeta3DTilt";
import type {
  EstadisticaJugadorPartido,
  EstadisticasPartidoCompletas,
  ResumenLideresPartido,
  SetVoley,
} from "@/lib/core/rules/voleyRules";

interface EstadisticasPartidoVoleyProps {
  partido: {
    torneo: string;
    categoria: string;
    localNombre: string;
    visitanteNombre: string;
    homeTeamId: string;
    awayTeamId: string;
    setsLocal: number;
    setsVisitante: number;
    sets: SetVoley[];
  };
  estadisticas: EstadisticasPartidoCompletas;
  /** Qué lado corresponde al club logueado ("home" | "away") o null si es admin/público */
  miLado: "home" | "away" | null;
  esAdmin?: boolean;
}

type PestanaVista = "partido" | "mi_equipo" | "rival";

interface TarjetaPosterProps {
  etiqueta: string;
  subtitulo: string;
  tooltipDetalle: string;
  valor: number;
  unidad: string;
  jugador: EstadisticaJugadorPartido | null;
  acento: "orange" | "blue" | "emerald" | "amber" | "rose";
  privado?: boolean;
  icono: typeof Trophy;
}

const ACENTO_STYLES = {
  orange: {
    gradiente: "from-[#0E192D] via-[#1A2A44] to-[#2B1810]",
    borde: "border-[#F97316]/70",
    pill: "bg-[#F97316] text-white",
    numero: "text-[#F97316]",
    halo: "bg-[#F97316]/25",
    franja: "#F97316",
  },
  blue: {
    gradiente: "from-[#0B1628] via-[#1A2A44] to-[#0D2240]",
    borde: "border-sky-400/60",
    pill: "bg-sky-500 text-white",
    numero: "text-sky-300",
    halo: "bg-sky-400/20",
    franja: "#38BDF8",
  },
  emerald: {
    gradiente: "from-[#0B1A26] via-[#1A2A44] to-[#0C2B27]",
    borde: "border-emerald-400/60",
    pill: "bg-emerald-500 text-white",
    numero: "text-emerald-300",
    halo: "bg-emerald-400/20",
    franja: "#10B981",
  },
  amber: {
    gradiente: "from-[#121D33] via-[#1A2A44] to-[#2B1F0F]",
    borde: "border-amber-400/60",
    pill: "bg-amber-400 text-[#1A2A44]",
    numero: "text-amber-300",
    halo: "bg-amber-400/20",
    franja: "#FBBF24",
  },
  rose: {
    gradiente: "from-[#181229] via-[#1A2A44] to-[#2E101E]",
    borde: "border-rose-400/70",
    pill: "bg-rose-600 text-white",
    numero: "text-rose-300",
    halo: "bg-rose-500/25",
    franja: "#F43F5E",
  },
};

/**
 * TARJETA DEPORTIVA ESTILO PÓSTER — FVF
 * Inspirada en gráfica editorial deportiva profesional: franjas diagonales superior/inferior,
 * motivos geométricos sutiles, dorsal en marca de agua, foto real del jugador con halo luminoso
 * y métrica de alto impacto (#1A2A44 / #F97316).
 */
function TarjetaPosterJugador({
  etiqueta,
  subtitulo,
  tooltipDetalle,
  valor,
  unidad,
  jugador,
  acento,
  privado = false,
  icono: Icono,
}: TarjetaPosterProps) {
  const s = ACENTO_STYLES[acento];
  const [imgFallida, setImgFallida] = useState(false);

  const srcFoto = !imgFallida && jugador?.fotoUrl ? jugador.fotoUrl : "/logo-fvf.png";

  return (
    <Tarjeta3DTilt intensidad={8} className="rounded-3xl">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className={`group relative rounded-3xl overflow-hidden bg-gradient-to-br ${s.gradiente} border-2 ${s.borde} shadow-2xl text-white flex flex-col justify-between min-h-[340px]`}
      >
      {/* Franja superior geométrica estilo póster deportivo */}
      <div
        className="h-2.5 w-full shrink-0"
        style={{
          backgroundImage: `repeating-linear-gradient(135deg, ${s.franja} 0px, ${s.franja} 10px, #1A2A44 10px, #1A2A44 20px)`,
        }}
      />

      {/* Decoración gráfica de póster: halos + ondas + cruces × × × + dorsal marca de agua */}
      <div
        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-14 w-44 h-44 rounded-full ${s.halo} blur-3xl`}
      />
      <div className="pointer-events-none absolute right-3 top-14 flex flex-col gap-1 text-white/15 font-black text-base leading-none select-none">
        <span>×</span>
        <span>×</span>
        <span>×</span>
      </div>
      <div className="pointer-events-none absolute left-3 bottom-20 flex flex-col gap-1 text-[#F97316]/25 text-[10px] leading-none select-none">
        <span>▲</span>
        <span>▲</span>
        <span>▲</span>
      </div>
      {jugador?.numero !== null && jugador?.numero !== undefined && (
        <span className="pointer-events-none absolute -left-2 top-12 font-mono font-black text-[76px] leading-none text-white/[0.06] select-none">
          {jugador.numero}
        </span>
      )}

      {/* Encabezado de categoría */}
      <div className="px-4 pt-3.5 flex items-center justify-between gap-2 relative z-10">
        <TooltipFvf texto={etiqueta} detalle={tooltipDetalle} posicion="bottom">
          <span
            className={`inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full shadow-md ${s.pill}`}
          >
            <Icono className="w-3 h-3" /> {etiqueta}
          </span>
        </TooltipFvf>

        {privado ? (
          <TooltipFvf
            texto="Dato privado de tu club"
            detalle="El equipo contrario NO puede ver esta tarjeta ni los errores individuales de tu plantel"
            posicion="left"
          >
            <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase bg-rose-500/25 text-rose-100 border border-rose-400/50 px-2 py-0.5 rounded-full">
              <Lock className="w-2.5 h-2.5" /> Privado
            </span>
          </TooltipFvf>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src="/logo-fvf.png"
            alt="FVF"
            className="w-6 h-6 rounded-full object-contain opacity-80 bg-white/10 p-0.5"
          />
        )}
      </div>

      {/* Foto protagonista estilo póster vertical */}
      <div className="px-4 pt-3 pb-1 flex flex-col items-center text-center relative z-10 flex-1 justify-center">
        {jugador ? (
          <>
            <div className="relative">
              <div
                className={`absolute -inset-1 rounded-2xl ${s.halo} blur-md opacity-80 group-hover:opacity-100 transition`}
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={srcFoto}
                alt={jugador.nombre}
                onError={() => setImgFallida(true)}
                className={`relative w-32 h-36 rounded-2xl border-2 border-white/35 shadow-2xl bg-[#111E33] ${
                  srcFoto === "/logo-fvf.png" ? "object-contain p-4" : "object-cover object-top"
                }`}
              />
              {jugador.numero !== null && (
                <span className="absolute -bottom-2.5 -right-2.5 bg-[#F97316] text-white font-mono font-black text-sm px-2.5 py-1 rounded-xl border-2 border-[#1A2A44] shadow-lg">
                  #{jugador.numero}
                </span>
              )}
            </div>

            <div className="w-full h-px bg-gradient-to-r from-transparent via-white/30 to-transparent mt-4 mb-2" />

            <h4 className="font-serif text-lg font-black tracking-tight leading-tight line-clamp-1 uppercase">
              {jugador.nombre}
            </h4>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-slate-300 truncate max-w-full mt-0.5">
              {jugador.equipoNombre}
            </p>
          </>
        ) : (
          <div className="py-10 flex flex-col items-center gap-2 opacity-60">
            <Users className="w-11 h-11 text-slate-400" />
            <p className="text-xs font-bold text-slate-300">Sin registros en este rubro</p>
          </div>
        )}
      </div>

      {/* Pie con métrica gigante */}
      <div className="mt-2 px-4 py-3 bg-black/35 border-t border-white/10 flex items-end justify-between relative z-10">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
          {subtitulo}
        </span>
        <div className="text-right leading-none">
          <span className={`font-mono text-3xl font-black tabular-nums ${s.numero}`}>
            {jugador ? valor : 0}
          </span>
          <span className="ml-1 text-[10px] font-black uppercase text-slate-300">{unidad}</span>
        </div>
      </div>

      {/* Franja inferior geométrica estilo póster deportivo */}
      <div
        className="h-2 w-full shrink-0"
        style={{
          backgroundImage: `repeating-linear-gradient(135deg, ${s.franja} 0px, ${s.franja} 10px, #1A2A44 10px, #1A2A44 20px)`,
        }}
      />
      </motion.div>
    </Tarjeta3DTilt>
  );
}

/**
 * PANEL DE ESTADÍSTICAS DEL PARTIDO PARA CLUBES Y FEDERACIÓN (FVF)
 * - 3 pestañas: "Del partido", "De mi equipo" (ÚNICA con errores propios) y "Del equipo contrario".
 * - Tarjetas deportivas con foto de perfil real del jugador + tabla detallada.
 */
export function EstadisticasPartidoVoley({
  partido,
  estadisticas,
  miLado,
  esAdmin = false,
}: EstadisticasPartidoVoleyProps) {
  const [pestana, setPestana] = useState<PestanaVista>("partido");

  // Si es admin sin club asignado, "mi_equipo" muestra Local y "rival" muestra Visitante
  const ladoPropio: "home" | "away" = miLado ?? "home";
  const ladoRival: "home" | "away" = ladoPropio === "home" ? "away" : "home";

  const nombrePropio = ladoPropio === "home" ? partido.localNombre : partido.visitanteNombre;
  const nombreRival = ladoRival === "home" ? partido.localNombre : partido.visitanteNombre;
  const teamIdPropio = ladoPropio === "home" ? partido.homeTeamId : partido.awayTeamId;
  const teamIdRival = ladoRival === "home" ? partido.homeTeamId : partido.awayTeamId;

  const lideresActivos: ResumenLideresPartido =
    pestana === "partido"
      ? estadisticas.lideresPartido
      : pestana === "mi_equipo"
        ? ladoPropio === "home"
          ? estadisticas.lideresLocal
          : estadisticas.lideresVisitante
        : ladoRival === "home"
          ? estadisticas.lideresLocal
          : estadisticas.lideresVisitante;

  const jugadoresTabla =
    pestana === "partido"
      ? estadisticas.jugadores
      : pestana === "mi_equipo"
        ? estadisticas.jugadores.filter((j) => j.teamId === teamIdPropio)
        : estadisticas.jugadores.filter((j) => j.teamId === teamIdRival);

  // REGLA ESTRICTA: SOLO en la pestaña "De mi equipo" (y si el servidor autorizó errores)
  const mostrarErroresPrivados =
    pestana === "mi_equipo" &&
    (miLado !== null || esAdmin) &&
    jugadoresTabla.some((j) => j.erroresPropios !== null);

  return (
    <div className="flex flex-col gap-5">
      {/* Banner resumen del partido */}
      <div className="rounded-3xl bg-gradient-to-r from-[#1A2A44] via-[#22395D] to-[#1A2A44] text-white p-5 shadow-lg border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#F97316] flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5" /> Estadísticas Oficiales FVF · {partido.torneo}
          </p>
          <h2 className="font-serif text-xl font-black mt-0.5">
            {partido.localNombre} ({partido.setsLocal}) vs ({partido.setsVisitante}){" "}
            {partido.visitanteNombre}
          </h2>
          {partido.sets.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {partido.sets.map((s) => (
                <span
                  key={s.numero}
                  className="text-[11px] font-mono font-bold bg-white/10 border border-white/15 px-2.5 py-0.5 rounded-lg"
                >
                  Set {s.numero}: {s.home}-{s.away}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Selector de las 3 pestañas táctiles (44px+ en móvil) con Tooltips */}
        <div className="grid grid-cols-3 sm:flex items-center gap-1.5 bg-white/10 p-1.5 rounded-2xl border border-white/15 w-full sm:w-auto">
          <TooltipFvf
            texto="Ver líderes generales del encuentro"
            detalle="Muestra anotadores, bloqueos y saques de ambos equipos (sin errores individuales)"
            className="w-full sm:w-auto"
          >
            <button
              type="button"
              onClick={() => setPestana("partido")}
              className={`w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-black transition cursor-pointer truncate ${
                pestana === "partido"
                  ? "bg-[#F97316] text-white shadow"
                  : "text-slate-200 hover:bg-white/10"
              }`}
            >
              Del partido
            </button>
          </TooltipFvf>

          <TooltipFvf
            texto={`Estadísticas exclusivas de ${nombrePropio}`}
            detalle="ÚNICA pestaña donde podés ver qué jugador/a cometió más errores (pelota afuera)"
            className="w-full sm:w-auto"
          >
            <button
              type="button"
              onClick={() => setPestana("mi_equipo")}
              className={`w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-black transition flex items-center justify-center gap-1 cursor-pointer truncate ${
                pestana === "mi_equipo"
                  ? "bg-[#F97316] text-white shadow"
                  : "text-slate-200 hover:bg-white/10"
              }`}
            >
              {miLado && <Lock className="w-3 h-3 shrink-0" />}
              <span className="truncate">{miLado ? "Mi equipo" : nombrePropio}</span>
            </button>
          </TooltipFvf>

          <TooltipFvf
            texto={`Estadísticas ofensivas de ${nombreRival}`}
            detalle="Muestra puntos, bloqueos y aces del rival (los errores individuales son privados)"
            className="w-full sm:w-auto"
          >
            <button
              type="button"
              onClick={() => setPestana("rival")}
              className={`w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-black transition cursor-pointer truncate ${
                pestana === "rival"
                  ? "bg-[#F97316] text-white shadow"
                  : "text-slate-200 hover:bg-white/10"
              }`}
            >
              <span className="truncate">{miLado ? "Rival" : nombreRival}</span>
            </button>
          </TooltipFvf>
        </div>
      </div>

      {/* Indicador de swipe solo en celulares */}
      <div className="sm:hidden flex items-center justify-between text-[11px] font-bold text-slate-500 -mb-2 px-1">
        <span>Deslizá para ver todas las tarjetas</span>
        <span className="text-[#F97316]">Swipe →</span>
      </div>

      {/* GRILLA DE TARJETAS DEPORTIVAS ESTILO PÓSTER CON FOTO DEL JUGADOR (Carrusel snap en móvil) */}
      <div
        className={`flex sm:grid sm:grid-cols-2 ${
          mostrarErroresPrivados ? "lg:grid-cols-5" : "lg:grid-cols-4"
        } gap-4 overflow-x-auto sm:overflow-visible snap-x snap-mandatory pb-2 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0`}
      >
        <div className="w-[82vw] max-w-[300px] sm:w-auto sm:max-w-none shrink-0 snap-center">
          <TarjetaPosterJugador
            etiqueta="Máximo Anotador"
            subtitulo="Puntos totales"
            tooltipDetalle="Jugador/a con más puntos convertidos sumando saque, bloqueo, remate y jugada"
            valor={lideresActivos.maximoAnotador?.puntosTotales ?? 0}
            unidad="pts"
            jugador={lideresActivos.maximoAnotador}
            acento="orange"
            icono={Trophy}
          />
        </div>

        <div className="w-[82vw] max-w-[300px] sm:w-auto sm:max-w-none shrink-0 snap-center">
          <TarjetaPosterJugador
            etiqueta="Mejor Bloqueo"
            subtitulo="Bloqueos directos"
            tooltipDetalle="Jugador/a con mayor cantidad de puntos directos por bloqueo en la red"
            valor={lideresActivos.mejorBloqueador?.bloqueos ?? 0}
            unidad="blq"
            jugador={lideresActivos.mejorBloqueador}
            acento="blue"
            icono={Shield}
          />
        </div>

        <div className="w-[82vw] max-w-[300px] sm:w-auto sm:max-w-none shrink-0 snap-center">
          <TarjetaPosterJugador
            etiqueta="Mejor Saque"
            subtitulo="Puntos de saque / Ace"
            tooltipDetalle="Jugador/a con más puntos directos de saque (Aces) registrados en Z1"
            valor={lideresActivos.mejorSacador?.saquesAce ?? 0}
            unidad="aces"
            jugador={lideresActivos.mejorSacador}
            acento="amber"
            icono={Zap}
          />
        </div>

        <div className="w-[82vw] max-w-[300px] sm:w-auto sm:max-w-none shrink-0 snap-center">
          <TarjetaPosterJugador
            etiqueta="Mejor Remate"
            subtitulo="Puntos por remate"
            tooltipDetalle="Jugador/a con mayor cantidad de puntos convertidos por remate"
            valor={lideresActivos.mejorRematador?.remates ?? 0}
            unidad="rem"
            jugador={lideresActivos.mejorRematador}
            acento="emerald"
            icono={Flame}
          />
        </div>

        {/* TARJETA PRIVADA DE ERRORES PROPIOS: ÚNICAMENTE EN "DE MI EQUIPO" */}
        {mostrarErroresPrivados && (
          <div className="w-[82vw] max-w-[300px] sm:w-auto sm:max-w-none shrink-0 snap-center">
            <TarjetaPosterJugador
              etiqueta="Errores Propios"
              subtitulo="Pelotas afuera / error"
              tooltipDetalle="Dato confidencial de tu club: identifica qué jugador/a cometió más errores propios"
              valor={lideresActivos.masErrores?.erroresPropios ?? 0}
              unidad="err"
              jugador={lideresActivos.masErrores}
              acento="rose"
              privado={true}
              icono={AlertOctagon}
            />
          </div>
        )}
      </div>

      {/* TABLA DETALLADA DE JUGADORES */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-xs font-black uppercase tracking-wider text-[#1A2A44]">
            Desglose Individual ·{" "}
            {pestana === "partido"
              ? "Ambos equipos"
              : pestana === "mi_equipo"
                ? nombrePropio
                : nombreRival}
          </h3>
          {mostrarErroresPrivados ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full">
              <Lock className="w-3 h-3" /> Columna de errores visible únicamente para tu club
            </span>
          ) : pestana === "rival" ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full">
              <Lock className="w-3 h-3 text-[#1A2A44]" /> Errores individuales del rival protegidos por privacidad FVF
            </span>
          ) : null}
        </div>

        <div
          className="overflow-x-auto"
          role="region"
          aria-label="Tabla de estadísticas individuales por jugador"
          tabIndex={0}
        >
          <table className="min-w-[600px] w-full text-xs sm:text-sm">
            <thead>
              <tr className="text-slate-400 font-black uppercase border-b border-slate-200 bg-slate-50 text-left text-[11px]">
                <th className="py-3 px-4 sticky left-0 bg-slate-50 z-10">Jugador/a</th>
                <th className="py-3 px-2 text-center">Equipo</th>
                <th className="py-3 px-2 text-center">
                  <TooltipFvf texto="Puntos Totales" detalle="Suma de Saque/Ace + Bloqueo + Remate + De juego">
                    <span>Total Pts</span>
                  </TooltipFvf>
                </th>
                <th className="py-3 px-2 text-center">
                  <TooltipFvf texto="Saque / Ace" detalle="Puntos directos convertidos desde el saque (Z1)">
                    <span>Saque / Ace</span>
                  </TooltipFvf>
                </th>
                <th className="py-3 px-2 text-center">
                  <TooltipFvf texto="Bloqueo" detalle="Puntos directos ganados bloqueando en la red">
                    <span>Bloqueo</span>
                  </TooltipFvf>
                </th>
                <th className="py-3 px-2 text-center">
                  <TooltipFvf texto="Remate" detalle="Puntos convertidos mediante remate">
                    <span>Remate</span>
                  </TooltipFvf>
                </th>
                <th className="py-3 px-2 text-center">
                  <TooltipFvf texto="De juego" detalle="Puntos convertidos en jugada general (toque, finta, colocada)">
                    <span>De juego</span>
                  </TooltipFvf>
                </th>
                {mostrarErroresPrivados && (
                  <th className="py-3 px-3 text-center text-rose-600">
                    <TooltipFvf
                      texto="Errores propios (Privado)"
                      detalle="Pelotas afuera o errores no forzados — solo visible en De mi equipo"
                      posicion="left"
                    >
                      <span>Errores (Priv.)</span>
                    </TooltipFvf>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {jugadoresTabla.length === 0 ? (
                <tr>
                  <td
                    colSpan={mostrarErroresPrivados ? 8 : 7}
                    className="py-8 text-center text-slate-400"
                  >
                    Todavía no hay puntos individuales registrados en este partido.
                  </td>
                </tr>
              ) : (
                jugadoresTabla.map((j) => (
                  <tr key={j.playerId} className="hover:bg-slate-50/80 transition">
                    <td className="py-2.5 px-4 sticky left-0 bg-white z-10 shadow-[4px_0_8px_-6px_rgba(15,23,42,0.15)]">
                      <div className="flex items-center gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={j.fotoUrl ?? "/logo-fvf.png"}
                          alt={j.nombre}
                          className="w-9 h-9 rounded-full object-cover border border-slate-200 bg-slate-100 shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="font-bold text-[#1A2A44] block truncate">
                            {j.nombre}
                          </span>
                          {j.numero !== null && (
                            <span className="font-mono text-[10px] font-black text-[#F97316]">
                              Camiseta #{j.numero}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center text-slate-500 font-semibold">
                      {j.equipoNombre}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <span className="font-mono font-black text-sm text-[#1A2A44] bg-orange-50 border border-orange-200 px-2.5 py-0.5 rounded-lg">
                        {j.puntosTotales}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-700">
                      {j.saquesAce}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-700">
                      {j.bloqueos}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-700">
                      {j.remates}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-700">
                      {j.puntosJuego}
                    </td>
                    {mostrarErroresPrivados && (
                      <td className="py-2.5 px-3 text-center">
                        <span className="font-mono font-black text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-lg">
                          {j.erroresPropios ?? 0}
                        </span>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
