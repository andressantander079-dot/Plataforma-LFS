import { QrValidacion } from "@/components/planilla-vivo/QrValidacion";
import { BRAND_FVF } from "@/lib/config/brand";
import {
  formatearDuracionMin,
  formatearFechaLargaArg,
  formatearHoraArg,
  type DatosActaOficialA4,
  type EquipoActaA4,
  type FirmaActaA4,
  type TipoSancionActa,
} from "./types";

interface PlanillaOficialA4VoleyProps {
  acta: DatosActaOficialA4;
  qrContainerId?: string;
}

function estiloBadgeSancion(tipo: TipoSancionActa): {
  clase: string;
  indicador: string;
} {
  switch (tipo) {
    case "amarilla":
      return {
        clase: "bg-amber-50 text-amber-900 border-amber-300",
        indicador: "bg-amber-400",
      };
    case "roja":
      return {
        clase: "bg-rose-50 text-rose-900 border-rose-300",
        indicador: "bg-rose-600",
      };
    case "expulsion_set":
      return {
        clase: "bg-orange-50 text-orange-950 border-orange-300",
        indicador: "bg-gradient-to-r from-amber-400 to-rose-600",
      };
    case "descalificacion":
      return {
        clase: "bg-red-100 text-red-950 border-red-400",
        indicador: "bg-red-800",
      };
    default:
      return {
        clase: "bg-slate-100 text-slate-700 border-slate-300",
        indicador: "bg-slate-500",
      };
  }
}

