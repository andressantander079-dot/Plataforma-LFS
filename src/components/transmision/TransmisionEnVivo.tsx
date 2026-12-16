"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Award,
  ExternalLink,
  Eye,
  MapPin,
  Radio,
  RefreshCw,
  Share2,
  Star,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { createLfsClient } from "@/lib/infrastructure/supabase/client";
import {
  obtenerTransmision,
  type DatosTransmisionPublica,
  type EventoPublicoTransmision,
  type JugadorPlantelTransmision,
  type SponsorTransmision,
} from "@/lib/actions/planilla-en-vivo.actions";
import {
  sonarBeep,
  sonarGol,
  sonarSilbato,
  sonarTarjeta,
} from "@/components/transmision/sonidos";

/**
 * TRANSMISIÓN EN VIVO — Voleibol FVF (vista pública)
 * - Layout profesional de 3 columnas en escritorio (lg+):
 *   Plantel Local (sticky) | Tablero + Reacciones + Punto a Punto | Plantel Visitante (sticky)
 * - Mobile-first (< lg): Tablero + Reacciones + Punto a Punto arriba,
 *   Planteles abajo con selector rápido de 2 pestañas (Local / Visitante).
 * - Tarjeta animada del jugador con papelitos en los colores del club
 *   a ambos costados durante exactamente 1 segundo (1000ms) en cada evento nuevo.
 * - Privacidad blindada en Error rival (jamás muestra foto, nombre ni dorsal del rival).
 * - Franja de Sponsors Oficiales FVF al pie.
 */

const EMOJIS_REACCION = ["🏐", "🔥", "👏", "💥", "❤️"] as const;
const DURACION_TARJETA_MS = 1000;
const LOGO_FVF_FALLBACK = "/logo-fvf.png";

const SPONSORS_FALLBACK: SponsorTransmision[] = [
  {
    id: "fvf-oficial",
    nombre: "Federación de Voleibol Fueguina",
    logoUrl: LOGO_FVF_FALLBACK,
    webUrl: null,
    categoria: "Organización Oficial",
  },
  {
    id: "tdf-deporte",
    nombre: "Tierra del Fuego Deporte",
    logoUrl: null,
    webUrl: null,
    categoria: "Apoyo Institucional",
  },
  {
    id: "ciudades-tdf",
    nombre: "Ushuaia · Tolhuin · Río Grande",
    logoUrl: null,
    webUrl: null,
    categoria: "Sedes Provinciales",
  },
];

interface PapelitoLateral {
  id: number;
  lado: "izq" | "der";
  topPct: number;
  dx: number;
  dyPeak: number;
  dyEnd: number;
  rot: number;
  color: string;
  ancho: number;
  alto: number;
  esCirculo: boolean;
  delay: number;
}

interface TarjetaEventoActiva {
  clave: number;
  esErrorRival: boolean;
  banner: string;
  etiqueta: string;
  equipo: string;
  setTag: string;
  jugadorNombre: string | null;
  jugadorNumero: number | null;
  jugadorFotoUrl: string | null;
  colorPrimario: string;
  colorSecundario: string;
  esTarjetaDisciplinaria: boolean;
  papelitos: PapelitoLateral[];
}

interface AvisoEstado {
  clave: number;
  titulo: string;
  detalle: string;
}

interface MetaAccion {
  etiqueta: string;
  banner: string;
  icono: string;
  esPunto: boolean;
  esDestacado: boolean;
  esTarjeta: boolean;
  esTiempo: boolean;
  badgeClass: string;
}

function esErrorRival(e: EventoPublicoTransmision): boolean {
  return (
    e.tipo === "punto_error_rival" ||
    e.tipo === "error_rival" ||
    e.origenPunto === "error_rival"
  );
}

function obtenerMetaAccion(e: EventoPublicoTransmision): MetaAccion {
  if (esErrorRival(e)) {
    return {
      etiqueta: "Error rival",
      banner: "🏐 ¡PUNTO! · Error rival",
      icono: "➕",
      esPunto: true,
      esDestacado: false,
      esTarjeta: false,
      esTiempo: false,
      badgeClass: "bg-slate-500/25 text-slate-200 border-slate-400/35",
    };
  }

  if (e.tipo === "punto_saque" || e.origenPunto === "saque_ace") {
    return {
      etiqueta: "Saque / Ace",
      banner: "🏐 ¡SAQUE / ACE!",
      icono: "🏐",
      esPunto: true,
      esDestacado: true,
      esTarjeta: false,
      esTiempo: false,
      badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/35",
    };
  }

  if (e.tipo === "punto_bloqueo" || e.origenPunto === "bloqueo") {
    return {
      etiqueta: "Bloqueo",
      banner: "🧱 ¡BLOQUEO!",
      icono: "🧱",
      esPunto: true,
      esDestacado: true,
      esTarjeta: false,
      esTiempo: false,
      badgeClass: "bg-sky-500/20 text-sky-300 border-sky-400/35",
    };
  }

  if (e.tipo === "punto_remate" || e.origenPunto === "remate") {
    return {
      etiqueta: "Remate",
      banner: "🔥 ¡REMATE!",
      icono: "🔥",
      esPunto: true,
      esDestacado: true,
      esTarjeta: false,
      esTiempo: false,
      badgeClass: "bg-orange-500/20 text-orange-300 border-orange-400/35",
    };
  }

  if (e.tipo === "punto_juego" || e.origenPunto === "de_juego") {
    return {
      etiqueta: "Punto de juego",
      banner: "⚡ ¡PUNTO DE JUEGO!",
      icono: "⚡",
      esPunto: true,
      esDestacado: false,
      esTarjeta: false,
      esTiempo: false,
      badgeClass: "bg-indigo-500/20 text-indigo-200 border-indigo-400/35",
    };
  }

  switch (e.tipo) {
    case "tarjeta_amarilla":
    case "amarilla":
    case "advertencia":
      return {
        etiqueta: "Advertencia",
        banner: "🟨 ADVERTENCIA",
        icono: "🟨",
        esPunto: false,
        esDestacado: false,
        esTarjeta: true,
        esTiempo: false,
        badgeClass: "bg-amber-500/20 text-amber-300 border-amber-400/40",
      };
    case "tarjeta_roja":
    case "roja":
    case "castigo":
      return {
        etiqueta: "Castigo",
        banner: "🟥 CASTIGO",
        icono: "🟥",
        esPunto: false,
        esDestacado: false,
        esTarjeta: true,
        esTiempo: false,
        badgeClass: "bg-red-500/20 text-red-300 border-red-400/40",
      };
    case "expulsion_set":
      return {
        etiqueta: "Expulsión de set",
        banner: "🚫 EXPULSIÓN DE SET",
        icono: "🚫",
        esPunto: false,
        esDestacado: false,
        esTarjeta: true,
        esTiempo: false,
        badgeClass: "bg-rose-500/25 text-rose-200 border-rose-400/40",
      };
    case "descalificacion":
      return {
        etiqueta: "Descalificación",
        banner: "⛔ DESCALIFICACIÓN",
        icono: "⛔",
        esPunto: false,
        esDestacado: false,
        esTarjeta: true,
        esTiempo: false,
        badgeClass: "bg-red-600/30 text-red-200 border-red-400/50",
      };
    case "tiempo_pedido":
    case "tiempo_muerto":
      return {
        etiqueta: "Tiempo pedido",
        banner: "⏱️ TIEMPO PEDIDO",
        icono: "⏱️",
        esPunto: false,
        esDestacado: false,
        esTarjeta: false,
        esTiempo: true,
        badgeClass: "bg-cyan-500/20 text-cyan-200 border-cyan-400/35",
      };
    case "sustitucion":
    case "cambio":
      return {
        etiqueta: "Sustitución",
        banner: "🔁 SUSTITUCIÓN",
        icono: "🔁",
        esPunto: false,
        esDestacado: false,
        esTarjeta: false,
        esTiempo: false,
        badgeClass: "bg-violet-500/20 text-violet-200 border-violet-400/35",
      };
    case "reemplazo_libero":
      return {
        etiqueta: "Reemplazo de Líbero",
        banner: "🛡️ REEMPLAZO DE LÍBERO",
        icono: "🛡️",
        esPunto: false,
        esDestacado: false,
        esTarjeta: false,
        esTiempo: false,
        badgeClass: "bg-amber-500/20 text-amber-200 border-amber-400/35",
      };
    default:
      return {
        etiqueta: "Punto de juego",
        banner: "🏐 ¡PUNTO DE JUEGO!",
        icono: "🏐",
        esPunto: true,
        esDestacado: false,
        esTarjeta: false,
        esTiempo: false,
        badgeClass: "bg-white/10 text-slate-200 border-white/20",
      };
  }
}

