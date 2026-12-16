"use client";

import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import {
  Radio,
  Trophy,
  Calendar,
  ListOrdered,
  BarChart3,
  Newspaper,
  ArrowRight,
  MapPin,
  Clock,
  Award,
  Star,
  Shield,
  Zap,
  Flame,
  Users,
  Download,
  ArrowLeftRight,
  ChevronRight,
} from "lucide-react";
import { PelotaVoley3D } from "./PelotaVoley3D";
import { Tarjeta3DTilt } from "./Tarjeta3DTilt";
import { TooltipFvf } from "@/components/ui/TooltipFvf";
import { TarjetaNoticia } from "@/components/noticias/TarjetaNoticia";

const DrawerResultadoPartido = dynamic(
  () =>
    import("@/components/resultados/DrawerResultadoPartido").then(
      (m) => m.DrawerResultadoPartido
    ),
  { ssr: false }
);
import type { NoticiaPublicaUI } from "@/lib/actions/noticias.actions";
import type { DatosSeccion, PartidoEnVivoHome } from "@/components/transmision/SeccionEnVivo";
import type { DatosHomePublicoFvf, ResultadoHomeFvf } from "@/lib/actions/home.actions";
import type { EstadisticaJugadorPartido } from "@/lib/core/rules/voleyRules";

interface HomePublicoFvfProps {
  noticias: NoticiaPublicaUI[];
  datosVivo: DatosSeccion;
  datosHome: DatosHomePublicoFvf;
}

type PestanaHub = "resultados" | "envivo" | "proximos" | "posiciones";

const ORDEN_HUB: PestanaHub[] = ["envivo", "resultados", "proximos", "posiciones"];

function horaArg(iso: string | null): string {
  if (!iso) return "A confirmar";
  return new Date(iso).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Argentina/Ushuaia",
  });
}

function fechaCortaArg(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "short",
    timeZone: "America/Argentina/Ushuaia",
  }).format(new Date(iso));
}