function etiquetaEstadoPartido(status: string): {
  texto: string;
  clase: string;
} {
  const s = status.toLowerCase();
  if (s === "jugado" || s === "finalizado") {
    return {
      texto: "OFICIAL FINALIZADO",
      clase: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }
  if (s === "wo") {
    return {
      texto: "WALKOVER (W.O.)",
      clase: "bg-rose-50 text-rose-800 border-rose-200",
    };
  }
  if (s === "suspendido") {
    return {
      texto: "SUSPENDIDO",
      clase: "bg-amber-50 text-amber-900 border-amber-200",
    };
  }
  if (s === "en_curso") {
    return {
      texto: "EN CURSO",
      clase: "bg-sky-50 text-sky-800 border-sky-200",
    };
  }
  return {
    texto: "ACTA PRELIMINAR",
    clase: "bg-slate-100 text-slate-700 border-slate-200",
  };
}

function SeccionTitulo({
  numero,
  titulo,
  detalleDerecha,
}: {
  numero: string;
  titulo: string;
  detalleDerecha?: string;
}) {
  return (
    <div className="flex items-center justify-between border-b border-slate-200/90 pb-1.5 mb-2.5">
      <div className="flex items-center gap-2">
        <span className="inline-block w-1 h-3.5 rounded-full bg-[#F97316]" aria-hidden="true" />
        <h2 className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-[#1A2A44]">
          <span className="text-slate-400 mr-1.5">{numero}.</span>
          {titulo}
        </h2>
      </div>
      {detalleDerecha && (
        <span className="text-[10px] font-medium text-slate-500">{detalleDerecha}</span>
      )}
    </div>
  );
}

function ColumnaNomina({
  equipo,
  ladoEtiqueta,
}: {
  equipo: EquipoActaA4;
  ladoEtiqueta: "LOCAL" | "VISITANTE";
}) {
  return (
    <div className="border border-slate-200/80 rounded-lg overflow-hidden flex flex-col bg-white">
      <div className="bg-[#1A2A44] text-white px-3 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {equipo.colorPrimario && (
            <span
              className="w-2.5 h-2.5 rounded-full border border-white/50 shrink-0"
              style={{ backgroundColor: equipo.colorPrimario }}
              aria-hidden="true"
            />
          )}
          <span className="text-[11px] font-bold truncate">{equipo.nombre}</span>
        </div>
        <span className="text-[8.5px] font-bold tracking-widest uppercase text-slate-300 shrink-0">
          {ladoEtiqueta} ({equipo.jugadores.length})
        </span>
      </div>

      <table className="w-full text-[10px] border-collapse acta-tabla-filas flex-1">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200/80 text-slate-500 text-[8.5px] uppercase tracking-wider">
            <th className="py-1 pl-2.5 pr-1 text-left font-bold w-9">#</th>
            <th className="py-1 px-1 text-left font-bold">Apellido y Nombre</th>
            <th className="py-1 pl-1 pr-2.5 text-right font-bold w-20">DNI</th>
          </tr>
        </thead>
        <tbody>
          {equipo.jugadores.length === 0 ? (
            <tr>
              <td colSpan={3} className="py-3 px-3 text-center text-[10px] italic text-slate-400">
                Sin jugadores cargados en la nómina.
              </td>
            </tr>
          ) : (
            equipo.jugadores.map((j, idx) => (
              <tr
                key={j.id}
                className={
                  idx % 2 === 1
                    ? "bg-slate-50/50 border-b border-slate-100"
                    : "bg-white border-b border-slate-100"
                }
              >
                <td className="py-1 pl-2.5 pr-1 font-mono font-bold text-[#1A2A44] tabular-nums">
                  {j.dorsal !== null ? String(j.dorsal).padStart(2, "0") : "—"}
                </td>
                <td className="py-1 px-1 text-slate-800 leading-snug">
                  <span className={j.esCapitan || j.esLibero ? "font-semibold" : "font-normal"}>
                    {j.nombreCompleto}
                  </span>
                  {j.esCapitan && (
                    <span className="ml-1 inline-flex items-center px-1 py-0 rounded bg-[#1A2A44] text-white text-[8px] font-bold tracking-tight">
                      (C)
                    </span>
                  )}
                  {j.esLibero && (
                    <span className="ml-1 inline-flex items-center px-1 py-0 rounded bg-orange-100 text-[#C2410C] border border-orange-200 text-[8px] font-bold tracking-tight">
                      (L)
                    </span>
                  )}
                </td>
                <td className="py-1 pl-1 pr-2.5 text-right font-mono text-[9.5px] text-slate-500 tabular-nums">
                  {j.dni || "—"}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div className="bg-slate-50/90 border-t border-slate-200/80 px-3 py-1.5 text-[9.5px] text-slate-700 space-y-0.5">
        <p className="truncate">
          <span className="font-bold text-[#1A2A44] uppercase text-[8.5px] tracking-wider mr-1">
            Director Técnico:
          </span>
          {equipo.directorTecnico || "No registrado"}
        </p>
        <p className="truncate text-slate-600">
          <span className="font-semibold text-slate-500 uppercase text-[8.5px] tracking-wider mr-1">
            Ayudante:
          </span>
          {equipo.ayudanteTecnico || "—"}
        </p>
      </div>
    </div>
  );
}

function TarjetaFirmaDigital({ firma }: { firma: FirmaActaA4 }) {
  return (
    <div className="border border-slate-200/80 rounded-lg bg-white px-2.5 pt-2 pb-2 text-center flex flex-col justify-between">
      <div className="h-14 flex items-center justify-center border-b border-slate-300/90 pb-1 mb-1.5">
        {firma.imagenSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={firma.imagenSrc}
            alt={`Firma digital de ${firma.etiqueta}`}
            className="max-h-12 max-w-full object-contain"
          />
        ) : (
          <span className="text-[9px] italic text-slate-400">
            {firma.firmo ? "Firma digital registrada" : "Sin firma"}
          </span>
        )}
      </div>

      <div className="leading-tight">
        <p className="text-[8.5px] font-extrabold uppercase tracking-wider text-[#1A2A44]">
          {firma.etiqueta}
        </p>
        <p className="text-[9.5px] font-medium text-slate-700 truncate mt-0.5" title={firma.nombre}>
          {firma.nombre || "—"}
        </p>
        {firma.firmadoAt && (
          <p className="text-[8px] text-slate-400 font-mono mt-0.5">
            {formatearHoraArg(firma.firmadoAt)}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * PLANILLA OFICIAL A4 VERTICAL (210mm × 297mm) — FEDERACIÓN DE VOLEIBOL FUEGUINA
 * Hoja institucional optimizada tanto para lectura ejecutiva en pantalla como para
 * impresión nativa en A4 vertical (`@media print`) y descarga directa a PDF.
 */
export function PlanillaOficialA4Voley({
  acta,
  qrContainerId = "acta-fvf-qr-validacion",
}: PlanillaOficialA4VoleyProps) {
  const badgeEstado = etiquetaEstadoPartido(acta.statusPartido);
  const categoriaRama = acta.rama ? `${acta.categoria} · ${acta.rama}` : acta.categoria;

  const firmasEquipos = acta.firmas.filter(
    (f) =>
      f.rol === "capitan_local" ||
      f.rol === "capitan_visitante" ||
      f.rol === "dt_local" ||
      f.rol === "dt_visitante"
  );

  const firmasAutoridades = acta.firmas.filter(
    (f) =>
      f.rol === "principal" ||
      f.rol === "segundo_arbitro" ||
      f.rol === "planillero"
  );

  const colsAutoridades =
    firmasAutoridades.length === 3
      ? "grid-cols-3"
      : firmasAutoridades.length === 2
        ? "grid-cols-2 max-w-[140mm] mx-auto"
        : "grid-cols-1 max-w-[70mm] mx-auto";

  return (
    <div className="w-full overflow-x-auto py-6 px-3 sm:px-6 print:overflow-visible print:p-0">
      <article
        aria-label="Acta Oficial de Partido — Voleibol FVF"
        className="acta-oficial-a4 w-[210mm] min-h-[297mm] mx-auto bg-white text-slate-800 shadow-[0_20px_60px_-15px_rgba(26,42,68,0.18)] border border-slate-200/80 rounded-sm overflow-hidden flex flex-col"
      >
        {/* Franja institucional superior */}
        <div className="h-1.5 w-full bg-[#1A2A44] relative">
          <div className="absolute right-0 top-0 bottom-0 w-44 bg-[#F97316]" />
        </div>

        <div className="px-[10mm] py-[8mm] print:px-0 print:py-0 flex-1 flex flex-col gap-4">
          {/* 1. ENCABEZADO INSTITUCIONAL FVF */}
          <header className="acta-bloque-indivisible">
            <div className="flex items-start justify-between gap-4 pb-3 border-b-2 border-[#1A2A44] relative">
              <div className="flex items-center gap-3.5">
                <div className="w-13 h-13 rounded-xl border border-slate-200/90 bg-slate-50/80 p-1.5 flex items-center justify-center shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={BRAND_FVF.logoUrl}
                    alt={BRAND_FVF.nombreOficial}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <p className="text-[9px] font-extrabold uppercase tracking-[0.2em] text-[#F97316]">
                    {BRAND_FVF.nombreOficial} · {BRAND_FVF.provincia}
                  </p>
                  <h1 className="font-serif text-[19px] font-black text-[#1A2A44] leading-tight tracking-tight mt-0.5">
                    ACTA OFICIAL DE PARTIDO — VOLEIBOL
                  </h1>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {BRAND_FVF.jurisdiccion} · Reglamentación Oficial FVF / FIVB
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0 flex flex-col items-end gap-1">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[8.5px] font-extrabold uppercase tracking-wider ${badgeEstado.clase}`}
                >
                  {badgeEstado.texto}
                </span>
                <p className="text-[10px] font-mono font-bold text-[#1A2A44]">
                  {acta.codigoActa}
                </p>
                <p className="text-[9px] text-slate-500 font-medium">
                  Formato: Mejor de {acta.formatoSets} sets
                </p>
              </div>
            </div>

            {/* Grilla de metadatos del partido */}
            <div className="mt-3 grid grid-cols-3 gap-x-4 gap-y-2 bg-slate-50/70 border border-slate-200/80 rounded-lg px-3.5 py-2.5">
              <div>
                <p className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Torneo / Competencia
                </p>
                <p className="text-[10.5px] font-bold text-[#1A2A44] leading-snug">
                  {acta.torneo}
                  {acta.temporada ? ` (${acta.temporada})` : ""}
                </p>
              </div>
              <div>
                <p className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Categoría / Rama
                </p>
                <p className="text-[10.5px] font-bold text-[#1A2A44] leading-snug">
                  {categoriaRama}
                </p>
              </div>
              <div>
                <p className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Sede / Lugar
                </p>
                <p className="text-[10.5px] font-bold text-[#1A2A44] leading-snug">
                  {acta.sede}
                </p>
                {acta.sedeDireccion && (
                  <p className="text-[8.5px] text-slate-500 leading-tight">
                    {acta.sedeDireccion}
                  </p>
                )}
              </div>

              <div className="pt-1.5 border-t border-slate-200/70">
                <p className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Fecha del Encuentro
                </p>
                <p className="text-[10.5px] font-semibold text-slate-800">
                  {formatearFechaLargaArg(acta.fechaIso)}
                </p>
              </div>
              <div className="pt-1.5 border-t border-slate-200/70">
                <p className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Hora Exacta de Inicio
                </p>
                <p className="text-[10.5px] font-semibold font-mono text-slate-800 tabular-nums">
                  {formatearHoraArg(acta.iniciadoAt)}
                </p>
              </div>
              <div className="pt-1.5 border-t border-slate-200/70">
                <p className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Hora de Finalización
                </p>
                <p className="text-[10.5px] font-semibold font-mono text-slate-800 tabular-nums">
                  {formatearHoraArg(acta.finalizadoAt)}
                  {acta.duracionTotalMin !== null && (
                    <span className="font-sans text-[9.5px] font-medium text-slate-500 ml-1.5">
                      ({formatearDuracionMin(acta.duracionTotalMin)})
                    </span>
                  )}
                </p>
              </div>
            </div>
          </header>

          {/* Alerta especial W.O. o Suspensión */}
          {(acta.statusPartido === "wo" || acta.statusPartido === "suspendido") && (
            <div className="acta-bloque-indivisible bg-rose-50 border border-rose-200 rounded-lg px-4 py-2 text-center">
              <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-rose-800">
                {acta.statusPartido === "wo"
                  ? `Resultado por Walkover (W.O.)${acta.ausenteNombre ? ` — Ausencia de ${acta.ausenteNombre}` : ""}`
                  : "Encuentro Suspendido"}
              </p>
              {acta.motivoEstado && (
                <p className="text-[10px] text-rose-700 mt-0.5">{acta.motivoEstado}</p>
              )}
            </div>
          )}

          {/* MARCADOR GLOBAL */}
          <section className="acta-bloque-indivisible rounded-xl bg-[#1A2A44] text-white px-5 py-3.5 relative overflow-hidden">
            <div className="absolute left-0 top-3 bottom-3 w-1 rounded-r bg-[#F97316]" />
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
              <div className="text-center">
                <p className="text-[8.5px] font-bold uppercase tracking-[0.18em] text-slate-300">
                  Equipo Local
                </p>
                <p className="text-[14px] font-extrabold leading-tight mt-0.5">
                  {acta.equipoLocal.nombre}
                </p>
              </div>

              <div className="text-center px-4 border-x border-white/15">
                <p className="font-mono text-[30px] font-black leading-none tracking-tight tabular-nums">
                  {acta.equipoLocal.setsGanados}
                  <span className="text-[#F97316] mx-2">-</span>
                  {acta.equipoVisitante.setsGanados}
                </p>
                <p className="text-[8.5px] font-bold uppercase tracking-[0.15em] text-orange-200 mt-1.5">
                  {acta.ganadorNombre
                    ? `Ganador oficial: ${acta.ganadorNombre}`
                    : "Resultado en sets"}
                </p>
              </div>

              <div className="text-center">
                <p className="text-[8.5px] font-bold uppercase tracking-[0.18em] text-slate-300">
                  Equipo Visitante
                </p>
                <p className="text-[14px] font-extrabold leading-tight mt-0.5">
                  {acta.equipoVisitante.nombre}
                </p>
              </div>
            </div>
          </section>

          {/* 2. TABLA DETALLADA DE RESULTADOS POR SET */}
          <section className="acta-bloque-indivisible">
            <SeccionTitulo
              numero="1"
              titulo="Resultado Detallado por Set"
              detalleDerecha={`Resultado global: ${acta.equipoLocal.setsGanados} - ${acta.equipoVisitante.setsGanados}`}
            />

            <div className="border border-slate-200/80 rounded-lg overflow-hidden">
              <table className="w-full text-[10.5px] border-collapse">
                <thead>
                  <tr className="bg-slate-100/90 border-b border-slate-200/90 text-[#1A2A44] text-[9px] uppercase tracking-wider">
                    <th className="py-1.5 px-3 text-left font-extrabold w-20">Set</th>
                    <th className="py-1.5 px-3 text-center font-extrabold">
                      {acta.equipoLocal.nombre}
                    </th>
                    <th className="py-1.5 px-3 text-center font-extrabold">
                      {acta.equipoVisitante.nombre}
                    </th>
                    <th className="py-1.5 px-3 text-center font-extrabold w-28">
                      Duración
                    </th>
                    <th className="py-1.5 px-3 text-left font-extrabold w-44">
                      Ganador del Set
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {acta.sets.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-3 px-3 text-center text-[10.5px] italic text-slate-400"
                      >
                        Sin parciales de set registrados.
                      </td>
                    </tr>
                  ) : (
                    acta.sets.map((s, idx) => (
                      <tr
                        key={s.numero}
                        className={
                          idx % 2 === 1
                            ? "bg-slate-50/50 border-b border-slate-100"
                            : "bg-white border-b border-slate-100"
                        }
                      >
                        <td className="py-1.5 px-3 font-bold text-[#1A2A44]">
                          Set {s.numero}
                        </td>
                        <td
                          className={`py-1.5 px-3 text-center font-mono tabular-nums ${
                            s.ganadorLado === "local"
                              ? "font-black text-[#1A2A44]"
                              : "font-medium text-slate-600"
                          }`}
                        >
                          {s.puntosLocal}
                        </td>
                        <td
                          className={`py-1.5 px-3 text-center font-mono tabular-nums ${
                            s.ganadorLado === "visitante"
                              ? "font-black text-[#1A2A44]"
                              : "font-medium text-slate-600"
                          }`}
                        >
                          {s.puntosVisitante}
                        </td>
                        <td className="py-1.5 px-3 text-center text-slate-600 font-mono text-[10px] tabular-nums">
                          {formatearDuracionMin(s.duracionMin)}
                        </td>
                        <td className="py-1.5 px-3 font-semibold text-slate-800 truncate">
                          {s.ganadorNombre ?? (s.finalizado ? "—" : "En juego")}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100/80 border-t border-slate-300/90 text-[#1A2A44]">
                    <td className="py-2 px-3 text-[9.5px] font-black uppercase tracking-wider">
                      Totales
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-black tabular-nums">
                      {acta.equipoLocal.puntosTotales} pts
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-black tabular-nums">
                      {acta.equipoVisitante.puntosTotales} pts
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-bold text-[10px] tabular-nums">
                      {formatearDuracionMin(acta.duracionTotalMin)}
                    </td>
                    <td className="py-2 px-3 font-extrabold text-[10px] text-[#C2410C]">
                      {acta.ganadorNombre
                        ? `${acta.equipoLocal.setsGanados} - ${acta.equipoVisitante.setsGanados} · ${acta.ganadorNombre}`
                        : `Sets: ${acta.equipoLocal.setsGanados} - ${acta.equipoVisitante.setsGanados}`}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* 3. NÓMINA DE JUGADORES Y CUERPOS TÉCNICOS */}
          <section>
            <SeccionTitulo
              numero="2"
              titulo="Nómina de Jugadores y Cuerpos Técnicos"
              detalleDerecha="(C) Capitán · (L) Líbero"
            />

            <div className="grid grid-cols-2 gap-3.5">
              <ColumnaNomina equipo={acta.equipoLocal} ladoEtiqueta="LOCAL" />
              <ColumnaNomina equipo={acta.equipoVisitante} ladoEtiqueta="VISITANTE" />
            </div>
          </section>

          {/* 4. REGISTRO COMPLETO DE SANCIONES DISCIPLINARIAS */}
          <section className="acta-bloque-indivisible">
            <SeccionTitulo
              numero="3"
              titulo="Registro de Sanciones Disciplinarias"
              detalleDerecha={
                acta.sanciones.length === 0
                  ? "Sin incidencias"
                  : `${acta.sanciones.length} registrada${acta.sanciones.length === 1 ? "" : "s"}`
              }
            />

            {acta.sanciones.length === 0 ? (
              <div className="border border-slate-200/80 rounded-lg bg-slate-50/70 px-3.5 py-2.5 text-[10.5px] italic text-slate-500">
                Sin sanciones disciplinarias registradas durante el encuentro.
              </div>
            ) : (
              <div className="border border-slate-200/80 rounded-lg overflow-hidden">
                <table className="w-full text-[10px] border-collapse acta-tabla-filas">
                  <thead>
                    <tr className="bg-slate-100/90 border-b border-slate-200/90 text-[#1A2A44] text-[8.5px] uppercase tracking-wider">
                      <th className="py-1.5 px-3 text-left font-extrabold">Jugador / Miembro</th>
                      <th className="py-1.5 px-3 text-left font-extrabold">Equipo</th>
                      <th className="py-1.5 px-3 text-left font-extrabold">Sanción / Tarjeta</th>
                      <th className="py-1.5 px-2 text-center font-extrabold w-16">Set</th>
                      <th className="py-1.5 px-3 text-center font-extrabold w-24">Marcador</th>
                    </tr>
                  </thead>
                  <tbody>
                    {acta.sanciones.map((s, idx) => {
                      const badge = estiloBadgeSancion(s.tipo);
                      return (
                        <tr
                          key={s.id}
                          className={
                            idx % 2 === 1
                              ? "bg-slate-50/50 border-b border-slate-100"
                              : "bg-white border-b border-slate-100"
                          }
                        >
                          <td className="py-1.5 px-3 font-semibold text-slate-800">
                            {s.jugadorNumero !== null && s.jugadorNumero !== undefined && (
                              <span className="font-mono font-bold text-[#1A2A44] mr-1.5">
                                #{s.jugadorNumero}
                              </span>
                            )}
                            {s.jugadorNombre}
                          </td>
                          <td className="py-1.5 px-3 text-slate-600">{s.equipoNombre}</td>
                          <td className="py-1.5 px-3">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[9px] font-bold ${badge.clase}`}
                            >
                              <span
                                className={`w-2 h-2.5 rounded-[2px] shrink-0 ${badge.indicador}`}
                                aria-hidden="true"
                              />
                              {s.etiqueta}
                            </span>
                          </td>
                          <td className="py-1.5 px-2 text-center font-bold text-[#1A2A44]">
                            Set {s.setNumero}
                          </td>
                          <td className="py-1.5 px-3 text-center font-mono font-bold text-[#1A2A44] tabular-nums">
                            {s.marcador || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 5. OBSERVACIONES OFICIALES (cuando existen) */}
          {acta.observaciones && acta.observaciones.trim().length > 0 && (
            <section className="acta-bloque-indivisible">
              <SeccionTitulo numero="4" titulo="Observaciones Oficiales" />
              <div className="border border-amber-200/90 bg-amber-50/60 rounded-lg px-3.5 py-2 text-[10.5px] text-slate-700 leading-relaxed whitespace-pre-line">
                {acta.observaciones}
              </div>
            </section>
          )}

          {/* 6. BLOQUE INFERIOR DE VALIDACIÓN LEGAL Y FIRMAS DIGITALES */}
          <section className="acta-bloque-indivisible mt-auto pt-1">
            <SeccionTitulo
              numero={acta.observaciones && acta.observaciones.trim().length > 0 ? "5" : "4"}
              titulo="Validación Legal y Firmas Digitales"
              detalleDerecha="Conformidad oficial FVF"
            />

            <p className="text-[9.5px] text-slate-500 mb-2.5 leading-snug">
              Los abajo firmantes certifican la conformidad con los datos, parciales por set,
              nóminas de equipos y registros disciplinarios asentados en la presente Acta Oficial.
            </p>

            {/* Fila 1: Capitanes y Directores Técnicos */}
            <div className="grid grid-cols-4 gap-2.5 mb-2.5">
              {firmasEquipos.map((firma) => (
                <TarjetaFirmaDigital key={firma.rol} firma={firma} />
              ))}
            </div>

            {/* Fila 2: Autoridades del Encuentro (2.º Árbitro solo si existe) */}
            <div className={`grid gap-2.5 ${colsAutoridades}`}>
              {firmasAutoridades.map((firma) => (
                <TarjetaFirmaDigital key={firma.rol} firma={firma} />
              ))}
            </div>

            {/* Pie institucional + QR de validación digital */}
            <footer className="mt-3.5 pt-3 border-t border-slate-200/90 flex items-center justify-between gap-4">
              <div className="text-[9.5px] text-slate-600 space-y-0.5 leading-snug">
                <p className="text-[8.5px] font-extrabold uppercase tracking-wider text-[#1A2A44] mb-1">
                  Autoridades del Encuentro
                </p>
                <p>
                  <span className="text-slate-500">1.º Árbitro:</span>{" "}
                  <strong className="text-slate-800">{acta.oficiales.primerArbitro || "—"}</strong>
                </p>
                {acta.oficiales.tieneSegundoArbitro && (
                  <p>
                    <span className="text-slate-500">2.º Árbitro:</span>{" "}
                    <strong className="text-slate-800">
                      {acta.oficiales.segundoArbitro || "—"}
                    </strong>
                  </p>
                )}
                <p>
                  <span className="text-slate-500">Planillero:</span>{" "}
                  <strong className="text-slate-800">{acta.oficiales.planillero || "—"}</strong>
                </p>
                <p className="text-[8.5px] text-slate-400 pt-1">
                  Emitido por {BRAND_FVF.nombreCorto} · {BRAND_FVF.nombreOficial} · Código{" "}
                  <span className="font-mono">{acta.codigoActa}</span>
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right leading-tight">
                  <p className="text-[9px] font-extrabold uppercase tracking-wider text-[#1A2A44]">
                    Validación Digital
                  </p>
                  <p className="text-[8.5px] text-slate-500 mt-0.5">
                    Escaneá el código QR para
                    <br />
                    verificar el acta oficial FVF
                  </p>
                </div>
                <div id={qrContainerId} className="shrink-0">
                  <QrValidacion url={acta.urlValidacion} size={70} />
                </div>
              </div>
            </footer>
          </section>
        </div>
      </article>
    </div>
  );
}