function crearPapelitosLaterales(
  baseId: number,
  colorPrimario: string,
  colorSecundario: string
): PapelitoLateral[] {
  const paleta = [
    colorPrimario,
    colorSecundario,
    colorPrimario,
    colorSecundario,
    "#FFFFFF",
  ];
  const cantidadPorLado = 14; // 28 papelitos totales (14 izquierda + 14 derecha)
  const lista: PapelitoLateral[] = [];

  for (let i = 0; i < cantidadPorLado * 2; i++) {
    const lado: "izq" | "der" = i < cantidadPorLado ? "izq" : "der";
    const idxLado = i % cantidadPorLado;
    const dir = lado === "izq" ? -1 : 1;
    const spread = 56 + ((idxLado * 29) % 130) + Math.random() * 26;
    const topPct = 10 + ((idxLado * 6.2) % 80);

    lista.push({
      id: baseId + i,
      lado,
      topPct,
      dx: dir * spread,
      dyPeak: -(24 + Math.random() * 72),
      dyEnd: 52 + Math.random() * 96,
      rot: dir * (220 + Math.random() * 380),
      color: paleta[i % paleta.length],
      ancho: i % 4 === 0 ? 7 : 10,
      alto: i % 4 === 0 ? 7 : 5,
      esCirculo: i % 4 === 0,
      delay: (idxLado % 5) * 0.016,
    });
  }

  return lista;
}

