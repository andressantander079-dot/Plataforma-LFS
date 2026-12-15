"use client";

import { useState, useTransition } from "react";
import {
  Banknote,
  CircleAlert,
  ClipboardList,
  FileSpreadsheet,
  Filter,
  Flame,
  Loader2,
  Medal,
  Shield,
  ShieldCheck,
  Store,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import {
  obtenerEstadisticasGlobales,
  type EstadisticasGlobales,
  type FiltrosEstadisticas,
  type RankingClub,
  type RankingJugador,
} from "@/lib/actions/estadisticas-globales.actions";
import { ETIQUETA_RAMA, type RamaCompetencia } from "@/lib/config/brand";

const dinero = (n: number) =>
  n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

/**
 * ESTADÍSTICAS GLOBALES FVF (Voleibol):
 * KPIs reales, evolución de 6 meses (partidos, sets y puntos), rankings de
 * máximos anotadores, especialistas por fundamento (remates, bloqueos, aces),
 * sanciones FIVB, equipos más efectivos (sets / puntos 3-2-1-0) y exportación
 * a Excel (.xlsx) con una hoja por sección.
 *
 * Privacidad: jamás expone errores individuales de jugadores entre clubes.
 */
export function EstadisticasGlobalesPanel({
  filtros,
  datosIniciales,
}: {
  filtros: FiltrosEstadisticas;
  datosIniciales: EstadisticasGlobales;
}) {
  const [competitionId, setCompetitionId] = useState<string>("");
  const [temporada, setTemporada] = useState<string>("");
  const [datos, setDatos] = useState(datosIniciales);
  const [error, setError] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const [cargando, startTransition] = useTransition();

  const aplicarFiltros = (nuevoTorneo: string, nuevaTemporada: string) => {
    startTransition(async () => {
      try {
        const res = await obtenerEstadisticasGlobales({
          competitionId: nuevoTorneo || null,
          temporada: nuevaTemporada || null,
        });
        setDatos(res);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudieron cargar las estadísticas.");
      }
    });
  };

  const cambiarTorneo = (id: string) => {
    setCompetitionId(id);
    aplicarFiltros(id, temporada);
  };
  const cambiarTemporada = (t: string) => {
    setTemporada(t);
    aplicarFiltros(competitionId, t);
  };

  // --- Exportación a Excel (.xlsx) — terminología 100% Voleibol FVF ---
  const exportarExcel = async () => {
    setExportando(true);
    try {
      const { default: writeXlsxFile } = await import("write-excel-file/browser");
      type HojaExcel = Parameters<typeof writeXlsxFile>[0] extends (infer S)[] ? S : never;
      type FilaExcel = import("write-excel-file/browser").Row;

      const hojas: HojaExcel[] = [];

      const agregar = (
        nombre: string,
        filas: Record<string, string | number | null | undefined>[]
      ) => {
        const origen = filas.length > 0 ? filas : [{ "Sin datos": "—" }];
        const columnas = Object.keys(origen[0]);

        const encabezado: FilaExcel = columnas.map((col) => ({
          value: col,
          type: String,
          fontWeight: "bold",
          backgroundColor: "#1A2A44",
          textColor: "#FFFFFF",
        }));

        const cuerpo: FilaExcel[] = origen.map((fila) =>
          columnas.map((col) => {
            const val = fila[col];
            if (typeof val === "number") {
              return { value: val, type: Number };
            }
            return { value: val == null ? "—" : String(val), type: String };
          })
        );

        const anchos = columnas.map((col) => {
          const maxLen = Math.max(
            col.length,
            ...origen.map((f) => String(f[col] ?? "—").length)
          );
          return { width: Math.min(44, Math.max(12, maxLen + 4)) };
        });

        hojas.push({
          sheet: nombre.slice(0, 31),
          columns: anchos,
          data: [encabezado, ...cuerpo],
        });
      };

      const { kpis } = datos;
      agregar("KPIs FVF", [
        { Indicador: "Jugadores activos", Valor: kpis.jugadores },
        { Indicador: "Clubes habilitados", Valor: kpis.clubes },
        { Indicador: "Partidos jugados", Valor: kpis.partidosJugados },
        { Indicador: "Sets disputados", Valor: kpis.setsJugados },
        { Indicador: "Puntos anotados", Valor: kpis.puntosAnotados },
        { Indicador: "Remates efectivos", Valor: kpis.remates },
        { Indicador: "Bloqueos efectivos", Valor: kpis.bloqueos },
        { Indicador: "Saques / Aces", Valor: kpis.aces },
        { Indicador: "Sanciones FIVB - Advertencias", Valor: kpis.advertencias },
        { Indicador: "Sanciones FIVB - Castigos", Valor: kpis.castigos },
        { Indicador: "Sanciones FIVB - Expulsiones de set", Valor: kpis.expulsionesSet },
        { Indicador: "Sanciones FIVB - Descalificaciones", Valor: kpis.descalificaciones },
        { Indicador: "Planillas aprobadas", Valor: kpis.planillasAprobadas },
        { Indicador: "Pases completados", Valor: kpis.pasesCompletados },
        { Indicador: "Recaudación (pagos aprobados)", Valor: kpis.recaudacion },
      ]);

      agregar(
        "Evolución Mensual",
        datos.evolucion.map((p) => ({
          Mes: p.mes,
          Partidos: p.partidos,
          Sets: p.sets,
          Puntos: p.puntos,
        }))
      );

      agregar(
        "Máximos Anotadores",
        datos.maximosAnotadores.map((r, i) => ({
          Puesto: i + 1,
          Jugador: r.nombre,
          Equipo: r.equipo,
          Puntos: r.valor,
          Remates: r.desglose?.remates ?? 0,
          Bloqueos: r.desglose?.bloqueos ?? 0,
          Aces: r.desglose?.aces ?? 0,
          "De juego": r.desglose?.deJuego ?? 0,
        }))
      );

      const especialistas = [
        ...datos.mejoresRematadores.map((r, i) => ({
          Fundamento: "Remates",
          Puesto: i + 1,
          Jugador: r.nombre,
          Equipo: r.equipo,
          Cantidad: r.valor,
          Detalle: r.detalle,
        })),
        ...datos.mejoresBloqueadores.map((r, i) => ({
          Fundamento: "Bloqueos",
          Puesto: i + 1,
          Jugador: r.nombre,
          Equipo: r.equipo,
          Cantidad: r.valor,
          Detalle: r.detalle,
        })),
        ...datos.mejoresSacadores.map((r, i) => ({
          Fundamento: "Saques (Aces)",
          Puesto: i + 1,
          Jugador: r.nombre,
          Equipo: r.equipo,
          Cantidad: r.valor,
          Detalle: r.detalle,
        })),
      ];
      agregar("Remates - Bloqueos - Aces", especialistas);

      agregar(
        "Sanciones FIVB Jugadores",
        datos.sancionesJugadores.map((r, i) => ({
          Puesto: i + 1,
          Jugador: r.nombre,
          Equipo: r.equipo,
          "Índice FIVB": r.valor,
          Detalle: r.detalle,
        }))
      );

      agregar(
        "Equipos más efectivos",
        datos.equiposMasEfectivos.map((r, i) => ({
          Puesto: i + 1,
          Equipo: r.equipo,
          Club: r.club,
          "Pts Federativos": r.valor,
          "Sets y Puntos": r.detalle,
        }))
      );

      agregar(
        "Fair Play FIVB",
        datos.clubesFairPlay.map((r, i) => ({
          Puesto: i + 1,
          Equipo: r.equipo,
          Club: r.club,
          "Índice FIVB": r.valor,
          Detalle: r.detalle,
        }))
      );

      agregar(
        "Sanciones FIVB Equipos",
        datos.sancionesEquipos.map((r, i) => ({
          Puesto: i + 1,
          Equipo: r.equipo,
          Club: r.club,
          "Total Sanciones": r.valor,
          Detalle: r.detalle,
        }))
      );

      const torneo = filtros.torneos.find((t) => t.id === competitionId);
      const sufijo = [torneo?.nombre, temporada].filter(Boolean).join(" - ");
      const nombreArchivo =
        `estadisticas-fvf-voley${sufijo ? ` - ${sufijo}` : ""}.xlsx`
          .toLowerCase()
          .replace(/\s+/g, "-");

      await writeXlsxFile(hojas, { fontFamily: "Arial", fontSize: 11 }).toFile(nombreArchivo);
    } catch {
      setError("No se pudo generar el Excel. Probá de nuevo.");
    } finally {
      setExportando(false);
    }
  };

  const { kpis } = datos;
  const maxPartidos = Math.max(1, ...datos.evolucion.map((p) => p.partidos));
  const usaSetsEnGrafico = datos.evolucion.some((p) => p.sets > 0);
  const maxSecundario = Math.max(
    1,
    ...datos.evolucion.map((p) => (usaSetsEnGrafico ? p.sets : p.puntos))
  );
  const hayFundamentos = kpis.remates + kpis.bloqueos + kpis.aces > 0;

  const tarjetaKpi = (
    titulo: string,
    valor: string,
    detalle: string,
    Icono: typeof Users,
    colorIcono: string
  ) => (
    <div
      key={titulo}
      className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex items-center gap-3 min-w-0"
    >
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
        style={{ backgroundColor: `${colorIcono}14`, color: colorIcono }}
      >
        <Icono className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest block truncate">
          {titulo}
        </span>
        <span className="text-lg font-serif font-black text-[#1A2A44] block leading-tight truncate">
          {valor}
        </span>
        <span className="text-[10px] text-slate-400 font-semibold block truncate">{detalle}</span>
      </div>
    </div>
  );

  const tablaJugadores = (
    titulo: string,
    Icono: typeof Trophy,
    color: string,
    filas: RankingJugador[],
    columna: string,
    vacioTexto = "Todavía no hay datos con este filtro."
  ) => (
    <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
      <h3 className="px-5 py-4 font-serif text-base font-black text-[#1A2A44] flex items-center gap-2 border-b border-slate-100">
        <Icono className="w-5 h-5 shrink-0" style={{ color }} /> {titulo}
      </h3>
      {filas.length === 0 ? (
        <p className="px-5 py-6 text-xs text-slate-400 font-semibold">{vacioTexto}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[9px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-100">
                <th className="text-left px-5 py-2 w-8">#</th>
                <th className="text-left px-2 py-2">Jugador</th>
                <th className="text-left px-2 py-2 hidden sm:table-cell">Equipo</th>
                <th className="text-right px-5 py-2">{columna}</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((r, i) => (
                <tr key={r.jugadorId} className="border-b border-slate-50 last:border-0">
                  <td className="px-5 py-2.5">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black ${
                        i === 0
                          ? "bg-[#F97316] text-white"
                          : i < 3
                            ? "bg-orange-100 text-[#F97316]"
                            : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      {i + 1}
                    </span>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="font-bold text-[#1A2A44] block">{r.nombre}</span>
                    <span className="text-[10px] text-slate-400 sm:hidden">{r.equipo}</span>
                  </td>
                  <td className="px-2 py-2.5 text-xs text-slate-500 hidden sm:table-cell">
                    {r.equipo}
                  </td>
                  <td className="px-5 py-2.5 text-right whitespace-nowrap">
                    <span className="font-black text-[#1A2A44]">{r.valor}</span>
                    <span className="block text-[10px] text-slate-400">{r.detalle}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const tablaClubes = (
    titulo: string,
    Icono: typeof Trophy,
    color: string,
    filas: RankingClub[],
    columna: string,
    invertido = false
  ) => (
    <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
      <h3 className="px-5 py-4 font-serif text-base font-black text-[#1A2A44] flex items-center gap-2 border-b border-slate-100">
        <Icono className="w-5 h-5 shrink-0" style={{ color }} /> {titulo}
      </h3>
      {filas.length === 0 ? (
        <p className="px-5 py-6 text-xs text-slate-400 font-semibold">
          Todavía no hay datos con este filtro.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[9px] font-black uppercase tracking-widest text-slate-400 border-b border-slate-100">
                <th className="text-left px-5 py-2 w-8">#</th>
                <th className="text-left px-2 py-2">Equipo</th>
                <th className="text-left px-2 py-2 hidden sm:table-cell">Club</th>
                <th className="text-right px-5 py-2">{columna}</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((r, i) => (
                <tr key={r.teamId} className="border-b border-slate-50 last:border-0">
                  <td className="px-5 py-2.5">
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black ${
                        i === 0
                          ? invertido
                            ? "bg-emerald-500 text-white"
                            : "bg-[#F97316] text-white"
                          : i < 3
                            ? invertido
                              ? "bg-emerald-100 text-emerald-600"
                              : "bg-orange-100 text-[#F97316]"
                            : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      {i + 1}
                    </span>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="font-bold text-[#1A2A44] block">{r.equipo}</span>
                    <span className="text-[10px] text-slate-400 sm:hidden">{r.club}</span>
                  </td>
                  <td className="px-2 py-2.5 text-xs text-slate-500 hidden sm:table-cell">
                    {r.club}
                  </td>
                  <td className="px-5 py-2.5 text-right whitespace-nowrap">
                    <span className="font-black text-[#1A2A44]">{r.valor}</span>
                    <span className="block text-[10px] text-slate-400">{r.detalle}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const etiquetaRama = (rama: string | null | undefined) => {
    if (!rama) return "";
    return ETIQUETA_RAMA[rama as RamaCompetencia] ?? rama;
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Filtros + exportar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200/80 rounded-xl px-3 py-2 shadow-sm max-w-full">
          <Filter className="w-4 h-4 text-slate-400 shrink-0" />
          <select
            value={temporada}
            onChange={(e) => cambiarTemporada(e.target.value)}
            className="text-xs font-bold text-[#1A2A44] bg-transparent focus:outline-none"
          >
            <option value="">Todas las temporadas</option>
            {filtros.temporadas.map((t) => (
              <option key={t} value={t}>
                Temporada {t}
              </option>
            ))}
          </select>
          <span className="w-px h-4 bg-slate-200 hidden sm:inline-block" />
          <select
            value={competitionId}
            onChange={(e) => cambiarTorneo(e.target.value)}
            className="text-xs font-bold text-[#1A2A44] bg-transparent focus:outline-none max-w-[200px] sm:max-w-none"
          >
            <option value="">Todos los torneos</option>
            {filtros.torneos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
                {t.categoria ? ` · ${t.categoria}` : ""}
                {t.rama ? ` · ${etiquetaRama(t.rama)}` : ""} ({t.temporada})
              </option>
            ))}
          </select>
          {cargando && <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" />}
        </div>
        <button
          type="button"
          onClick={exportarExcel}
          disabled={exportando}
          className="ml-auto px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-widest transition flex items-center gap-1.5 disabled:opacity-60"
        >
          {exportando ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <FileSpreadsheet className="w-4 h-4" />
          )}
          Exportar Excel
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-xs font-bold">
          <CircleAlert className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {/* KPIs Voleibol FVF */}
      <div
        className={`grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 transition-opacity ${cargando ? "opacity-50" : ""}`}
      >
        {tarjetaKpi(
          "Jugadores",
          String(kpis.jugadores),
          "activos en la federación",
          Users,
          "#2563EB"
        )}
        {tarjetaKpi("Clubes", String(kpis.clubes), "habilitados", Store, "#0F766E")}
        {tarjetaKpi(
          "Partidos",
          String(kpis.partidosJugados),
          `${kpis.setsJugados} sets disputados`,
          Trophy,
          "#7C3AED"
        )}
        {tarjetaKpi(
          "Puntos",
          String(kpis.puntosAnotados),
          hayFundamentos
            ? `${kpis.remates} Rem · ${kpis.bloqueos} Bloq · ${kpis.aces} Ace`
            : "tantos registrados",
          TrendingUp,
          "#F97316"
        )}
        {tarjetaKpi(
          "Advertencias",
          String(kpis.advertencias),
          "sanción FIVB (amarilla)",
          CircleAlert,
          "#EAB308"
        )}
        {tarjetaKpi(
          "Castigos / Expuls.",
          String(kpis.castigos + kpis.expulsionesSet + kpis.descalificaciones),
          `${kpis.castigos} Cast · ${kpis.expulsionesSet} Exp · ${kpis.descalificaciones} Desc`,
          CircleAlert,
          "#DC2626"
        )}
        {tarjetaKpi(
          "Planillas",
          String(kpis.planillasAprobadas),
          "aprobadas",
          ClipboardList,
          "#1A2A44"
        )}
        {tarjetaKpi(
          "Recaudación",
          dinero(kpis.recaudacion),
          `${kpis.pasesCompletados} pases completados`,
          Banknote,
          "#059669"
        )}
      </div>

      {/* Evolución 6 meses */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm">
        <h3 className="font-serif text-base font-black text-[#1A2A44] mb-4 flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-[#F97316]" /> Evolución — últimos 6 meses
        </h3>
        <div className="grid grid-cols-6 gap-2">
          {datos.evolucion.map((p) => {
            const valSec = usaSetsEnGrafico ? p.sets : p.puntos;
            return (
              <div key={p.mes} className="flex flex-col items-center gap-1 min-w-0">
                <div className="flex items-end gap-1 h-28 w-full justify-center">
                  <div
                    className="w-3 sm:w-5 bg-[#1A2A44]/85 rounded-t min-h-[2px]"
                    style={{ height: `${(p.partidos / maxPartidos) * 100}%` }}
                    title={`${p.partidos} partidos`}
                  />
                  <div
                    className="w-3 sm:w-5 bg-[#F97316]/85 rounded-t min-h-[2px]"
                    style={{ height: `${(valSec / maxSecundario) * 100}%` }}
                    title={`${p.sets} sets · ${p.puntos} puntos`}
                  />
                </div>
                <span className="text-[10px] font-bold text-slate-400 capitalize">{p.etiqueta}</span>
                <span className="text-[9px] font-black text-slate-500 text-center">
                  {p.partidos} PJ · {usaSetsEnGrafico ? `${p.sets} S` : `${p.puntos} Pts`}
                </span>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-4 mt-3 justify-center">
          <span className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#1A2A44]/85" /> Partidos jugados
          </span>
          <span className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#F97316]/85" />{" "}
            {usaSetsEnGrafico ? "Sets disputados" : "Puntos anotados"}
          </span>
        </div>
      </div>

      {/* Rankings principales de jugadores */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {tablaJugadores(
          "Máximos Anotadores",
          Trophy,
          "#F97316",
          datos.maximosAnotadores,
          "Puntos"
        )}
        {tablaJugadores(
          "Sanciones FIVB (Jugadores)",
          Shield,
          "#DC2626",
          datos.sancionesJugadores,
          "Índice FIVB"
        )}
      </div>

      {/* Especialistas por Fundamento de Voleibol */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {tablaJugadores(
          "Mejores Rematadores",
          Flame,
          "#059669",
          datos.mejoresRematadores,
          "Remates",
          "Sin remates cargados todavía en este filtro."
        )}
        {tablaJugadores(
          "Mejores Bloqueadores",
          Target,
          "#2563EB",
          datos.mejoresBloqueadores,
          "Bloqueos",
          "Sin bloqueos cargados todavía en este filtro."
        )}
        {tablaJugadores(
          "Mejores Sacadores (Aces)",
          Zap,
          "#F97316",
          datos.mejoresSacadores,
          "Aces",
          "Sin saques ace cargados todavía en este filtro."
        )}
      </div>

      {/* Rankings de equipos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {tablaClubes(
          "Equipos más efectivos (Sets / Puntos)",
          Medal,
          "#F97316",
          datos.equiposMasEfectivos,
          "PTS"
        )}
        {tablaClubes(
          "Fair Play FIVB",
          ShieldCheck,
          "#059669",
          datos.clubesFairPlay,
          "Índice FIVB",
          true
        )}
        {tablaClubes(
          "Sanciones FIVB por Equipo",
          Shield,
          "#DC2626",
          datos.sancionesEquipos,
          "Sanciones"
        )}
      </div>

      <p className="text-[10px] text-slate-400 text-center pb-2">
        Fair Play FIVB: 1 pt Advertencia · 2 pts Castigo · 3 pts Expulsión de set · 4 pts
        Descalificación, por partido jugado (mínimo 3 partidos). Menos puntos = mejor conducta.
        Por política de privacidad FVF, los errores individuales no se exponen en rankings globales.
      </p>
    </div>
  );
}
