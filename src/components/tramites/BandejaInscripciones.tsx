"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Inbox,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Search,
  ExternalLink,
  Loader2,
  FileText,
  Clock,
  CheckCircle2,
  UserCheck,
  DollarSign,
  Receipt,
  X,
  CreditCard,
} from "lucide-react";
import type {
  BandejaInscripcionesData,
  InscripcionJugadorTramite,
} from "@/lib/actions/tramites.actions";
import {
  cambiarEstadoInscripcionJugador,
  resolverInscripcionConTesoreriaAction,
} from "@/lib/actions/tramites.actions";
import { obtenerUrlDocumento } from "@/lib/actions/documentos.actions";
import { DOCUMENTOS_INSCRIPCION, calcularEdad } from "@/lib/core/rules/jugadoresRules";
import { formatoPesos } from "@/lib/core/tesoreria/money";
import { InputPesosAr } from "@/components/tesoreria/InputPesosAr";
import Link from "next/link";

type FiltroTab = "todos" | "pendiente" | "en_deuda" | "activo" | "denegado";

export function BandejaInscripciones({ data }: { data: BandejaInscripcionesData }) {
  const router = useRouter();
  const [tab, setTab] = useState<FiltroTab>(
    data.kpis.pendientes > 0 ? "pendiente" : "todos"
  );
  const [busqueda, setBusqueda] = useState("");
  const [procesandoId, setProcesandoId] = useState<string | null>(null);
  const [abriendoDoc, setAbriendoDoc] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Modal de resolución financiera y habilitación (para futuras inscripciones con arancel)
  const [modalJugador, setModalJugador] = useState<InscripcionJugadorTramite | null>(null);
  const [montoCobrar, setMontoCobrar] = useState<number>(0);
  const [metodoCobro, setMetodoCobro] = useState<"transferencia" | "efectivo" | "deposito">(
    "transferencia"
  );
  const [origenCobro, setOrigenCobro] = useState<
    "club_comprobante" | "caja_presencial" | "conciliacion_bancaria"
  >("club_comprobante");
  const [fechaVencSaldo, setFechaVencSaldo] = useState<string>("");
  const [motivoResolucion, setMotivoResolucion] = useState<string>("");
  const [errorModal, setErrorModal] = useState<string | null>(null);

  function abrirModalGestionTesoreria(item: InscripcionJugadorTramite) {
    setErrorModal(null);
    setError(null);
    setMensaje(null);
    setModalJugador(item);
    // Si ya tiene cargo generado, sugerir 0 (o puede elegir cobrar el saldo restante);
    // si es primera revisión sin cargo aún, pre-cargar el monto informado por el club.
    const sugerido = item.inscripcionChargeId
      ? 0
      : Math.min(item.saldoPendiente, item.inscripcionMontoInformado || 0);
    setMontoCobrar(sugerido);
    setMetodoCobro("transferencia");
    setOrigenCobro(item.documents.comprobante_federacion ? "club_comprobante" : "caja_presencial");
    setFechaVencSaldo("");
    setMotivoResolucion("");
  }

  function ejecutarResolucionConTesoreria(
    nuevoEstado: "activo" | "en_deuda" | "pendiente"
  ) {
    if (!modalJugador) return;
    setErrorModal(null);
    setProcesandoId(modalJugador.playerId);

    startTransition(async () => {
      const res = await resolverInscripcionConTesoreriaAction({
        playerId: modalJugador.playerId,
        nuevoEstado,
        montoCobrarAhora: montoCobrar,
        generarCargoPendiente: true,
        metodo: metodoCobro,
        origenCobro,
        fechaVencimiento: fechaVencSaldo || null,
        motivo: motivoResolucion || undefined,
      });
      setProcesandoId(null);

      if (!res.ok) {
        setErrorModal(res.error ?? "No se pudo procesar la resolución.");
        return;
      }

      const reciboTxt = res.recibo ? ` · Recibo ${res.recibo}` : "";
      const saldoTxt =
        res.saldoRestante && res.saldoRestante > 0
          ? ` · Saldo pendiente: ${formatoPesos(res.saldoRestante)}`
          : "";
      const etiquetaEstado =
        nuevoEstado === "activo"
          ? "aprobado (Activo)"
          : nuevoEstado === "en_deuda"
            ? "habilitado en deuda"
            : "mantenido en revisión (cargo generado)";

      setMensaje(`✅ ${modalJugador.nombreCompleto} fue ${etiquetaEstado}${reciboTxt}${saldoTxt}.`);
      setModalJugador(null);
      router.refresh();
    });
  }

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return data.inscripciones.filter((item) => {
      if (tab !== "todos" && item.status !== tab) return false;
      if (q) {
        const blob = `${item.nombreCompleto} ${item.dni} ${item.clubNombre} ${item.categoriaNombre}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
  }, [data.inscripciones, tab, busqueda]);

  async function handleVerDocumento(ruta: string, claveDoc: string, playerId: string) {
    const key = `${playerId}-${claveDoc}`;
    setAbriendoDoc(key);
    setError(null);
    try {
      const res = await obtenerUrlDocumento(ruta);
      if (res.ok && res.url) {
        window.open(res.url, "_blank");
      } else {
        setError(res.error ?? "No se pudo abrir el documento.");
      }
    } catch {
      setError("Error al solicitar el enlace al archivo.");
    } finally {
      setAbriendoDoc(null);
    }
  }

  function handleCambiarEstado(
    jugador: InscripcionJugadorTramite,
    nuevoEstado: "activo" | "en_deuda" | "denegado" | "pendiente"
  ) {
    if (jugador.status === nuevoEstado) return;
    setProcesandoId(jugador.playerId);
    setError(null);
    setMensaje(null);

    startTransition(async () => {
      const res = await cambiarEstadoInscripcionJugador(jugador.playerId, nuevoEstado);
      setProcesandoId(null);
      if (!res.ok) {
        setError(res.error ?? "Error al actualizar estado.");
      } else {
        const nombresAccion: Record<string, string> = {
          activo: "aprobado (activo)",
          en_deuda: "puesto en deuda (activo temporal)",
          denegado: "denegado",
          pendiente: "puesto en revisión",
        };
        setMensaje(`✅ ${jugador.nombreCompleto} fue ${nombresAccion[nuevoEstado]}.`);
        router.refresh();
      }
    });
  }

  const KPIS = [
    {
      id: "pendiente" as FiltroTab,
      label: "Pendientes de revisión",
      sublabel: "Esperando decisión de la federación",
      valor: data.kpis.pendientes,
      icono: Clock,
      color: "text-amber-800 bg-amber-50 border-amber-200",
      activoColor: "ring-2 ring-amber-500",
    },
    {
      id: "en_deuda" as FiltroTab,
      label: "En deuda (temporal)",
      sublabel: "Habilitados hasta cierre de período",
      valor: data.kpis.enDeuda,
      icono: AlertTriangle,
      color: "text-orange-800 bg-orange-50 border-orange-200",
      activoColor: "ring-2 ring-orange-500",
    },
    {
      id: "activo" as FiltroTab,
      label: "Aprobados (activos)",
      sublabel: "Habilitados para planillas de juego",
      valor: data.kpis.activos,
      icono: UserCheck,
      color: "text-green-800 bg-green-50 border-green-200",
      activoColor: "ring-2 ring-green-600",
    },
    {
      id: "denegado" as FiltroTab,
      label: "Denegados",
      sublabel: "Rechazados por la federación",
      valor: data.kpis.denegados,
      icono: XCircle,
      color: "text-red-800 bg-red-50 border-red-200",
      activoColor: "ring-2 ring-red-500",
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* KPIs superiores */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {KPIS.map((k) => (
          <button
            key={k.id}
            type="button"
            onClick={() => setTab(k.id)}
            className={`text-left p-4 rounded-2xl border transition shadow-sm flex flex-col justify-between ${k.color
              } ${tab === k.id ? `${k.activoColor} shadow-md` : "hover:shadow"}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">{k.label}</span>
              <k.icono className="w-4 h-4 shrink-0 opacity-80" />
            </div>
            <div className="mt-2">
              <span className="text-2xl font-black">{k.valor}</span>
              <p className="text-[10px] opacity-75 mt-0.5 line-clamp-1">{k.sublabel}</p>
            </div>
          </button>
        ))}
      </div>

      {/* Alertas */}
      {mensaje && (
        <div className="p-3 bg-green-50 text-green-800 border border-green-200 rounded-xl text-xs font-bold flex items-center justify-between animate-in fade-in">
          <span>{mensaje}</span>
          <button
            type="button"
            onClick={() => setMensaje(null)}
            className="text-green-600 hover:text-green-800 text-xs ml-2"
          >
            ✕
          </button>
        </div>
      )}
      {error && (
        <div className="p-3 bg-red-50 text-red-800 border border-red-200 rounded-xl text-xs font-bold flex items-center justify-between animate-in fade-in">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-600 hover:text-red-800 text-xs ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Barra de pestañas y búsqueda */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setTab("todos")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${tab === "todos"
                ? "bg-[#1A2A44] text-white"
                : "text-slate-600 hover:bg-slate-100"
              }`}
          >
            Todos ({data.kpis.total})
          </button>
          <button
            type="button"
            onClick={() => setTab("pendiente")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${tab === "pendiente"
                ? "bg-amber-500 text-white"
                : "text-slate-600 hover:bg-slate-100"
              }`}
          >
            Pendientes ({data.kpis.pendientes})
          </button>
          <button
            type="button"
            onClick={() => setTab("en_deuda")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${tab === "en_deuda"
                ? "bg-orange-500 text-white"
                : "text-slate-600 hover:bg-slate-100"
              }`}
          >
            En deuda ({data.kpis.enDeuda})
          </button>
          <button
            type="button"
            onClick={() => setTab("activo")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${tab === "activo"
                ? "bg-green-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
              }`}
          >
            Aprobados ({data.kpis.activos})
          </button>
          <button
            type="button"
            onClick={() => setTab("denegado")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${tab === "denegado"
                ? "bg-red-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
              }`}
          >
            Denegados ({data.kpis.denegados})
          </button>
        </div>

        <div className="relative min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por jugador, DNI o club…"
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-[#F97316]"
          />
        </div>
      </div>

      {/* Lista de inscripciones */}
      {filtradas.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2 shadow-sm">
          <Inbox className="w-8 h-8 opacity-40" />
          <p className="font-bold text-sm text-[#1A2A44]">
            No hay trámites de inscripción en esta sección
          </p>
          <p className="text-xs max-w-sm">
            {busqueda
              ? "No se encontraron jugadores que coincidan con la búsqueda."
              : "Cuando los clubes inscriban jugadores, aparecerán acá para su revisión."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filtradas.map((item) => {
            const edad = item.fechaNacimiento ? calcularEdad(item.fechaNacimiento) : null;
            const esProcesando = procesandoId === item.playerId;

            return (
              <div
                key={item.playerId}
                className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm hover:shadow transition flex flex-col gap-4"
              >
                {/* Cabecera del jugador */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.fotoUrl ?? "/jugador-default.png"}
                      alt={`Foto de ${item.nombreCompleto}`}
                      className="w-12 h-12 rounded-2xl object-cover border border-slate-200 bg-slate-100 shrink-0"
                    />
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-serif text-base font-bold text-[#1A2A44]">
                          {item.nombreCompleto}
                        </h3>
                        <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-semibold">
                          DNI {item.dni}
                        </span>
                        {item.status === "pendiente" && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200">
                            PENDIENTE FVF
                          </span>
                        )}
                        {item.status === "en_deuda" && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-orange-100 text-orange-900 border border-orange-200">
                            EN DEUDA (TEMPORAL)
                          </span>
                        )}
                        {item.status === "activo" && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-green-100 text-green-800 border border-green-200">
                            HABILITADO / ACTIVO
                          </span>
                        )}
                        {item.status === "denegado" && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-red-100 text-red-800 border border-red-200">
                            DENEGADO
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        <span className="font-bold text-slate-700">{item.clubNombre}</span> ·
                        Plantel {item.categoriaNombre}
                        {edad !== null ? ` · ${edad} años` : ""}
                        {item.createdAt && (
                          <span className="text-slate-400">
                            {" "}
                            · Inscrito el {new Date(item.createdAt).toLocaleDateString("es-AR")}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Estado resumen de documentación */}
                  <div className="text-right">
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-xl inline-flex items-center gap-1 ${item.documentosCargados >= 4
                          ? "bg-green-50 text-green-800 border border-green-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {item.documentosCargados}/4 documentos
                    </span>
                  </div>
                </div>

                {/* Revisión de documentos que subió el club */}
                <div className="bg-slate-50 border border-slate-100 rounded-xl p-3.5">
                  <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-2.5">
                    Documentos del jugador para revisión federativa:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {DOCUMENTOS_INSCRIPCION.map((doc) => {
                      const ruta = item.documents[doc.clave];
                      const estaAbriendo = abriendoDoc === `${item.playerId}-${doc.clave}`;

                      return (
                        <div
                          key={doc.clave}
                          className={`p-2.5 rounded-xl border flex flex-col justify-between gap-1.5 ${ruta
                              ? "bg-white border-green-200 text-green-950"
                              : "bg-white/60 border-amber-200 text-amber-900"
                            }`}
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span className="text-[11px] font-bold leading-tight">
                              {doc.nombre}
                            </span>
                            {ruta ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-green-600 shrink-0 mt-0.5" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                            )}
                          </div>

                          {ruta ? (
                            <button
                              type="button"
                              disabled={estaAbriendo}
                              onClick={() => handleVerDocumento(ruta, doc.clave, item.playerId)}
                              className="text-[10px] font-bold text-slate-700 bg-slate-100 hover:bg-[#1A2A44] hover:text-white px-2 py-1 rounded-lg transition flex items-center justify-center gap-1 self-start mt-1 disabled:opacity-60"
                            >
                              {estaAbriendo ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" /> Abriendo…
                                </>
                              ) : (
                                <>
                                  <ExternalLink className="w-3 h-3" /> Ver documento
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded self-start mt-1">
                              Pendiente de carga
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Bloque Financiero y Tesorería (solo inscripciones con arancel configurado) */}
                {item.inscripcionArancel !== null && item.inscripcionArancel > 0 && (
                  <div className="bg-orange-50/50 border border-orange-200/80 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-black text-[#1A2A44]">
                        <DollarSign className="w-4 h-4 text-[#F97316]" />
                        Arancel {item.categoriaNombre}:{" "}
                        <span className="font-mono">{formatoPesos(item.inscripcionArancel)}</span>
                      </span>

                      {!item.inscripcionChargeId && item.inscripcionMontoInformado > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-white border border-orange-200 text-orange-900 font-semibold text-[11px]">
                          Informado por club:{" "}
                          <b className="font-mono">{formatoPesos(item.inscripcionMontoInformado)}</b>
                        </span>
                      )}

                      {item.inscripcionChargeId && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold text-[11px] inline-flex items-center gap-1">
                          <Receipt className="w-3 h-3" />
                          Cobrado en Tesorería:{" "}
                          <b className="font-mono">{formatoPesos(item.pagadoTesoreria)}</b>
                          {item.ultimoRecibo && (
                            <span className="text-[10px] text-emerald-700">
                              ({item.ultimoRecibo})
                            </span>
                          )}
                        </span>
                      )}

                      {item.enRevisionTesoreria > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-200 text-amber-900 font-bold text-[11px]">
                          Comprobante en revisión Tesorería:{" "}
                          {formatoPesos(item.enRevisionTesoreria)}
                        </span>
                      )}

                      <span
                        className={`px-2.5 py-0.5 rounded-md font-mono font-black text-[11px] border ${
                          item.saldoPendiente === 0 && item.inscripcionChargeId
                            ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                            : "bg-amber-100 text-amber-900 border-amber-200"
                        }`}
                      >
                        {item.saldoPendiente === 0 && item.inscripcionChargeId
                          ? "Saldado ($ 0)"
                          : `Saldo pendiente: ${formatoPesos(
                              item.inscripcionChargeId
                                ? item.saldoPendiente
                                : item.inscripcionArancel
                            )}`}
                      </span>
                    </div>

                    {item.inscripcionChargeId && (
                      <Link
                        href="/admin/tesoreria"
                        className="text-[11px] font-bold text-[#F97316] hover:underline flex items-center gap-1"
                      >
                        Ver en Tesorería <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                  </div>
                )}

                {/* Acciones de la administración */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="text-xs text-slate-500">
                    {item.status === "pendiente" && (
                      <span className="text-amber-800 font-semibold flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-amber-600" />
                        Esperando decisión de la federación para habilitar en planillas.
                      </span>
                    )}
                    {item.status === "en_deuda" && (
                      <span className="text-orange-800 font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-orange-600" />
                        Habilitado con deuda: puede formar parte del plantel en encuentros mientras salda el cargo.
                      </span>
                    )}
                    {item.status === "activo" && (
                      <span className="text-green-800 font-semibold flex items-center gap-1.5">
                        <CheckCircle className="w-4 h-4 text-green-600" />
                        Habilitado reglamentariamente. Puede disputar partidos.
                      </span>
                    )}
                    {item.status === "denegado" && (
                      <span className="text-red-800 font-semibold flex items-center gap-1.5">
                        <XCircle className="w-4 h-4 text-red-600" />
                        Inscripción denegada. Bloqueado para planillas de juego.
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {item.inscripcionArancel !== null && item.inscripcionArancel > 0 ? (
                      <>
                        {/* Botón unificado de Tesorería + Habilitación para futuras inscripciones */}
                        <button
                          type="button"
                          disabled={esProcesando}
                          onClick={() => abrirModalGestionTesoreria(item)}
                          className="px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 bg-[#1A2A44] hover:bg-[#1A2A44]/90 text-white shadow-sm transition"
                          title="Registrar cobro, generar cargo por saldo pendiente y definir habilitación"
                        >
                          <CreditCard className="w-3.5 h-3.5 text-[#F97316]" />
                          {item.saldoPendiente > 0 || !item.inscripcionChargeId
                            ? "Gestionar cobro y habilitar"
                            : item.status === "activo"
                              ? "Ver cobro"
                              : "Aprobar (Saldado)"}
                        </button>

                        <button
                          type="button"
                          disabled={esProcesando || item.status === "denegado"}
                          onClick={() => handleCambiarEstado(item, "denegado")}
                          className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition ${
                            item.status === "denegado"
                              ? "bg-red-100 text-red-800 border border-red-300 opacity-60 cursor-default"
                              : "bg-red-600 hover:bg-red-700 text-white shadow-sm hover:shadow"
                          }`}
                          title="Denegar inscripción del jugador (no podrá jugar)"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {item.status === "denegado" ? "Denegado" : "Denegar"}
                        </button>
                      </>
                    ) : (
                      <>
                        {/* Jugadores históricos o categorías sin arancel: flujo directo */}
                        <button
                          type="button"
                          disabled={esProcesando || item.status === "activo"}
                          onClick={() => handleCambiarEstado(item, "activo")}
                          className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition ${
                            item.status === "activo"
                              ? "bg-green-100 text-green-800 border border-green-300 opacity-60 cursor-default"
                              : "bg-green-600 hover:bg-green-700 text-white shadow-sm hover:shadow"
                          }`}
                          title="Aprobar jugador para que pueda jugar en planillas"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          {item.status === "activo" ? "Aprobado" : "Aprobar"}
                        </button>

                        <button
                          type="button"
                          disabled={esProcesando || item.status === "en_deuda"}
                          onClick={() => handleCambiarEstado(item, "en_deuda")}
                          className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition ${
                            item.status === "en_deuda"
                              ? "bg-orange-100 text-orange-900 border border-orange-300 opacity-60 cursor-default"
                              : "bg-orange-500 hover:bg-orange-600 text-white shadow-sm hover:shadow"
                          }`}
                          title="Habilitar temporalmente con deuda hasta el cierre del período"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {item.status === "en_deuda" ? "En deuda" : "Colocar en deuda"}
                        </button>

                        <button
                          type="button"
                          disabled={esProcesando || item.status === "denegado"}
                          onClick={() => handleCambiarEstado(item, "denegado")}
                          className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition ${
                            item.status === "denegado"
                              ? "bg-red-100 text-red-800 border border-red-300 opacity-60 cursor-default"
                              : "bg-red-600 hover:bg-red-700 text-white shadow-sm hover:shadow"
                          }`}
                          title="Denegar inscripción del jugador (no podrá jugar)"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {item.status === "denegado" ? "Denegado" : "Denegar"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Cobro en Tesorería + Habilitación FVF */}
      {modalJugador && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Gestionar cobro y habilitación del jugador"
        >
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 flex flex-col gap-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#F97316]/10 text-[#F97316] flex items-center justify-center shrink-0">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-serif text-lg font-black text-[#1A2A44]">
                    {modalJugador.nombreCompleto}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {modalJugador.clubNombre} · {modalJugador.categoriaNombre} · DNI{" "}
                    {modalJugador.dni}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalJugador(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Resumen económico */}
            {(() => {
              const arancel = modalJugador.inscripcionArancel ?? 0;
              const yaPagado = modalJugador.pagadoTesoreria;
              const pendienteAntes = modalJugador.inscripcionChargeId
                ? modalJugador.saldoPendiente
                : arancel;
              const saldoLuego = Math.max(
                0,
                Math.round((pendienteAntes - montoCobrar) * 100) / 100
              );
              const cargandoEste = procesandoId === modalJugador.playerId;

              return (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">
                        Arancel
                      </span>
                      <span className="text-sm font-mono font-black text-[#1A2A44]">
                        {formatoPesos(arancel)}
                      </span>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                        Ya en Tesorería
                      </span>
                      <span className="text-sm font-mono font-black text-emerald-800">
                        {formatoPesos(yaPagado)}
                      </span>
                    </div>
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold text-amber-800 uppercase block">
                        Saldo actual
                      </span>
                      <span className="text-sm font-mono font-black text-amber-900">
                        {formatoPesos(pendienteAntes)}
                      </span>
                    </div>
                  </div>

                  {!modalJugador.inscripcionChargeId &&
                    modalJugador.inscripcionMontoInformado > 0 && (
                      <div className="bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2.5 text-xs text-blue-900 flex items-center justify-between gap-2">
                        <span>
                          El club informó haber abonado{" "}
                          <b className="font-mono">
                            {formatoPesos(modalJugador.inscripcionMontoInformado)}
                          </b>{" "}
                          al inscribirlo.
                        </span>
                        {modalJugador.documents.comprobante_federacion && (
                          <button
                            type="button"
                            onClick={() =>
                              handleVerDocumento(
                                modalJugador.documents.comprobante_federacion,
                                "comprobante_federacion",
                                modalJugador.playerId
                              )
                            }
                            className="text-[11px] font-bold text-blue-800 underline shrink-0"
                          >
                            Ver comprobante
                          </button>
                        )}
                      </div>
                    )}

                  {pendienteAntes > 0 && (
                    <>
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-bold text-slate-700">
                            Monto cobrado a registrar ahora en Tesorería
                          </label>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => setMontoCobrar(pendienteAntes)}
                              className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            >
                              Todo ({formatoPesos(pendienteAntes)})
                            </button>
                            <button
                              type="button"
                              onClick={() => setMontoCobrar(0)}
                              className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200"
                            >
                              $ 0 (solo cargo)
                            </button>
                          </div>
                        </div>
                        <InputPesosAr
                          name="monto_cobrar_tramite"
                          value={montoCobrar}
                          onChange={setMontoCobrar}
                          min={0}
                          max={pendienteAntes}
                          placeholder="Ej: 15.000"
                        />
                      </div>

                      {montoCobrar > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="flex flex-col gap-1">
                            <label className="text-[11px] font-bold text-slate-600">
                              Medio de pago
                            </label>
                            <select
                              value={metodoCobro}
                              onChange={(e) =>
                                setMetodoCobro(
                                  e.target.value as "transferencia" | "efectivo" | "deposito"
                                )
                              }
                              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-[#1A2A44]"
                            >
                              <option value="transferencia">Transferencia bancaria</option>
                              <option value="efectivo">Efectivo</option>
                              <option value="deposito">Depósito bancario</option>
                            </select>
                          </div>

                          <div className="flex flex-col gap-1">
                            <label className="text-[11px] font-bold text-slate-600">
                              Origen en Tesorería
                            </label>
                            <select
                              value={origenCobro}
                              onChange={(e) =>
                                setOrigenCobro(
                                  e.target.value as
                                    | "club_comprobante"
                                    | "caja_presencial"
                                    | "conciliacion_bancaria"
                                )
                              }
                              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-[#1A2A44]"
                            >
                              <option value="club_comprobante">Comprobante del club</option>
                              <option value="caja_presencial">Caja presencial FVF</option>
                              <option value="conciliacion_bancaria">Conciliación bancaria</option>
                            </select>
                          </div>
                        </div>
                      )}

                      {saldoLuego > 0 && !modalJugador.inscripcionChargeId && (
                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-bold text-slate-600">
                            Fecha límite para abonar el saldo restante (opcional)
                          </label>
                          <input
                            type="date"
                            value={fechaVencSaldo}
                            onChange={(e) => setFechaVencSaldo(e.target.value)}
                            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-[#1A2A44]"
                          />
                        </div>
                      )}
                    </>
                  )}

                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] font-bold text-slate-600">
                      Observación interna / para el club (opcional)
                    </label>
                    <input
                      type="text"
                      value={motivoResolucion}
                      onChange={(e) => setMotivoResolucion(e.target.value)}
                      placeholder="Ej: 1er pago verificado; saldo pendiente para 2da cuota."
                      className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-[#1A2A44]"
                    />
                  </div>

                  {/* Previsualización clara del efecto en Tesorería y habilitación */}
                  <div
                    className={`rounded-2xl p-3.5 border text-xs leading-relaxed ${
                      saldoLuego === 0
                        ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                        : "bg-orange-50 border-orange-200 text-orange-950"
                    }`}
                  >
                    <p className="font-bold">
                      {saldoLuego === 0
                        ? "✓ Saldo restante luego de esta operación: $ 0 (Saldado)"
                        : `⚠️ Saldo pendiente luego de esta operación: ${formatoPesos(saldoLuego)}`}
                    </p>
                    <p className="text-[11px] mt-1 opacity-90">
                      {montoCobrar > 0
                        ? `Se emitirá un recibo oficial en Tesorería por ${formatoPesos(montoCobrar)}${
                            saldoLuego > 0
                              ? ` y quedará generado el cargo por los ${formatoPesos(
                                  saldoLuego
                                )} restantes para que el club lo pague desde Finanzas.`
                              : "."
                          }`
                        : saldoLuego > 0 && !modalJugador.inscripcionChargeId
                          ? `Se generará el cargo en Tesorería por ${formatoPesos(
                              saldoLuego
                            )} para que el club pueda abonarlo desde Finanzas.`
                          : "Solo se actualizará el estado reglamentario del jugador."}
                    </p>
                  </div>

                  {errorModal && (
                    <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs font-bold">
                      {errorModal}
                    </div>
                  )}

                  {/* Acciones de confirmación */}
                  <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
                    {saldoLuego === 0 ? (
                      <button
                        type="button"
                        disabled={cargandoEste}
                        onClick={() => ejecutarResolucionConTesoreria("activo")}
                        className="w-full py-2.5 px-4 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-black transition flex items-center justify-center gap-2 disabled:opacity-60"
                      >
                        {cargandoEste ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle className="w-4 h-4" />
                        )}
                        {montoCobrar > 0
                          ? `Registrar cobro (${formatoPesos(montoCobrar)}) y Aprobar Activo`
                          : "Aprobar Jugador (Activo)"}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={cargandoEste}
                          onClick={() => ejecutarResolucionConTesoreria("en_deuda")}
                          className="w-full py-2.5 px-4 rounded-xl bg-[#F97316] hover:bg-[#ea6a0a] text-white text-xs font-black transition flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                          {cargandoEste ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <AlertTriangle className="w-4 h-4" />
                          )}
                          {montoCobrar > 0
                            ? `Registrar cobro (${formatoPesos(
                                montoCobrar
                              )}) + Cargo saldo y Habilitar CON DEUDA`
                            : "Generar cargo en Tesorería y Habilitar CON DEUDA (Puede jugar)"}
                        </button>

                        <button
                          type="button"
                          disabled={cargandoEste}
                          onClick={() => ejecutarResolucionConTesoreria("pendiente")}
                          className="w-full py-2 px-4 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold transition flex items-center justify-center gap-2 disabled:opacity-60"
                        >
                          <Clock className="w-4 h-4" />
                          {montoCobrar > 0
                            ? `Registrar cobro (${formatoPesos(
                                montoCobrar
                              )}) + Cargo, pero mantener PENDIENTE (No juega aún)`
                            : "Generar cargo en Tesorería y mantener PENDIENTE (No juega aún)"}
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={cargandoEste}
                      onClick={() => setModalJugador(null)}
                      className="w-full py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
                    >
                      Cancelar
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}