function AvatarJugador({
  fotoUrl,
  nombre,
  colorPrimario,
  colorSecundario,
  size = "sm",
}: {
  fotoUrl: string | null | undefined;
  nombre: string;
  colorPrimario: string;
  colorSecundario: string;
  size?: "xs" | "sm" | "lg";
}) {
  const [fotoFallida, setFotoFallida] = useState<string | null>(null);

  const dimClass =
    size === "lg"
      ? "w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2"
      : size === "xs"
        ? "w-7 h-7 rounded-full border"
        : "w-8 h-8 rounded-full border";

  const srcFinal =
    fotoUrl && fotoFallida !== fotoUrl ? fotoUrl : LOGO_FVF_FALLBACK;
  const esFallbackLogo = srcFinal === LOGO_FVF_FALLBACK;

  return (
    <div
      className={`${dimClass} relative overflow-hidden shrink-0 flex items-center justify-center shadow`}
      style={{
        backgroundColor: `${colorPrimario}cc`,
        borderColor: colorSecundario,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={srcFinal}
        src={srcFinal}
        alt={nombre}
        onError={() => {
          if (fotoUrl) setFotoFallida(fotoUrl);
        }}
        className={
          esFallbackLogo
            ? "w-4/5 h-4/5 object-contain opacity-95"
            : "w-full h-full object-cover object-top"
        }
      />
    </div>
  );
}

function PanelPlantel({
  nombreClub,
  etiquetaLado,
  jugadores,
  colorPrimario,
  colorSecundario,
  alSaque,
}: {
  nombreClub: string;
  etiquetaLado: "Local" | "Visitante";
  jugadores: JugadorPlantelTransmision[];
  colorPrimario: string;
  colorSecundario: string;
  alSaque: boolean;
}) {
  return (
    <div className="bg-white/[0.04] border border-white/12 rounded-3xl overflow-hidden shadow-xl backdrop-blur-sm">
      <div
        className="relative px-3.5 py-3 border-b border-white/10"
        style={{
          background: `linear-gradient(135deg, ${colorPrimario}dd 0%, rgba(13, 21, 38, 0.92) 100%)`,
        }}
      >
        <span
          className="absolute inset-x-0 top-0 h-1"
          style={{ backgroundColor: colorSecundario }}
        />
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-widest text-white/80">
                {etiquetaLado}
              </span>
              {alSaque && (
                <span
                  className="inline-flex items-center gap-0.5 text-[9px] font-black uppercase px-1.5 py-0.2 rounded-full bg-[#F97316] text-white"
                  title="Al saque"
                >
                  🏐 Saque
                </span>
              )}
            </div>
            <h2 className="font-black text-sm text-white truncate leading-tight mt-0.5">
              {nombreClub}
            </h2>
          </div>
          <span
            className="shrink-0 text-[10px] font-black px-2 py-0.5 rounded-full border text-white tabular-nums"
            style={{
              backgroundColor: `${colorPrimario}aa`,
              borderColor: colorSecundario,
            }}
          >
            {jugadores.length}
          </span>
        </div>
      </div>

      <div className="p-2.5 flex flex-col gap-1.5 max-h-[calc(100vh-11rem)] overflow-y-auto">
        {jugadores.length === 0 ? (
          <p className="text-xs text-slate-400 italic text-center py-6 px-2">
            Plantel pendiente de carga en planilla.
          </p>
        ) : (
          jugadores.map((j) => (
            <div
              key={j.id}
              className="flex items-center gap-2 rounded-2xl px-2 py-1.5 bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] transition-colors min-w-0"
            >
              <AvatarJugador
                fotoUrl={j.fotoUrl}
                nombre={j.nombre}
                colorPrimario={colorPrimario}
                colorSecundario={colorSecundario}
                size="sm"
              />

              <span className="font-mono text-[11px] font-black text-slate-300 w-7 text-center shrink-0 tabular-nums">
                {j.numero != null ? `#${j.numero}` : "—"}
              </span>

              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-slate-100 truncate leading-tight">
                  {j.nombre}
                </p>
                {(j.esCapitan || j.esLibero) && (
                  <div className="flex items-center gap-1 mt-0.5">
                    {j.esCapitan && (
                      <span
                        title="Capitán"
                        className="inline-flex items-center justify-center text-[9px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-300 border border-amber-400/40 leading-tight"
                      >
                        C
                      </span>
                    )}
                    {j.esLibero && (
                      <span
                        title="Líbero"
                        className="inline-flex items-center justify-center text-[9px] font-black uppercase px-1.5 py-0.2 rounded bg-sky-400/20 text-sky-300 border border-sky-400/40 leading-tight"
                      >
                        L
                      </span>
                    )}
                  </div>
                )}
              </div>

              <span
                className={`shrink-0 font-mono text-[11px] font-black px-2 py-0.5 rounded-full tabular-nums border ${
                  j.puntos > 0
                    ? "bg-[#F97316]/25 text-orange-200 border-[#F97316]/50"
                    : "bg-white/5 text-slate-500 border-white/10"
                }`}
                title={`${j.puntos} ${j.puntos === 1 ? "punto" : "puntos"} en el partido`}
              >
                {j.puntos}p
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function TarjetaSponsor({ sponsor }: { sponsor: SponsorTransmision }) {
  const [falloLogo, setFalloLogo] = useState(false);

  const contenido = (
    <div className="flex items-center gap-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-[#F97316]/40 px-4 py-3 transition-all h-full min-w-0">
      <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center overflow-hidden shrink-0 p-1.5">
        {sponsor.logoUrl && !falloLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sponsor.logoUrl}
            alt={sponsor.nombre}
            onError={() => setFalloLogo(true)}
            className="w-full h-full object-contain"
          />
        ) : (
          <Award className="w-5 h-5 text-[#F97316]" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-bold text-xs sm:text-sm text-white truncate">
          {sponsor.nombre}
        </p>
        {sponsor.categoria && (
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate mt-0.5">
            {sponsor.categoria}
          </p>
        )}
      </div>
      {sponsor.webUrl && (
        <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      )}
    </div>
  );

  if (sponsor.webUrl) {
    return (
      <a
        href={sponsor.webUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="block min-w-0"
      >
        {contenido}
      </a>
    );
  }

  return <div className="min-w-0">{contenido}</div>;
}

export function TransmisionEnVivo({
  matchId,
  datosIniciales,
}: {
  matchId: string;
  datosIniciales: DatosTransmisionPublica;
}) {
  const [datos, setDatos] = useState<DatosTransmisionPublica>(datosIniciales);
  const [tarjetaActiva, setTarjetaActiva] = useState<TarjetaEventoActiva | null>(
    null
  );
  const [avisoEstado, setAvisoEstado] = useState<AvisoEstado | null>(null);
  const [reacciones, setReacciones] = useState<
    { id: number; emoji: string; x: number }[]
  >([]);
  const [espectadores, setEspectadores] = useState(1);
  const [mute, setMute] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [tabPlantelMovil, setTabPlantelMovil] = useState<"local" | "visitante">(
    "local"
  );

  // Inicializado con los eventos ya existentes: NO dispara animación en la carga inicial
  const eventosVistosRef = useRef<Set<string>>(
    new Set(datosIniciales.eventos.map((e) => e.id))
  );
  const faseAnteriorRef = useRef(datosIniciales.partido.liveStatus);
  const setsCerradosRef = useRef(
    datosIniciales.sets.filter((s) => s.finalizado).length
  );
  const tarjetaTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const muteRef = useRef(false);
  const refrescandoRef = useRef(false);
  const contadorReaccion = useRef(0);
  const canalRef = useRef<ReturnType<
    ReturnType<typeof createLfsClient>["channel"]
  > | null>(null);

  useEffect(() => {
    muteRef.current = mute;
  }, [mute]);

  useEffect(() => {
    return () => {
      if (tarjetaTimeoutRef.current) clearTimeout(tarjetaTimeoutRef.current);
      if (avisoTimeoutRef.current) clearTimeout(avisoTimeoutRef.current);
    };
  }, []);

  const homeTeamId = useMemo(() => {
    if (datos.partido.homeTeamId) return datos.partido.homeTeamId;
    const equiposConvocados = [...new Set(datos.convocados.map((c) => c.teamId))];
    return equiposConvocados[0] ?? null;
  }, [datos.partido.homeTeamId, datos.convocados]);

  const awayTeamId = useMemo(() => {
    if (datos.partido.awayTeamId) return datos.partido.awayTeamId;
    const equiposConvocados = [...new Set(datos.convocados.map((c) => c.teamId))];
    return equiposConvocados[1] ?? null;
  }, [datos.partido.awayTeamId, datos.convocados]);

  const colorLocal = datos.partido.colorLocal ?? "#1A2A44";
  const colorLocalSec = datos.partido.colorLocalSecundario ?? "#F97316";
  const colorVisitante = datos.partido.colorVisitante ?? "#F97316";
  const colorVisitanteSec = datos.partido.colorVisitanteSecundario ?? "#1A2A44";

  const nombreEquipoPorId = useCallback(
    (teamId: string) => {
      if (homeTeamId && teamId === homeTeamId) return datos.partido.local;
      if (awayTeamId && teamId === awayTeamId) return datos.partido.visitante;
      return "Equipo";
    },
    [homeTeamId, awayTeamId, datos.partido.local, datos.partido.visitante]
  );

  const coloresEquipoPorId = useCallback(
    (teamId: string): { primario: string; secundario: string } => {
      if (homeTeamId && teamId === homeTeamId) {
        return { primario: colorLocal, secundario: colorLocalSec };
      }
      if (awayTeamId && teamId === awayTeamId) {
        return { primario: colorVisitante, secundario: colorVisitanteSec };
      }
      return { primario: "#1A2A44", secundario: "#F97316" };
    },
    [
      homeTeamId,
      awayTeamId,
      colorLocal,
      colorLocalSec,
      colorVisitante,
      colorVisitanteSec,
    ]
  );

  const mostrarTarjetaEvento = useCallback((tarjeta: TarjetaEventoActiva) => {
    if (tarjetaTimeoutRef.current) {
      clearTimeout(tarjetaTimeoutRef.current);
    }
    setTarjetaActiva(tarjeta);
    tarjetaTimeoutRef.current = setTimeout(() => {
      setTarjetaActiva(null);
      tarjetaTimeoutRef.current = null;
    }, DURACION_TARJETA_MS);
  }, []);

  const mostrarAvisoEstado = useCallback((titulo: string, detalle: string) => {
    if (avisoTimeoutRef.current) {
      clearTimeout(avisoTimeoutRef.current);
    }
    setAvisoEstado({ clave: Date.now(), titulo, detalle });
    avisoTimeoutRef.current = setTimeout(() => {
      setAvisoEstado(null);
      avisoTimeoutRef.current = null;
    }, 3200);
  }, []);

  const procesarActualizacion = useCallback(
    (nuevaData: DatosTransmisionPublica) => {
      // 1) Detectar eventos NUEVOS en vivo -> Tarjeta animada exacta de 1000ms + papelitos en colores del club
      const nuevos: EventoPublicoTransmision[] = [];
      for (const e of nuevaData.eventos) {
        if (eventosVistosRef.current.has(e.id)) continue;
        eventosVistosRef.current.add(e.id);
        nuevos.push(e);
      }

      if (nuevos.length > 0) {
        const ultimo = nuevos[nuevos.length - 1];
        const meta = obtenerMetaAccion(ultimo);
        const equiposConv = [
          ...new Set(nuevaData.convocados.map((c) => c.teamId)),
        ];
        const hId = nuevaData.partido.homeTeamId ?? equiposConv[0] ?? null;
        const aId = nuevaData.partido.awayTeamId ?? equiposConv[1] ?? null;
        const cLocal = nuevaData.partido.colorLocal ?? "#1A2A44";
        const cLocalSec = nuevaData.partido.colorLocalSecundario ?? "#F97316";
        const cVis = nuevaData.partido.colorVisitante ?? "#F97316";
        const cVisSec = nuevaData.partido.colorVisitanteSecundario ?? "#1A2A44";

        const esLocal = Boolean(hId && ultimo.teamId === hId);
        const esVisitante = Boolean(aId && ultimo.teamId === aId);
        const equipo = esLocal
          ? nuevaData.partido.local
          : esVisitante
            ? nuevaData.partido.visitante
            : "Equipo";
        const primario = esLocal ? cLocal : esVisitante ? cVis : "#1A2A44";
        const secundario = esLocal
          ? cLocalSec
          : esVisitante
            ? cVisSec
            : "#F97316";

        const setTag = ultimo.setNumber ? `Set ${ultimo.setNumber}` : "";
        const errorRival = esErrorRival(ultimo);
        const clave = Date.now();

        mostrarTarjetaEvento({
          clave,
          esErrorRival: errorRival,
          banner: errorRival
            ? `🏐 ¡PUNTO PARA ${equipo.toUpperCase()}! · Error rival`
            : meta.banner,
          etiqueta: errorRival ? "Error rival" : meta.etiqueta,
          equipo,
          setTag,
          // Privacidad estricta: jamás revelar jugador rival en error_rival
          jugadorNombre: errorRival ? null : (ultimo.jugador ?? null),
          jugadorNumero: errorRival ? null : (ultimo.jugadorNumero ?? null),
          jugadorFotoUrl: errorRival ? null : (ultimo.jugadorFotoUrl ?? null),
          colorPrimario: primario,
          colorSecundario: secundario,
          esTarjetaDisciplinaria: meta.esTarjeta,
          papelitos: meta.esTarjeta
            ? []
            : crearPapelitosLaterales(clave, primario, secundario),
        });

        if (!muteRef.current) {
          if (meta.esTarjeta) {
            sonarTarjeta();
          } else if (meta.esTiempo) {
            sonarBeep();
          } else if (meta.esDestacado) {
            sonarGol();
          }
        }
      }

      // 2) Detectar cierre de set
      const finalizadoNuevo =
        nuevaData.partido.liveStatus === "finalizado" ||
        nuevaData.partido.estado === "jugado" ||
        nuevaData.partido.estado === "wo" ||
        nuevaData.partido.estado === "suspendido";

      const cerrados = nuevaData.sets.filter((s) => s.finalizado).length;
      if (cerrados > setsCerradosRef.current) {
        setsCerradosRef.current = cerrados;
        const ultimoCerrado = [...nuevaData.sets]
          .reverse()
          .find((s) => s.finalizado);
        if (ultimoCerrado && !finalizadoNuevo) {
          const ganadorSet =
            ultimoCerrado.home > ultimoCerrado.away
              ? nuevaData.partido.local
              : nuevaData.partido.visitante;
          mostrarAvisoEstado(
            `🏆 ¡SET ${ultimoCerrado.numero} PARA ${ganadorSet.toUpperCase()}!`,
            `Parcial ${ultimoCerrado.home} - ${ultimoCerrado.away}`
          );
          if (!muteRef.current) sonarSilbato();
        }
      }

      // 3) Detectar final del partido
      const anterior = faseAnteriorRef.current;
      const actual = nuevaData.partido.liveStatus;
      if (anterior !== actual) {
        faseAnteriorRef.current = actual;
        if (actual === "finalizado") {
          mostrarAvisoEstado(
            "🏁 ¡FINAL DEL PARTIDO!",
            `${nuevaData.partido.local} ${nuevaData.partido.setsLocal} - ${nuevaData.partido.setsVisitante} ${nuevaData.partido.visitante}`
          );
          if (!muteRef.current) sonarSilbato();
        }
      }
    },
    [mostrarAvisoEstado, mostrarTarjetaEvento]
  );

  const refrescar = useCallback(async () => {
    if (refrescandoRef.current) return;
    refrescandoRef.current = true;
    try {
      setSincronizando(true);
      const res = await obtenerTransmision(matchId);
      if (res.data) {
        procesarActualizacion(res.data);
        setDatos(res.data);
      }
    } finally {
      refrescandoRef.current = false;
      setSincronizando(false);
    }
  }, [matchId, procesarActualizacion]);

  const finalizado =
    datos.partido.liveStatus === "finalizado" ||
    datos.partido.estado === "jugado" ||
    datos.partido.estado === "wo" ||
    datos.partido.estado === "suspendido";

  // Polling de respaldo cada 3s mientras está en vivo
  useEffect(() => {
    if (finalizado) return;
    const tick = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      void refrescar();
    };
    const id = setInterval(tick, 3000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refrescar();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [finalizado, refrescar]);

  // Realtime: matches + match_sets + match_events + reacciones + presencia
  useEffect(() => {
    const supabase = createLfsClient();
    const canal = supabase
      .channel(`transmision-${matchId}`, {
        config: { presence: { key: crypto.randomUUID() } },
      })
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "match_events",
          filter: `match_id=eq.${matchId}`,
        },
        () => void refrescar()
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "match_sets",
          filter: `match_id=eq.${matchId}`,
        },
        () => void refrescar()
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "matches",
          filter: `id=eq.${matchId}`,
        },
        () => void refrescar()
      )
      .on("broadcast", { event: "reaccion" }, ({ payload }) => {
        const emoji = (payload as { emoji?: string })?.emoji;
        if (emoji) agregarReaccionFlotante(emoji);
      })
      .on("presence", { event: "sync" }, () => {
        const estado = canal.presenceState();
        setEspectadores(Math.max(1, Object.keys(estado).length));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") await canal.track({ mirando: true });
      });

    canalRef.current = canal;
    return () => {
      void supabase.removeChannel(canal);
    };
  }, [matchId, refrescar]);

  function agregarReaccionFlotante(emoji: string) {
    contadorReaccion.current += 1;
    const id = contadorReaccion.current;
    const x = 12 + Math.random() * 76;
    setReacciones((prev) => [...prev.slice(-15), { id, emoji, x }]);
    setTimeout(
      () => setReacciones((prev) => prev.filter((r) => r.id !== id)),
      3200
    );
  }

  const reaccionar = (emoji: string) => {
    agregarReaccionFlotante(emoji);
    void canalRef.current?.send({
      type: "broadcast",
      event: "reaccion",
      payload: { emoji },
    });
  };

  // Set actual y marcador de sets
  const setActivo = useMemo(() => {
    if (datos.sets.length === 0) {
      return {
        numero: datos.partido.setActual || 1,
        home: 0,
        away: 0,
        finalizado: false,
      };
    }
    return (
      datos.sets.find((s) => !s.finalizado) ?? datos.sets[datos.sets.length - 1]
    );
  }, [datos.sets, datos.partido.setActual]);

  const setsL = datos.partido.setsLocal ?? datos.partido.homeScore ?? 0;
  const setsV = datos.partido.setsVisitante ?? datos.partido.awayScore ?? 0;

  // Planteles con fallback seguro a convocados
  const plantelLocal: JugadorPlantelTransmision[] = useMemo(() => {
    if (datos.plantelLocal && datos.plantelLocal.length > 0) {
      return datos.plantelLocal;
    }
    return datos.convocados
      .filter((c) => homeTeamId && c.teamId === homeTeamId)
      .map((c) => ({
        id: c.playerId,
        nombre: c.nombre,
        numero: c.numero,
        fotoUrl: c.fotoUrl ?? null,
        esTitular: c.esTitular,
        esLibero: Boolean(c.esLibero),
        esCapitan: Boolean(c.esCapitan),
        puntos: c.puntos ?? 0,
      }));
  }, [datos.plantelLocal, datos.convocados, homeTeamId]);

  const plantelVisitante: JugadorPlantelTransmision[] = useMemo(() => {
    if (datos.plantelVisitante && datos.plantelVisitante.length > 0) {
      return datos.plantelVisitante;
    }
    return datos.convocados
      .filter((c) => awayTeamId && c.teamId === awayTeamId)
      .map((c) => ({
        id: c.playerId,
        nombre: c.nombre,
        numero: c.numero,
        fotoUrl: c.fotoUrl ?? null,
        esTitular: c.esTitular,
        esLibero: Boolean(c.esLibero),
        esCapitan: Boolean(c.esCapitan),
        puntos: c.puntos ?? 0,
      }));
  }, [datos.plantelVisitante, datos.convocados, awayTeamId]);

  const sponsors = useMemo(
    () =>
      datos.sponsors && datos.sponsors.length > 0
        ? datos.sponsors
        : SPONSORS_FALLBACK,
    [datos.sponsors]
  );

  const compartirWhatsApp = () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    const detalleMarcador = finalizado
      ? `Final: ${setsL}-${setsV} en sets`
      : `Sets ${setsL}-${setsV} · Set ${setActivo.numero}: ${setActivo.home}-${setActivo.away}`;
    const texto = `🏐 ¡Mirá el partido EN VIVO! ${datos.partido.local} vs ${datos.partido.visitante} (${detalleMarcador}) — Federación de Voleibol Fueguina`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(`${texto}\n${url}`)}`,
      "_blank"
    );
  };

  return (
    <div className="min-h-screen bg-[#0d1526] text-white relative overflow-x-clip">
      {/* OVERLAY TARJETA ANIMADA DEL JUGADOR + PAPELITOS EN COLORES DEL CLUB (EXACTAMENTE 1000ms) */}
      <div className="fixed inset-0 z-50 pointer-events-none overflow-hidden flex items-start justify-center pt-20 sm:pt-28 px-4">
        <AnimatePresence>
          {tarjetaActiva && (
            <div
              key={tarjetaActiva.clave}
              className="relative w-full max-w-sm flex items-center justify-center"
            >
              {/* Papelitos / serpentinas disparando desde los costados izquierdo y derecho de la tarjeta */}
              {tarjetaActiva.papelitos.map((p) => (
                <motion.span
                  key={p.id}
                  initial={{
                    opacity: 0,
                    x: 0,
                    y: 0,
                    scale: 0.4,
                    rotate: 0,
                  }}
                  animate={{
                    opacity: [0, 1, 1, 0],
                    x: [0, p.dx * 0.65, p.dx],
                    y: [0, p.dyPeak, p.dyEnd],
                    scale: [0.4, 1.15, 0.85],
                    rotate: p.rot,
                  }}
                  exit={{ opacity: 0 }}
                  transition={{
                    duration: 0.92,
                    delay: p.delay,
                    ease: "easeOut",
                  }}
                  className={`absolute pointer-events-none shadow-sm ${
                    p.esCirculo ? "rounded-full" : "rounded-[2px]"
                  }`}
                  style={{
                    top: `${p.topPct}%`,
                    left: p.lado === "izq" ? 0 : undefined,
                    right: p.lado === "der" ? 0 : undefined,
                    width: `${p.ancho}px`,
                    height: `${p.alto}px`,
                    backgroundColor: p.color,
                  }}
                />
              ))}

              {/* Tarjeta póster deportiva compacta */}
              <motion.div
                initial={{ opacity: 0, y: -22, scale: 0.86 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -12, scale: 0.94 }}
                transition={{
                  type: "spring",
                  stiffness: 460,
                  damping: 26,
                  mass: 0.8,
                }}
                className="relative z-10 w-full rounded-3xl border-2 overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
                style={{
                  borderColor: tarjetaActiva.esTarjetaDisciplinaria
                    ? "#f87171"
                    : tarjetaActiva.colorSecundario,
                  background: tarjetaActiva.esTarjetaDisciplinaria
                    ? "linear-gradient(135deg, #7f1d1d 0%, #1e1b2e 100%)"
                    : `linear-gradient(135deg, ${tarjetaActiva.colorPrimario}f2 0%, #0d1526f7 100%)`,
                }}
              >
                {/* Franja superior con banner de acción */}
                <div
                  className="px-4 py-2 flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: tarjetaActiva.esTarjetaDisciplinaria
                      ? "#dc2626"
                      : tarjetaActiva.colorSecundario,
                  }}
                >
                  <span className="font-black text-xs sm:text-sm tracking-wider uppercase text-white drop-shadow leading-tight">
                    {tarjetaActiva.banner}
                  </span>
                  {tarjetaActiva.setTag && (
                    <span className="text-[10px] font-black uppercase bg-black/30 text-white px-2 py-0.5 rounded-full shrink-0">
                      {tarjetaActiva.setTag}
                    </span>
                  )}
                </div>

                {/* Cuerpo de la tarjeta */}
                <div className="p-4 flex items-center gap-3.5">
                  {tarjetaActiva.esErrorRival ? (
                    <>
                      <div
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 flex items-center justify-center shrink-0 shadow-lg relative overflow-hidden"
                        style={{
                          backgroundColor: tarjetaActiva.colorPrimario,
                          borderColor: tarjetaActiva.colorSecundario,
                        }}
                      >
                        <span
                          className="absolute inset-x-0 top-0 h-2"
                          style={{
                            backgroundColor: tarjetaActiva.colorSecundario,
                          }}
                        />
                        <span className="font-black text-xl sm:text-2xl text-white drop-shadow">
                          {tarjetaActiva.equipo.slice(0, 2).toUpperCase()}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="inline-flex items-center text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-white/15 text-white/95">
                          Error rival
                        </span>
                        <p className="font-black text-lg sm:text-xl text-white leading-tight truncate mt-1">
                          {tarjetaActiva.equipo}
                        </p>
                        <p className="text-xs font-semibold text-white/75 mt-0.5">
                          Suma un punto en el marcador
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="relative shrink-0">
                        <AvatarJugador
                          fotoUrl={tarjetaActiva.jugadorFotoUrl}
                          nombre={
                            tarjetaActiva.jugadorNombre ?? tarjetaActiva.equipo
                          }
                          colorPrimario={tarjetaActiva.colorPrimario}
                          colorSecundario={tarjetaActiva.colorSecundario}
                          size="lg"
                        />
                        {tarjetaActiva.jugadorNumero != null && (
                          <span
                            className="absolute -bottom-1.5 -right-1.5 font-mono text-xs font-black px-2 py-0.5 rounded-lg border border-white/40 text-white shadow-md tabular-nums"
                            style={{
                              backgroundColor: tarjetaActiva.colorSecundario,
                            }}
                          >
                            #{tarjetaActiva.jugadorNumero}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-white/80">
                          <span
                            className="w-2 h-2 rounded-full border border-white/50 shrink-0"
                            style={{
                              backgroundColor: tarjetaActiva.colorSecundario,
                            }}
                          />
                          <span className="truncate">{tarjetaActiva.equipo}</span>
                        </span>
                        <p className="font-black text-lg sm:text-xl text-white leading-tight line-clamp-2 break-words mt-0.5">
                          {tarjetaActiva.jugadorNombre ?? tarjetaActiva.equipo}
                        </p>
                        <p className="text-xs font-bold text-white/85 mt-1">
                          {tarjetaActiva.etiqueta}
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>

      {/* BANNER SECUNDARIO PARA CIERRE DE SET / FINAL DEL PARTIDO */}
      <AnimatePresence>
        {avisoEstado && !tarjetaActiva && (
          <motion.div
            key={avisoEstado.clave}
            initial={{ opacity: 0, y: -20, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 360, damping: 26 }}
            className="fixed inset-x-0 top-16 z-40 flex justify-center px-4 pointer-events-none"
          >
            <div className="rounded-2xl px-6 py-3 shadow-2xl text-center border-2 bg-[#F97316] border-orange-300 max-w-md w-full">
              <p className="font-black text-base sm:text-xl tracking-tight text-white">
                {avisoEstado.titulo}
              </p>
              <p className="font-bold text-xs text-white/95 mt-0.5">
                {avisoEstado.detalle}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* REACCIONES FLOTANTES */}
      <AnimatePresence>
        {reacciones.map((r) => (
          <motion.span
            key={r.id}
            initial={{ opacity: 0, y: 20, scale: 0.6 }}
            animate={{ opacity: [0, 1, 1, 0], y: -180, scale: [0.6, 1.2, 1] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 2.6, ease: "easeOut" }}
            className="fixed bottom-24 text-4xl pointer-events-none z-40"
            style={{ left: `${r.x}%` }}
          >
            {r.emoji}
          </motion.span>
        ))}
      </AnimatePresence>

      {/* CONTENEDOR PRINCIPAL */}
      <div className="max-w-7xl mx-auto px-4 pt-16 pb-12 flex flex-col gap-5">
        {/* BARRA SUPERIOR: ESTADO EN VIVO, TORNEO Y CONTROLES */}
        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {!finalizado && (
                <span className="relative flex h-3 w-3 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500" />
                </span>
              )}
              <span
                className={`font-black text-xs sm:text-sm uppercase tracking-widest ${
                  finalizado ? "text-slate-300" : "text-red-400"
                }`}
              >
                {finalizado ? "Finalizado" : "En vivo"}
              </span>
              {!finalizado && (
                <button
                  type="button"
                  onClick={() => void refrescar()}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-white transition-colors ml-1 min-h-[32px] px-1.5"
                  title="Actualizar marcador ahora"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      sincronizando ? "animate-spin text-[#F97316]" : ""
                    }`}
                  />
                  <span className="hidden sm:inline">Tiempo real</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 bg-white/5 border border-white/10 px-2.5 py-1.5 rounded-full">
                <Eye className="w-3.5 h-3.5" /> {espectadores}
              </span>
              <button
                type="button"
                onClick={() => setMute((m) => !m)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                title={mute ? "Activar sonido" : "Silenciar"}
                aria-label={mute ? "Activar sonido" : "Silenciar"}
              >
                {mute ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={compartirWhatsApp}
                className="inline-flex items-center gap-1.5 rounded-full bg-green-600 hover:bg-green-700 px-3.5 py-2 text-xs font-black transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" /> WhatsApp
              </button>
            </div>
          </div>

          <div className="text-center flex flex-col gap-1">
            <p className="text-xs sm:text-sm font-bold text-slate-200">
              {datos.partido.torneo ?? "Torneo Oficial FVF"}
              {datos.partido.categoria ? ` · ${datos.partido.categoria}` : ""}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
              {datos.partido.cancha && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-[#F97316]" />{" "}
                  {datos.partido.cancha}
                </span>
              )}
              <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200">
                🏐 Voleibol FVF · Al mejor de {datos.partido.formatoSets} sets
              </span>
            </div>
          </div>
        </header>

        {/* GRILLA DE 3 COLUMNAS EN ESCRITORIO (lg+): PLANTEL LOCAL | CENTRO PROTAGONISTA | PLANTEL VISITANTE */}
        <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)_260px] gap-5 items-start">
          {/* COLUMNA IZQUIERDA (lg+): PLANTEL LOCAL STICKY */}
          <aside className="hidden lg:block lg:sticky lg:top-6 min-w-0">
            <PanelPlantel
              nombreClub={datos.partido.local}
              etiquetaLado="Local"
              jugadores={plantelLocal}
              colorPrimario={colorLocal}
              colorSecundario={colorLocalSec}
              alSaque={!finalizado && datos.partido.saqueLado === "home"}
            />
          </aside>

          {/* COLUMNA CENTRAL PROTAGONISTA: TABLERO + REACCIONES + PUNTO A PUNTO */}
          <main className="min-w-0 flex flex-col gap-5">
            {/* TABLERO GIGANTE DE VOLEIBOL FVF (SIN RELOJ DE FÚTSAL) */}
            <section className="bg-gradient-to-b from-white/[0.09] to-white/[0.03] border border-white/15 rounded-3xl p-4 sm:p-6 backdrop-blur shadow-2xl">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
                {/* LOCAL */}
                <div className="flex flex-col items-center gap-2 min-w-0">
                  <div
                    className="relative w-12 h-12 sm:w-16 sm:h-16 rounded-2xl shadow-lg border-2 overflow-hidden flex items-center justify-center"
                    style={{
                      backgroundColor: colorLocal,
                      borderColor: colorLocalSec,
                    }}
                  >
                    <span
                      className="absolute inset-x-0 top-0 h-2.5"
                      style={{ backgroundColor: colorLocalSec }}
                    />
                    <span className="font-black text-base sm:text-xl text-white drop-shadow">
                      {datos.partido.local.slice(0, 2).toUpperCase()}
                    </span>
                  </div>
                  <span className="font-black text-xs sm:text-sm text-center leading-tight line-clamp-2 break-words w-full">
                    {datos.partido.local}
                  </span>
                  {!finalizado && datos.partido.saqueLado === "home" && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider bg-[#F97316] text-white px-2.5 py-0.5 rounded-full shadow shadow-[#F97316]/40">
                      🏐 Al saque
                    </span>
                  )}
                </div>

                {/* CENTRO: TANTEADOR DEL SET ACTUAL + MARCADOR DE SETS */}
                <div className="text-center flex flex-col items-center gap-1.5 px-1 sm:px-3">
                  <span
                    className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full ${
                      finalizado
                        ? "bg-slate-500/30 text-slate-200"
                        : "bg-red-500/20 text-red-300 border border-red-400/30"
                    }`}
                  >
                    {finalizado
                      ? "Resultado Final"
                      : `Set ${setActivo.numero} en juego`}
                  </span>

                  {finalizado ? (
                    <motion.span
                      key={`final-${setsL}-${setsV}`}
                      initial={{ scale: 1.15 }}
                      animate={{ scale: 1 }}
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 20,
                      }}
                      className="font-mono text-5xl sm:text-7xl font-black tabular-nums tracking-tight leading-none"
                    >
                      {setsL} - {setsV}
                    </motion.span>
                  ) : (
                    <motion.span
                      key={`set-${setActivo.numero}-${setActivo.home}-${setActivo.away}`}
                      initial={{ scale: 1.16 }}
                      animate={{ scale: 1 }}
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 20,
                      }}
                      className="font-mono text-5xl sm:text-7xl font-black tabular-nums tracking-tight leading-none text-white"
                    >
                      {setActivo.home}
                      <span className="text-slate-500 mx-1 sm:mx-2">-</span>
                      {setActivo.away}
                    </motion.span>
                  )}

                  {/* Marcador global de SETS */}
                  <div className="inline-flex items-center gap-2 rounded-full bg-black/45 border border-white/15 px-3.5 py-1 mt-0.5">
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#F97316]">
                      Sets
                    </span>
                    <span className="font-mono text-sm sm:text-base font-black tabular-nums text-white">
                      {setsL} - {setsV}
                    </span>
                  </div>
                </div>

                {/* VISITANTE */}
                <div className="flex flex-col items-center gap-2 min-w-0">
                  <div
                    className="relative w-12 h-12 sm:w-16 sm:h-16 rounded-2xl shadow-lg border-2 overflow-hidden flex items-center justify-center"
                    style={{
                      backgroundColor: colorVisitante,
                      borderColor: colorVisitanteSec,
                    }}
                  >
                    <span
                      className="absolute inset-x-0 top-0 h-2.5"
                      style={{ backgroundColor: colorVisitanteSec }}
                    />
                    <span className="font-black text-base sm:text-xl text-white drop-shadow">
                      {datos.partido.visitante.slice(0, 2).toUpperCase()}
                    </span>
                  </div>
                  <span className="font-black text-xs sm:text-sm text-center leading-tight line-clamp-2 break-words w-full">
                    {datos.partido.visitante}
                  </span>
                  {!finalizado && datos.partido.saqueLado === "away" && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider bg-[#F97316] text-white px-2.5 py-0.5 rounded-full shadow shadow-[#F97316]/40">
                      🏐 Al saque
                    </span>
                  )}
                </div>
              </div>

              {/* PARCIALES POR SET */}
              {datos.sets.length > 0 && (
                <div className="mt-5 pt-4 border-t border-white/10">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 text-center mb-2.5">
                    Parciales por set
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {datos.sets.map((s) => {
                      const enJuego = !s.finalizado && !finalizado;
                      const ganoLocal = s.finalizado && s.home > s.away;
                      const ganoVisita = s.finalizado && s.away > s.home;
                      return (
                        <div
                          key={s.numero}
                          className={`flex items-center gap-2 rounded-xl px-3 py-1.5 border text-xs font-mono ${
                            enJuego
                              ? "bg-[#F97316]/15 border-[#F97316]/60 text-white shadow"
                              : "bg-black/30 border-white/10 text-slate-300"
                          }`}
                        >
                          <span
                            className={`text-[10px] font-sans font-black uppercase ${
                              enJuego ? "text-[#F97316]" : "text-slate-400"
                            }`}
                          >
                            S{s.numero}
                          </span>
                          <span className="font-black tabular-nums">
                            <span className={ganoLocal ? "text-emerald-400" : ""}>
                              {s.home}
                            </span>
                            <span className="text-slate-500 mx-1">-</span>
                            <span className={ganoVisita ? "text-emerald-400" : ""}>
                              {s.away}
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {datos.partido.motivoEstado &&
                finalizado &&
                datos.partido.estado !== "jugado" && (
                  <p className="text-center text-xs text-red-300 font-bold mt-3">
                    {datos.partido.estado === "wo"
                      ? "Ausencia (gana el rival)"
                      : "Suspendido"}
                    : {datos.partido.motivoEstado}
                  </p>
                )}
            </section>

            {/* GANADOR FINAL */}
            {finalizado && setsL !== setsV && (
              <div className="bg-gradient-to-r from-[#F97316]/20 via-amber-500/15 to-[#F97316]/10 border border-[#F97316]/40 rounded-2xl p-4 flex items-center gap-3">
                <Trophy className="w-7 h-7 text-[#F97316] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-orange-300 uppercase tracking-widest">
                    Ganador del encuentro
                  </p>
                  <p className="font-black text-base sm:text-lg text-white truncate">
                    {setsL > setsV
                      ? datos.partido.local
                      : datos.partido.visitante}{" "}
                    ({setsL} - {setsV})
                  </p>
                </div>
              </div>
            )}

            {/* FIGURA DEL PARTIDO */}
            {finalizado && datos.figura && (
              <div className="bg-gradient-to-r from-amber-500/20 to-yellow-500/10 border border-amber-400/40 rounded-2xl p-4 flex items-center gap-3">
                <Star className="w-8 h-8 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] font-black text-amber-300 uppercase tracking-widest">
                    Figura del partido
                  </p>
                  <p className="font-black text-lg text-amber-100 truncate">
                    {datos.figura}
                  </p>
                </div>
              </div>
            )}

            {/* BARRA DE REACCIONES DEL PÚBLICO (SOLO PELOTA DE VÓLEY 🏐) */}
            <div className="flex flex-wrap justify-center gap-2.5 sm:gap-3">
              {EMOJIS_REACCION.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => reaccionar(emoji)}
                  className="text-2xl bg-white/10 hover:bg-white/25 border border-white/10 rounded-full w-12 h-12 flex items-center justify-center transition-all hover:scale-110 active:scale-95"
                  aria-label={`Reaccionar con ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>

            {/* MINUTO A MINUTO / PUNTO A PUNTO EN EL CENTRO */}
            <section className="bg-white/[0.04] border border-white/12 rounded-3xl p-4 sm:p-5 flex flex-col gap-3 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-black text-xs sm:text-sm uppercase tracking-widest text-slate-200 flex items-center gap-2">
                  <Radio className="w-4 h-4 text-red-400" />
                  Minuto a minuto · Punto a punto
                </h3>
                {datos.eventos.length > 0 && (
                  <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                    {datos.eventos.length}{" "}
                    {datos.eventos.length === 1 ? "acción" : "acciones"}
                  </span>
                )}
              </div>

              {datos.eventos.length === 0 ? (
                <p className="text-xs text-slate-400 italic text-center py-6">
                  {finalizado
                    ? "No se registraron acciones detalladas en este partido."
                    : "Esperando el próximo punto… ¡quedate que sigue en vivo! 🏐"}
                </p>
              ) : (
                <div className="flex flex-col gap-2 max-h-[30rem] overflow-y-auto pr-1">
                  {[...datos.eventos].reverse().map((e) => {
                    const meta = obtenerMetaAccion(e);
                    const errorRival = esErrorRival(e);
                    const equipo = nombreEquipoPorId(e.teamId);
                    const { primario, secundario } = coloresEquipoPorId(e.teamId);
                    const tieneJugador =
                      !errorRival &&
                      Boolean(
                        e.jugador || e.jugadorFotoUrl || e.jugadorNumero != null
                      );

                    return (
                      <div
                        key={e.id}
                        className="flex items-center gap-2.5 sm:gap-3 rounded-2xl bg-white/[0.03] border border-white/[0.07] px-3 py-2.5 min-w-0"
                      >
                        {/* Indicador lateral de color del equipo */}
                        <span
                          className="w-1 self-stretch rounded-full shrink-0"
                          style={{ backgroundColor: primario }}
                        />

                        {/* Badge de Set */}
                        <span className="text-[10px] font-black text-slate-300 w-9 shrink-0 tabular-nums text-center bg-white/10 rounded-lg py-1">
                          {e.setNumber ? `S${e.setNumber}` : "🏐"}
                        </span>

                        {/* Foto mini del jugador (NUNCA en error_rival por privacidad) */}
                        {tieneJugador ? (
                          <AvatarJugador
                            fotoUrl={e.jugadorFotoUrl}
                            nombre={e.jugador ?? equipo}
                            colorPrimario={primario}
                            colorSecundario={secundario}
                            size="xs"
                          />
                        ) : (
                          <span
                            className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-sm border border-white/15"
                            style={{ backgroundColor: `${primario}88` }}
                            aria-hidden
                          >
                            {meta.icono}
                          </span>
                        )}

                        {/* Detalle limpio en español */}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0 ${meta.badgeClass}`}
                            >
                              <span>{meta.icono}</span>
                              <span>{meta.etiqueta}</span>
                            </span>
                            <span className="text-[11px] font-bold text-slate-400 truncate">
                              {equipo}
                            </span>
                          </div>

                          {errorRival ? (
                            <p className="text-xs sm:text-sm font-semibold text-slate-200 mt-1 truncate">
                              Punto para {equipo}
                            </p>
                          ) : e.tipo === "sustitucion" || e.tipo === "cambio" ? (
                            <p className="text-xs sm:text-sm font-semibold text-slate-200 mt-1 break-words">
                              {e.jugador
                                ? `Entra ${e.jugador}${
                                    e.relacionado ? ` por ${e.relacionado}` : ""
                                  }`
                                : `Cambio en ${equipo}`}
                            </p>
                          ) : e.jugador ? (
                            <p className="text-xs sm:text-sm font-bold text-white mt-1 flex items-center gap-1.5 min-w-0">
                              {e.jugadorNumero != null && (
                                <span className="font-mono text-xs font-black text-[#F97316] shrink-0 tabular-nums">
                                  #{e.jugadorNumero}
                                </span>
                              )}
                              <span className="truncate">{e.jugador}</span>
                            </p>
                          ) : (
                            <p className="text-xs sm:text-sm font-semibold text-slate-200 mt-1 truncate">
                              {equipo}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* PLANTELES EN CELULAR / TABLET (< lg): SELECTOR RÁPIDO DE 2 PESTAÑAS */}
            <section className="lg:hidden flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#F97316]" />
                <h3 className="font-black text-xs uppercase tracking-widest text-slate-200">
                  Planteles del partido
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-white/5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setTabPlantelMovil("local")}
                  className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-black transition-all flex items-center justify-center gap-2 min-w-0 ${
                    tabPlantelMovil === "local"
                      ? "text-white shadow-md border"
                      : "text-slate-300 hover:text-white border border-transparent"
                  }`}
                  style={
                    tabPlantelMovil === "local"
                      ? {
                          backgroundColor: colorLocal,
                          borderColor: colorLocalSec,
                        }
                      : undefined
                  }
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                    style={{ backgroundColor: colorLocalSec }}
                  />
                  <span className="truncate">{datos.partido.local}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTabPlantelMovil("visitante")}
                  className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-black transition-all flex items-center justify-center gap-2 min-w-0 ${
                    tabPlantelMovil === "visitante"
                      ? "text-white shadow-md border"
                      : "text-slate-300 hover:text-white border border-transparent"
                  }`}
                  style={
                    tabPlantelMovil === "visitante"
                      ? {
                          backgroundColor: colorVisitante,
                          borderColor: colorVisitanteSec,
                        }
                      : undefined
                  }
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                    style={{ backgroundColor: colorVisitanteSec }}
                  />
                  <span className="truncate">{datos.partido.visitante}</span>
                </button>
              </div>

              {tabPlantelMovil === "local" ? (
                <PanelPlantel
                  nombreClub={datos.partido.local}
                  etiquetaLado="Local"
                  jugadores={plantelLocal}
                  colorPrimario={colorLocal}
                  colorSecundario={colorLocalSec}
                  alSaque={!finalizado && datos.partido.saqueLado === "home"}
                />
              ) : (
                <PanelPlantel
                  nombreClub={datos.partido.visitante}
                  etiquetaLado="Visitante"
                  jugadores={plantelVisitante}
                  colorPrimario={colorVisitante}
                  colorSecundario={colorVisitanteSec}
                  alSaque={!finalizado && datos.partido.saqueLado === "away"}
                />
              )}
            </section>
          </main>

          {/* COLUMNA DERECHA (lg+): PLANTEL VISITANTE STICKY */}
          <aside className="hidden lg:block lg:sticky lg:top-6 min-w-0">
            <PanelPlantel
              nombreClub={datos.partido.visitante}
              etiquetaLado="Visitante"
              jugadores={plantelVisitante}
              colorPrimario={colorVisitante}
              colorSecundario={colorVisitanteSec}
              alSaque={!finalizado && datos.partido.saqueLado === "away"}
            />
          </aside>
        </div>

        {/* FRANJA DE SPONSORS OFICIALES FVF AL PIE */}
        <section className="mt-4 pt-6 border-t border-white/10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-[#F97316]">
                Sponsors Oficiales FVF
              </p>
              <h3 className="font-black text-sm sm:text-base text-white">
                Acompañan esta transmisión
              </h3>
            </div>
            <span className="text-[11px] font-semibold text-slate-400">
              🏐 Federación de Voleibol Fueguina
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {sponsors.map((sp) => (
              <TarjetaSponsor key={sp.id} sponsor={sp} />
            ))}
          </div>
        </section>

        {/* OFICIALES Y PIE */}
        <footer className="text-center text-[11px] text-slate-400 flex flex-col gap-0.5 pt-2">
          {datos.partido.arbitroPrincipal && (
            <p>1er Árbitro: {datos.partido.arbitroPrincipal}</p>
          )}
          {datos.partido.oficiales.map((o) => (
            <p key={`${o.rol}-${o.nombre}`}>
              {o.rol === "segundo_arbitro" ? "2do Árbitro" : "Planillero"}:{" "}
              {o.nombre}
            </p>
          ))}
          <p className="mt-2 text-slate-500">
            Federación de Voleibol Fueguina · Transmisión oficial de Voleibol
          </p>
        </footer>
      </div>
    </div>
  );
}