function MiniTarjetaFiguraHome({
  etiqueta,
  valor,
  unidad,
  jugador,
  acento,
  icono: Icono,
  onClick,
}: {
  etiqueta: string;
  valor: number;
  unidad: string;
  jugador: EstadisticaJugadorPartido | null;
  acento: string;
  icono: typeof Trophy;
  onClick: () => void;
}) {
  const [imgErr, setImgErr] = useState(false);
  const src = !imgErr && jugador?.fotoUrl ? jugador.fotoUrl : "/logo-fvf.png";

  return (
    <Tarjeta3DTilt intensidad={10} className="rounded-3xl">
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#0F1B30] via-[#1A2A44] to-[#261A16] border-2 border-white/15 hover:border-[#F97316]/70 shadow-xl text-white flex flex-col justify-between min-h-[280px] transition cursor-pointer group"
      >
        <div
          className="h-2 w-full"
          style={{
            backgroundImage: `repeating-linear-gradient(135deg, ${acento} 0px, ${acento} 10px, #1A2A44 10px, #1A2A44 20px)`,
          }}
        />
        <div className="px-4 pt-3 flex items-center justify-between">
          <span
            className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full text-white shadow"
            style={{ backgroundColor: acento }}
          >
            <Icono className="w-3 h-3" /> {etiqueta}
          </span>
          {jugador?.numero !== null && jugador?.numero !== undefined && (
            <span className="font-mono text-xs font-black text-white/70">#{jugador.numero}</span>
          )}
        </div>

        <div className="px-4 py-3 flex flex-col items-center text-center">
          {jugador ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={jugador.nombre}
                onError={() => setImgErr(true)}
                className={`w-24 h-28 rounded-2xl border-2 border-white/30 shadow-2xl bg-[#111E33] group-hover:scale-105 transition ${src === "/logo-fvf.png" ? "object-contain p-3" : "object-cover object-top"
                  }`}
              />
              <h4 className="font-serif text-base font-black uppercase tracking-tight mt-3 line-clamp-1">
                {jugador.nombre}
              </h4>
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-300 truncate max-w-full">
                {jugador.equipoNombre}
              </p>
            </>
          ) : (
            <div className="py-8 opacity-60 flex flex-col items-center gap-2">
              <Users className="w-9 h-9 text-slate-400" />
              <span className="text-xs font-bold text-slate-300">Próxima fecha</span>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 bg-black/35 border-t border-white/10 flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 group-hover:text-[#F97316] transition">
            Ver partido →
          </span>
          <span className="font-mono text-2xl font-black text-[#F97316] tabular-nums">
            {jugador ? valor : 0}{" "}
            <span className="text-[10px] text-slate-300 uppercase">{unidad}</span>
          </span>
        </div>
      </button>
    </Tarjeta3DTilt>
  );
}

/**
 * HOME PÚBLICO ULTRA-PREMIUM 3D — FEDERACIÓN DE VOLEIBOL FUEGUINA (FVF)
 */
export function HomePublicoFvf({ noticias, datosVivo, datosHome }: HomePublicoFvfProps) {
  const hayEnVivo = datosVivo.enVivo.length > 0;
  const [hubTab, setHubTab] = useState<PestanaHub>(hayEnVivo ? "envivo" : "resultados");
  const [hubDir, setHubDir] = useState<number>(1);
  const [matchDrawerId, setMatchDrawerId] = useState<string | null>(null);

  const cambiarHubTab = (nueva: PestanaHub) => {
    const idxActual = ORDEN_HUB.indexOf(hubTab);
    const idxNueva = ORDEN_HUB.indexOf(nueva);
    setHubDir(idxNueva >= idxActual ? 1 : -1);
    setHubTab(nueva);
  };

  // Combinar resultados del servidor con los de datosVivo si hace falta
  const resultadosMostrar: ResultadoHomeFvf[] =
    datosHome.ultimosResultados.length > 0
      ? datosHome.ultimosResultados
      : datosVivo.ultimosResultados.map((p) => ({
        id: p.id,
        torneo: p.torneo ?? "Torneo FVF",
        categoria: p.categoria ?? "Primera",
        local: p.local,
        visitante: p.visitante,
        homeScore: p.home_score ?? 0,
        awayScore: p.away_score ?? 0,
        scheduledAt: p.scheduled_at,
        cancha: p.cancha,
        sets: [],
      }));

  const noticiasDestacadas = (() => {
    const destacada = noticias.find((n) => n.destacada);
    const resto = noticias.filter((n) => n.id !== destacada?.id);
    return (destacada ? [destacada, ...resto] : resto).slice(0, 3);
  })();

  const kpis = [
    {
      valor: datosHome.metricas.clubesActivos,
      etiqueta: "Clubes Afiliados",
      detalle: "Instituciones de Ushuaia, Tolhuin y Río Grande",
    },
    {
      valor: datosHome.metricas.jugadoresFederados,
      etiqueta: "Jugadores Federados",
      detalle: "Planteles habilitados en todas las ramas y categorías",
    },
    {
      valor: datosHome.metricas.torneosActivos,
      etiqueta: "Torneos Oficiales",
      detalle: "Competencias activas en la temporada provincial",
    },
    {
      valor: datosHome.metricas.partidosJugados,
      etiqueta: "Partidos Disputados",
      detalle: "Encuentros oficializados con planilla digital FVF",
    },
  ];

  const renderTarjetaEnVivo = (p: PartidoEnVivoHome, esVivo: boolean) => (
    <Tarjeta3DTilt key={p.id} intensidad={7} className="rounded-2xl">
      <Link
        href={`/en-vivo/${p.id}`}
        className={`block h-full rounded-2xl border-2 p-5 transition shadow-sm hover:shadow-xl ${esVivo
            ? "bg-gradient-to-br from-red-50 via-white to-orange-50/40 border-red-300"
            : "bg-white border-slate-200 hover:border-[#F97316]/60"
          }`}
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 truncate">
            {p.categoria ?? p.torneo ?? "Torneo FVF"}
          </span>
          {esVivo ? (
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase bg-red-600 text-white px-2.5 py-0.5 rounded-full shadow">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" /> EN VIVO
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">
              <Clock className="w-3.5 h-3.5 text-[#F97316]" /> {horaArg(p.scheduled_at)} hs
            </span>
          )}
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 my-2">
          <span className="font-bold text-sm text-[#1A2A44] text-right truncate">{p.local}</span>
          <span className="font-mono text-2xl font-black text-[#1A2A44] bg-slate-100 px-3 py-1 rounded-xl tabular-nums">
            {esVivo ? `${p.home_score ?? 0} - ${p.away_score ?? 0}` : "VS"}
          </span>
          <span className="font-bold text-sm text-[#1A2A44] truncate">{p.visitante}</span>
        </div>

        <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 truncate">
            <MapPin className="w-3.5 h-3.5 text-[#F97316]" /> {p.cancha ?? "Sede oficial FVF"}
          </span>
          <span className="font-black text-[#F97316] shrink-0">
            {esVivo ? "Seguir punto a punto →" : "Ver previa →"}
          </span>
        </div>
      </Link>
    </Tarjeta3DTilt>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col">
        {/* =====================================================================
          1. HERO 3D CINEMATOGRÁFICO
      ====================================================================== */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#0B1528] via-[#1A2A44] to-[#13213A] text-white">
          {/* Patrón de malla sutil + luces atmosféricas */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
              backgroundSize: "48px 48px",
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-[480px] h-[480px] rounded-full bg-[#F97316]/20 blur-[120px]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-32 -left-24 w-[420px] h-[420px] rounded-full bg-sky-500/15 blur-[120px]"
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-7 pb-10 sm:pt-10 sm:pb-12 lg:pt-14 lg:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
              {/* Columna izquierda: Storytelling + CTAs */}
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45 }}
                className="lg:col-span-7 flex flex-col gap-4 sm:gap-5 min-w-0"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {hayEnVivo ? (
                    <Link
                      href="/en-vivo"
                      className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-red-600/90 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-red-600/30 transition"
                    >
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
                      </span>
                      {datosVivo.enVivo.length}{" "}
                      {datosVivo.enVivo.length === 1 ? "partido en vivo ahora" : "partidos en vivo ahora"}
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F97316]/20 border border-[#F97316]/40 text-[#F97316] text-[10px] sm:text-[11px] font-black uppercase tracking-widest">
                      <Award className="w-3.5 h-3.5 shrink-0" /> Temporada Oficial 2026
                    </span>
                  )}
                  <span className="text-[10px] sm:text-[11px] font-bold text-slate-300 uppercase tracking-widest">
                    Ushuaia · Tolhuin · Río Grande
                  </span>
                </div>

                <h1 className="font-serif text-[clamp(2rem,7.5vw,3.5rem)] font-black tracking-tight leading-[1.06] text-balance break-words">
                  Federación de{" "}
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#F97316] via-amber-400 to-orange-300">
                    Voleibol Fueguina
                  </span>
                </h1>

                <p className="text-slate-300 text-sm sm:text-base lg:text-lg max-w-prose leading-relaxed">
                  Viví cada set del voleibol más austral del mundo. Seguí los partidos{" "}
                  <strong className="text-white">en vivo punto a punto</strong>, explorá los
                  resultados con las <strong className="text-white">figuras y fotos de cada partido</strong>,
                  posiciones oficiales y todas las novedades de Tierra del Fuego.
                </p>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
                  <TooltipFvf
                    texto="Explorar resultados y tarjetas con foto"
                    detalle="Ir al Fixture completo y abrir las estadísticas individuales de cada partido"
                    className="w-full sm:w-auto"
                  >
                    <Link
                      href="/fixture"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-5 sm:px-6 py-3 rounded-2xl bg-gradient-to-r from-[#F97316] to-orange-500 hover:from-orange-500 hover:to-[#F97316] text-white font-black text-sm shadow-xl shadow-[#F97316]/30 transition active:scale-[0.99] sm:hover:-translate-y-0.5"
                    >
                      <Calendar className="w-4 h-4 shrink-0" />
                      Fixture y Resultados
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </Link>
                  </TooltipFvf>

                  <TooltipFvf
                    texto="Ver transmisión en vivo"
                    detalle="Tanteador en tiempo real, sets y cronograma del día"
                    className="w-full sm:w-auto"
                  >
                    <Link
                      href="/en-vivo"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-5 sm:px-6 py-3 rounded-2xl bg-white/10 hover:bg-white/18 border border-white/20 text-white font-black text-sm backdrop-blur-md transition active:scale-[0.99] sm:hover:-translate-y-0.5"
                    >
                      <Radio className="w-4 h-4 text-[#F97316] shrink-0" />
                      Partidos En Vivo
                    </Link>
                  </TooltipFvf>

                  <TooltipFvf
                    texto="Tablas oficiales de posiciones"
                    detalle="Orden federativo FVF por puntos, sets y duelo directo"
                    className="hidden sm:inline-flex"
                  >
                    <Link
                      href="/posiciones"
                      className="inline-flex items-center gap-1.5 min-h-[48px] px-4 py-3 rounded-2xl text-slate-200 hover:text-[#F97316] font-bold text-sm transition"
                    >
                      <ListOrdered className="w-4 h-4" />
                      Posiciones
                    </Link>
                  </TooltipFvf>
                </div>
              </motion.div>

              {/* Columna derecha: Escena 3D interactiva WebGL */}
              <motion.div
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.55, delay: 0.08 }}
                className="lg:col-span-5"
              >
                <PelotaVoley3D />
              </motion.div>
            </div>

            {/* Barra de métricas reales de la provincia */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.16 }}
              className="mt-10 grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4"
            >
              {kpis.map((k) => (
                <TooltipFvf key={k.etiqueta} texto={k.etiqueta} detalle={k.detalle} posicion="top">
                  <div className="w-full rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 backdrop-blur-md px-4 py-3.5 transition flex flex-col">
                    <span className="font-mono text-2xl sm:text-3xl font-black text-white tabular-nums">
                      {k.valor}
                    </span>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 mt-0.5">
                      {k.etiqueta}
                    </span>
                  </div>
                </TooltipFvf>
              ))}
            </motion.div>
          </div>

          {/* Franja inferior geométrica deportiva */}
          <div
            className="h-2 w-full"
            style={{
              backgroundImage:
                "repeating-linear-gradient(135deg, #F97316 0px, #F97316 14px, #1A2A44 14px, #1A2A44 28px)",
            }}
          />
        </section>

        {/* =====================================================================
          2. CENTRO DE COMPETENCIA CON PESTAÑAS INTERNAS DESLIZABLES
      ====================================================================== */}
        <section className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 flex flex-col gap-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.22em] text-[#F97316]">
                Centro de Partidos FVF
              </p>
              <h2 className="font-serif text-3xl font-black text-[#1A2A44] mt-0.5">
                Resultados, En Vivo y Posiciones
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Tocá cualquier resultado para abrir al instante las{" "}
                <strong className="text-[#1A2A44]">tarjetas con foto de las figuras</strong> del encuentro.
              </p>
            </div>

            {/* Switcher deslizable interno: grilla 2x2 táctil en móvil (44px+) e inline en desktop */}
            <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 sm:gap-1 bg-white border border-slate-200 p-1.5 rounded-2xl shadow-sm w-full sm:w-auto">
              {(
                [
                  {
                    id: "envivo",
                    label: `En Vivo (${datosVivo.enVivo.length})`,
                    icon: Radio,
                    detalle: "Partidos jugándose en este momento",
                  },
                  {
                    id: "resultados",
                    label: "Resultados",
                    icon: Trophy,
                    detalle: "Tocá un partido para ver sus tarjetas póster con foto",
                  },
                  {
                    id: "proximos",
                    label: "Hoy",
                    icon: Clock,
                    detalle: "Encuentros programados para la jornada de hoy",
                  },
                  {
                    id: "posiciones",
                    label: "Posiciones",
                    icon: ListOrdered,
                    detalle: "Resumen de la tabla del torneo principal",
                  },
                ] as const
              ).map((t) => {
                const activo = hubTab === t.id;
                return (
                  <TooltipFvf
                    key={t.id}
                    texto={t.label}
                    detalle={t.detalle}
                    className="w-full sm:w-auto"
                  >
                    <button
                      type="button"
                      onClick={() => cambiarHubTab(t.id)}
                      className={`relative w-full sm:w-auto min-h-[44px] sm:min-h-[38px] px-3 sm:px-3.5 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${activo ? "text-white" : "text-slate-600 hover:text-[#1A2A44]"
                        }`}
                    >
                      {activo && (
                        <motion.span
                          layoutId="home-hub-tab"
                          transition={{ type: "spring", stiffness: 380, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-[#1A2A44] shadow"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-1.5">
                        <t.icon
                          className={`w-3.5 h-3.5 shrink-0 ${activo ? "text-[#F97316]" : "text-slate-400"
                            }`}
                        />
                        {t.label}
                      </span>
                    </button>
                  </TooltipFvf>
                );
              })}
            </div>
          </div>

          {/* Contenido de la pestaña con deslizamiento direccional */}
          <div className="overflow-hidden">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={hubTab}
                initial={{ opacity: 0, x: hubDir * 44 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: hubDir * -44 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                {hubTab === "resultados" && (
                  resultadosMostrar.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center shadow-xs">
                      <Trophy className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                      <p className="font-serif text-lg font-bold text-[#1A2A44]">
                        Todavía no hay resultados finalizados
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Apenas termine el primer partido, acá vas a poder entrar a ver el marcador y las tarjetas de las figuras.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {resultadosMostrar.slice(0, 6).map((r) => (
                        <Tarjeta3DTilt key={r.id} intensidad={8} className="rounded-3xl">
                          <button
                            type="button"
                            onClick={() => setMatchDrawerId(r.id)}
                            className="w-full h-full text-left bg-white hover:bg-gradient-to-br hover:from-white hover:to-orange-50/40 border border-slate-200 hover:border-[#F97316]/70 rounded-3xl p-5 shadow-sm hover:shadow-xl transition flex flex-col justify-between gap-4 cursor-pointer group"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-black uppercase tracking-widest text-[#F97316] bg-orange-50 border border-orange-200 px-2.5 py-0.5 rounded-full truncate">
                                {r.categoria} · {r.torneo}
                              </span>
                              {r.scheduledAt && (
                                <span className="text-[10px] font-bold text-slate-400 shrink-0">
                                  {fechaCortaArg(r.scheduledAt)}
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                              <span className="font-black text-sm text-[#1A2A44] text-right leading-tight line-clamp-2">
                                {r.local}
                              </span>
                              <div className="px-3.5 py-1.5 rounded-2xl bg-[#1A2A44] text-white font-mono text-xl font-black tracking-tight shadow-md tabular-nums">
                                {r.homeScore} <span className="text-[#F97316]">-</span> {r.awayScore}
                              </div>
                              <span className="font-black text-sm text-[#1A2A44] leading-tight line-clamp-2">
                                {r.visitante}
                              </span>
                            </div>

                            {r.sets.length > 0 && (
                              <div className="flex flex-wrap justify-center gap-1.5">
                                {r.sets.map((s) => (
                                  <span
                                    key={s.numero}
                                    className="text-[10px] font-mono font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md"
                                  >
                                    {s.home}-{s.away}
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                              <span className="text-[11px] text-slate-400 flex items-center gap-1 truncate">
                                <MapPin className="w-3 h-3" /> {r.cancha ?? "Sede FVF"}
                              </span>
                              <span className="inline-flex items-center gap-1 font-black text-[#F97316] group-hover:translate-x-0.5 transition shrink-0">
                                <BarChart3 className="w-3.5 h-3.5" /> Ver figuras
                              </span>
                            </div>
                          </button>
                        </Tarjeta3DTilt>
                      ))}
                    </div>
                  )
                )}

                {hubTab === "envivo" && (
                  datosVivo.enVivo.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center shadow-xs flex flex-col items-center gap-2">
                      <Radio className="w-10 h-10 text-slate-300" />
                      <p className="font-serif text-lg font-bold text-[#1A2A44]">
                        No hay partidos en juego en este instante
                      </p>
                      <p className="text-xs text-slate-500 max-w-md">
                        Cuando el árbitro inicie el próximo encuentro en la planilla digital FVF, aparecerá acá automáticamente en tiempo real.
                      </p>
                      <button
                        type="button"
                        onClick={() => cambiarHubTab("resultados")}
                        className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1A2A44] text-white text-xs font-black hover:bg-[#F97316] transition cursor-pointer"
                      >
                        Ver últimos resultados <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {datosVivo.enVivo.map((p) => renderTarjetaEnVivo(p, true))}
                    </div>
                  )
                )}

                {hubTab === "proximos" && (
                  datosVivo.proximosHoy.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center shadow-xs flex flex-col items-center gap-2">
                      <Calendar className="w-10 h-10 text-slate-300" />
                      <p className="font-serif text-lg font-bold text-[#1A2A44]">
                        Sin más partidos programados para hoy
                      </p>
                      <Link
                        href="/fixture"
                        className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F97316] text-white text-xs font-black hover:bg-orange-500 transition"
                      >
                        Ver calendario completo <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {datosVivo.proximosHoy.map((p) => renderTarjetaEnVivo(p, false))}
                    </div>
                  )
                )}

                {hubTab === "posiciones" && (
                  datosHome.tablaResumen ? (
                    <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden">
                      <div className="px-6 py-4 bg-[#1A2A44] text-white flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-black uppercase tracking-widest text-[#F97316]">
                            {datosHome.tablaResumen.categoria}
                          </p>
                          <h3 className="font-serif text-lg font-black">
                            {datosHome.tablaResumen.torneoNombre}
                          </h3>
                        </div>
                        <Link
                          href={`/posiciones?torneo=${datosHome.tablaResumen.torneoId}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F97316] hover:bg-orange-500 text-xs font-black text-white transition"
                        >
                          Tabla completa <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="min-w-full text-sm">
                          <thead>
                            <tr className="text-[11px] font-black uppercase text-slate-400 border-b border-slate-200 bg-slate-50">
                              <th className="py-3 px-4 text-left">#</th>
                              <th className="py-3 px-4 text-left">Equipo</th>
                              <th className="py-3 px-3 text-center">PJ</th>
                              <th className="py-3 px-3 text-center">PG</th>
                              <th className="py-3 px-3 text-center">PP</th>
                              <th className="py-3 px-3 text-center">DIF</th>
                              <th className="py-3 px-4 text-center text-[#1A2A44]">PTS</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {datosHome.tablaResumen.filas.map((f, i) => (
                              <tr key={f.teamId} className="hover:bg-slate-50 transition">
                                <td className="py-3 px-4 font-mono font-black text-slate-400">
                                  {i + 1}
                                </td>
                                <td className="py-3 px-4 font-bold text-[#1A2A44]">{f.nombre}</td>
                                <td className="py-3 px-3 text-center font-mono text-slate-600">
                                  {f.pj}
                                </td>
                                <td className="py-3 px-3 text-center font-mono text-emerald-600 font-bold">
                                  {f.pg}
                                </td>
                                <td className="py-3 px-3 text-center font-mono text-slate-500">
                                  {f.pp}
                                </td>
                                <td className="py-3 px-3 text-center font-mono text-slate-600">
                                  {f.dif > 0 ? `+${f.dif}` : f.dif}
                                </td>
                                <td className="py-3 px-4 text-center">
                                  <span className="font-mono font-black text-[#1A2A44] bg-orange-50 border border-orange-200 px-2.5 py-0.5 rounded-lg">
                                    {f.pts}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center text-sm text-slate-500">
                      Las tablas de posiciones aparecerán acá apenas comience el torneo.
                    </div>
                  )
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        {/* =====================================================================
          3. ESCAPARATE 3D: FIGURAS DESTACADAS CON FOTO DEL ÚLTIMO PARTIDO
      ====================================================================== */}
        {datosHome.partidoDestacado && (
          <section className="bg-gradient-to-b from-[#0E1A30] to-[#1A2A44] text-white py-14 border-y border-white/10 relative overflow-hidden">
            <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[620px] h-[260px] rounded-full bg-[#F97316]/15 blur-[110px]" />

            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col gap-7">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.22em] text-[#F97316] flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5" /> Tarjetas Oficiales del Partido
                  </p>
                  <h2 className="font-serif text-3xl font-black mt-1">
                    Figuras de la Fecha
                  </h2>
                  <p className="text-sm text-slate-300 mt-1">
                    {datosHome.partidoDestacado.localNombre} ({datosHome.partidoDestacado.setsLocal}) vs (
                    {datosHome.partidoDestacado.setsVisitante}){" "}
                    {datosHome.partidoDestacado.visitanteNombre} · {datosHome.partidoDestacado.torneo}
                  </p>
                </div>

                <TooltipFvf
                  texto="Abrir estadísticas completas del partido"
                  detalle="Desliza el panel con el desglose punto a punto y fotos"
                >
                  <button
                    type="button"
                    onClick={() => setMatchDrawerId(datosHome.partidoDestacado!.matchId)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#F97316] hover:bg-orange-500 text-white text-xs font-black shadow-lg shadow-[#F97316]/30 transition cursor-pointer"
                  >
                    <BarChart3 className="w-4 h-4" />
                    Abrir panel completo del partido
                  </button>
                </TooltipFvf>
              </div>

              <div className="sm:hidden flex items-center justify-between text-[11px] font-bold text-slate-300 -mb-3">
                <span>Deslizá lateralmente para ver las figuras</span>
                <span className="text-[#F97316]">Swipe →</span>
              </div>

              {/* Carrusel táctil con snap en celulares + grilla en tablet/desktop */}
              <div className="flex sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 overflow-x-auto sm:overflow-visible snap-x snap-mandatory pb-3 sm:pb-0 -mx-4 px-4 sm:mx-0 sm:px-0">
                <div className="w-[80vw] max-w-[290px] sm:w-auto sm:max-w-none shrink-0 snap-center">
                  <MiniTarjetaFiguraHome
                    etiqueta="Máximo Anotador"
                    valor={datosHome.partidoDestacado.lideres.maximoAnotador?.puntosTotales ?? 0}
                    unidad="pts"
                    jugador={datosHome.partidoDestacado.lideres.maximoAnotador}
                    acento="#F97316"
                    icono={Trophy}
                    onClick={() => setMatchDrawerId(datosHome.partidoDestacado!.matchId)}
                  />
                </div>
                <div className="w-[80vw] max-w-[290px] sm:w-auto sm:max-w-none shrink-0 snap-center">
                  <MiniTarjetaFiguraHome
                    etiqueta="Mejor Bloqueo"
                    valor={datosHome.partidoDestacado.lideres.mejorBloqueador?.bloqueos ?? 0}
                    unidad="blq"
                    jugador={datosHome.partidoDestacado.lideres.mejorBloqueador}
                    acento="#38BDF8"
                    icono={Shield}
                    onClick={() => setMatchDrawerId(datosHome.partidoDestacado!.matchId)}
                  />
                </div>
                <div className="w-[80vw] max-w-[290px] sm:w-auto sm:max-w-none shrink-0 snap-center">
                  <MiniTarjetaFiguraHome
                    etiqueta="Mejor Saque"
                    valor={datosHome.partidoDestacado.lideres.mejorSacador?.saquesAce ?? 0}
                    unidad="aces"
                    jugador={datosHome.partidoDestacado.lideres.mejorSacador}
                    acento="#F59E0B"
                    icono={Zap}
                    onClick={() => setMatchDrawerId(datosHome.partidoDestacado!.matchId)}
                  />
                </div>
                <div className="w-[80vw] max-w-[290px] sm:w-auto sm:max-w-none shrink-0 snap-center">
                  <MiniTarjetaFiguraHome
                    etiqueta="Mejor Remate"
                    valor={datosHome.partidoDestacado.lideres.mejorRematador?.remates ?? 0}
                    unidad="rem"
                    jugador={datosHome.partidoDestacado.lideres.mejorRematador}
                    acento="#10B981"
                    icono={Flame}
                    onClick={() => setMatchDrawerId(datosHome.partidoDestacado!.matchId)}
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        {/* =====================================================================
          4. ÚLTIMAS NOTICIAS (REVISTA DEPORTIVA CON SCROLL-REVEAL)
      ====================================================================== */}
        {noticiasDestacadas.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.4 }}
            className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 flex flex-col gap-5"
          >
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.22em] text-[#F97316] flex items-center gap-1.5">
                  <Newspaper className="w-3.5 h-3.5" /> Prensa Oficial FVF
                </p>
                <h2 className="font-serif text-3xl font-black text-[#1A2A44] mt-0.5">
                  Últimas Noticias
                </h2>
              </div>
              <Link
                href="/noticias"
                id="link-todas-noticias"
                className="inline-flex items-center gap-1.5 text-xs font-black text-[#F97316] hover:underline"
              >
                Ver todas las noticias <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {noticiasDestacadas.map((n, i) => (
                <Tarjeta3DTilt key={n.id} intensidad={5} className="rounded-2xl">
                  <TarjetaNoticia noticia={n} grande={i === 0 && n.destacada} />
                </Tarjeta3DTilt>
              ))}
            </div>
          </motion.section>
        )}

        {/* =====================================================================
          5. EXPLORÁ LA FEDERACIÓN (ACCESOS VISUALES QUE INVITAN A RECORRER)
      ====================================================================== */}
        <motion.section
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.4 }}
          className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-16 pt-4"
        >
          <div className="text-center mb-8">
            <p className="text-[11px] font-black uppercase tracking-[0.22em] text-[#F97316]">
              Recorré la plataforma
            </p>
            <h2 className="font-serif text-2xl sm:text-3xl font-black text-[#1A2A44] mt-1">
              Todo el voleibol de Tierra del Fuego en un solo lugar
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                href: "/posiciones",
                titulo: "Tablas de Posiciones",
                desc: "Ranking oficial con puntos 3-2-1-0, cociente de sets, tantos y duelo directo.",
                icon: ListOrdered,
                color: "from-[#1A2A44] to-slate-900",
              },
              {
                href: "/estadisticas",
                titulo: "Estadísticas Globales",
                desc: "Goleadoras, bloqueadores y rendimiento de la temporada en todas las ramas.",
                icon: BarChart3,
                color: "from-[#F97316] to-orange-600",
              },
              {
                href: "/transferencias",
                titulo: "Libro de Pases",
                desc: "Consultá las transferencias habilitadas entre clubes de la provincia.",
                icon: ArrowLeftRight,
                color: "from-sky-600 to-[#1A2A44]",
              },
              {
                href: "/descargas",
                titulo: "Descargas y Reglamentos",
                desc: "Fichas médicas, reglamentos oficiales FVF y circulares descargables.",
                icon: Download,
                color: "from-emerald-600 to-[#1A2A44]",
              },
            ].map((card) => (
              <Tarjeta3DTilt key={card.href} intensidad={9} className="rounded-3xl">
                <Link
                  href={card.href}
                  className="h-full bg-white border border-slate-200 hover:border-[#F97316]/60 rounded-3xl p-6 shadow-sm hover:shadow-xl transition flex flex-col justify-between gap-4 group"
                >
                  <div>
                    <div
                      className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${card.color} text-white flex items-center justify-center shadow-lg mb-4 group-hover:scale-110 transition`}
                    >
                      <card.icon className="w-6 h-6" />
                    </div>
                    <h3 className="font-serif text-lg font-black text-[#1A2A44]">{card.titulo}</h3>
                    <p className="text-xs text-slate-500 leading-relaxed mt-1.5">{card.desc}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-black text-[#F97316] group-hover:translate-x-1 transition">
                    Explorar sección <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </Link>
              </Tarjeta3DTilt>
            ))}
          </div>
        </motion.section>

        {/* PANEL DESLIZANTE DE RESULTADOS CON TARJETAS PÓSTER 3D (lazy load bajo demanda) */}
        {matchDrawerId && (
          <DrawerResultadoPartido
            matchId={matchDrawerId}
            onClose={() => setMatchDrawerId(null)}
          />
        )}
      </div>
    </MotionConfig>
  );
}
