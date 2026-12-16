"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  AlertCircle,
  Camera,
  Cake,
  Save,
  FileText,
  CheckCircle2,
  XCircle,
  Upload,
  ExternalLink,
  Shirt,
  DollarSign,
} from "lucide-react";
import Link from "next/link";
import { subirFotoJugador, guardarNacimientoJugador } from "@/lib/actions/pases.actions";
import { guardarNumeroCamisetaJugador } from "@/lib/actions/equipos.actions";
import {
  subirDocumento,
  obtenerUrlDocumento,
  type TipoDocumento,
} from "@/lib/actions/documentos.actions";
import { DOCUMENTOS_INSCRIPCION, estadoJugadorInfo } from "@/lib/core/rules/jugadoresRules";
import { formatoPesos } from "@/lib/core/tesoreria/money";
import type { JugadorFila } from "./PlantelClubInteractivo";

/**
 * FICHA DEL JUGADOR (vista del club, Paso 10B)
 * El club completa y revisa los datos obligatorios de su jugador:
 *  · Foto (se ve en la planilla, en los pases y en la web pública)
 *  · Fecha de nacimiento (define su categoría y si es menor de edad)
 *  · Documentación de inscripción: DNI, CEMAD médico, CEMAD de autorización
 *    y comprobante de pago de federación (permite adjuntar los faltantes o ver los cargados)
 */
export function FichaJugadorClub({
  jugador,
  clubId,
}: {
  jugador: JugadorFila;
  clubId?: string;
}) {
  const router = useRouter();
  const inputFotoRef = useRef<HTMLInputElement>(null);
  const inputsDocRef = useRef<Record<string, HTMLInputElement | null>>({});
  const [fecha, setFecha] = useState(jugador.fechaNacimiento ?? "");
  const [numeroCamiseta, setNumeroCamiseta] = useState<string>(
    jugador.numeroCamiseta !== undefined && jugador.numeroCamiseta !== null
      ? String(jugador.numeroCamiseta)
      : ""
  );
  const [docSubiendo, setDocSubiendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  function guardarCamiseta() {
    setError(null);
    setOk(null);
    const num = numeroCamiseta.trim() === "" ? null : parseInt(numeroCamiseta, 10);
    if (num !== null && (isNaN(num) || num < 1 || num > 99)) {
      setError("El número de camiseta debe ser entre 1 y 99.");
      return;
    }
    startTransition(async () => {
      const res = await guardarNumeroCamisetaJugador(jugador.id, clubId, num);
      if (res.error) setError(res.error);
      else {
        setOk(num !== null ? `✅ Camiseta #${num} guardada.` : "✅ Camiseta removida.");
        router.refresh();
      }
    });
  }

  function subirFoto(archivo: File | null) {
    if (!archivo) return;
    setError(null);
    setOk(null);
    const formData = new FormData();
    formData.set("foto", archivo);
    startTransition(async () => {
      const res = await subirFotoJugador(jugador.id, formData);
      if (res.error) setError(res.error);
      else {
        setOk("✅ Foto actualizada.");
        router.refresh();
      }
    });
  }

  function guardarFecha() {
    setError(null);
    setOk(null);
    startTransition(async () => {
      const res = await guardarNacimientoJugador(jugador.id, fecha);
      if (res.error) setError(res.error);
      else {
        setOk("✅ Fecha de nacimiento guardada.");
        router.refresh();
      }
    });
  }

  async function handleSubirDoc(clave: TipoDocumento, archivo: File | null) {
    if (!archivo || !clubId) return;
    setError(null);
    setOk(null);
    setDocSubiendo(clave);
    const fd = new FormData();
    fd.append("archivo", archivo);
    const res = await subirDocumento(clubId, jugador.id, clave, fd);
    setDocSubiendo(null);
    if (!res.ok) {
      setError(res.error ?? "No se pudo subir el documento.");
    } else {
      setOk("✅ Documento subido correctamente.");
      router.refresh();
    }
  }

  async function handleVerDoc(clave: string) {
    const ruta = jugador.documents?.[clave];
    if (!ruta) return;
    setError(null);
    setDocSubiendo(clave);
    const res = await obtenerUrlDocumento(ruta);
    setDocSubiendo(null);
    if (res.ok && res.url) {
      window.open(res.url, "_blank");
    } else {
      setError(res.error ?? "No se pudo abrir el documento.");
    }
  }

  const cargados = new Set(jugador.documentosCargados ?? []);
  const cantRequeridos = DOCUMENTOS_INSCRIPCION.filter((d) => cargados.has(d.clave)).length;
  const infoEstado = estadoJugadorInfo(jugador.status);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {/* Foto del jugador */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
        <p className="text-[11px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5" /> Foto del jugador
        </p>
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={jugador.fotoUrl ?? "/jugador-default.png"}
            alt={`Foto de ${jugador.fullName}`}
            className="w-16 h-16 rounded-2xl object-cover border border-slate-200 bg-slate-100"
          />
          <div className="flex-1">
            <input
              ref={inputFotoRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => subirFoto(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              disabled={pendiente}
              onClick={() => inputFotoRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-[#1A2A44] text-white text-[11px] font-bold hover:bg-[#1A2A44]/90 transition disabled:opacity-50 flex items-center gap-1.5"
            >
              {pendiente ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              {jugador.fotoUrl ? "Cambiar foto" : "Subir foto"}
            </button>
            <p className="text-[10px] text-slate-400 mt-1.5">
              JPG, PNG o WebP · máx. 5 MB. Es pública: se muestra en planillas y transferencias.
            </p>
          </div>
        </div>
      </div>

      {/* Fecha de nacimiento */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
        <p className="text-[11px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
          <Cake className="w-3.5 h-3.5" /> Fecha de nacimiento
        </p>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={fecha}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setFecha(e.target.value)}
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F97316]/60"
          />
          <button
            type="button"
            disabled={pendiente || !fecha}
            onClick={guardarFecha}
            className="px-3.5 py-2 rounded-xl bg-[#F97316] text-white text-[11px] font-bold hover:bg-[#F97316]/90 transition disabled:opacity-50 flex items-center gap-1.5"
          >
            {pendiente ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Guardar
          </button>
        </div>
        <p className="text-[10px] text-slate-400">
          Obligatoria: define su categoría (solo puede inscribirse en la de su año de nacimiento) y,
          si es menor de 18, sus pases necesitan la firma de un tutor.
        </p>
      </div>

      {/* Número de camiseta / Dorsal */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3 sm:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Shirt className="w-3.5 h-3.5 text-[#F97316]" /> Número de Camiseta (Dorsal oficial)
          </p>
          {numeroCamiseta && (
            <span className="text-[11px] font-mono font-black text-[#F97316] bg-orange-50 px-2 py-0.5 rounded-md border border-orange-200">
              Camiseta actual: #{numeroCamiseta}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 max-w-md">
          <input
            type="number"
            min={1}
            max={99}
            value={numeroCamiseta}
            placeholder="Ej: 10 (1 a 99)"
            onChange={(e) => setNumeroCamiseta(e.target.value)}
            className="w-36 rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono font-bold text-[#1A2A44] focus:outline-none focus:ring-2 focus:ring-[#F97316]/60"
          />
          <button
            type="button"
            disabled={pendiente}
            onClick={guardarCamiseta}
            className="px-3.5 py-2 rounded-xl bg-[#1A2A44] text-white text-[11px] font-bold hover:bg-[#1A2A44]/90 transition disabled:opacity-50 flex items-center gap-1.5"
          >
            {pendiente ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Guardar dorsal
          </button>
        </div>
        <p className="text-[10px] text-slate-400">
          Número predeterminado en las planillas de juego y convocatorias del club. Los profesores pueden ajustarlo al convocar a cada partido y los árbitros durante el encuentro.
        </p>
      </div>

      {/* Estado económico de inscripción (solo futuras inscripciones con arancel) */}
      {jugador.inscripcionArancel !== null &&
        jugador.inscripcionArancel !== undefined &&
        jugador.inscripcionArancel > 0 && (
          <div className="bg-orange-50/60 border border-orange-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-black text-[#1A2A44] flex items-center gap-1.5">
                <DollarSign className="w-4 h-4 text-[#F97316]" />
                Arancel de inscripción:{" "}
                <span className="font-mono">{formatoPesos(jugador.inscripcionArancel)}</span>
              </span>
              {jugador.inscripcionChargeId ? (
                <>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-bold text-[11px]">
                    Abonado: {formatoPesos(jugador.inscripcionPagadoTesoreria ?? 0)}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${
                      (jugador.inscripcionSaldoTesoreria ?? 0) > 0
                        ? "bg-amber-100 text-amber-900"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {(jugador.inscripcionSaldoTesoreria ?? 0) > 0
                      ? `Saldo pendiente: ${formatoPesos(jugador.inscripcionSaldoTesoreria ?? 0)}`
                      : "Saldado ($ 0)"}
                  </span>
                </>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-white border border-orange-200 text-orange-900 font-semibold text-[11px]">
                  Informado al inscribir: {formatoPesos(jugador.inscripcionMontoInformado ?? 0)} (en revisión en Trámites)
                </span>
              )}
            </div>

            {jugador.inscripcionChargeId && (jugador.inscripcionSaldoTesoreria ?? 0) > 0 && (
              <Link
                href="/club/finanzas"
                className="px-3 py-1.5 rounded-xl bg-[#F97316] hover:bg-[#ea6a0a] text-white text-[11px] font-bold transition shadow-sm"
              >
                Abonar saldo en Finanzas →
              </Link>
            )}
          </div>
        )}

      {/* Checklist de documentación de inscripción */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3 sm:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" /> Documentación de inscripción
          </p>
          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${infoEstado.badgeClase}`}>
              Estado FVF: {infoEstado.label}
            </span>
            {cantRequeridos < 4 ? (
              <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                Faltan documentos ({cantRequeridos}/4 docs)
              </span>
            ) : (
              <span className="text-[10px] font-bold text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
                Documentación completa (4/4)
              </span>
            )}
          </div>
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {DOCUMENTOS_INSCRIPCION.map((doc) => {
            const cargado = cargados.has(doc.clave);
            const subiendoEste = docSubiendo === doc.clave;
            return (
              <li
                key={doc.clave}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
                  cargado
                    ? "border-green-200 bg-green-50 text-green-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {cargado ? (
                    <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  )}
                  <span className="truncate">{doc.nombre}</span>
                </div>

                {clubId && (
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      ref={(el) => {
                        inputsDocRef.current[doc.clave] = el;
                      }}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        e.target.value = "";
                        handleSubirDoc(doc.clave, f);
                      }}
                    />
                    {subiendoEste ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" />
                    ) : (
                      <>
                        {cargado && jugador.documents?.[doc.clave] && (
                          <button
                            type="button"
                            onClick={() => handleVerDoc(doc.clave)}
                            className="px-2 py-1 rounded bg-white border border-green-300 text-green-800 hover:bg-green-100 text-[10px] font-bold flex items-center gap-1 transition"
                          >
                            <ExternalLink className="w-3 h-3" /> Ver
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => inputsDocRef.current[doc.clave]?.click()}
                          className={`px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1 transition ${
                            cargado
                              ? "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                              : "bg-[#F97316] text-white hover:bg-[#F97316]/90"
                          }`}
                        >
                          <Upload className="w-3 h-3" />
                          {cargado ? "Cambiar" : "Subir"}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-[10px] text-slate-400">
          {infoEstado.descripcion} Si falta algún documento, podés adjuntarlo desde acá para que la
          federación lo revise en Trámites.
        </p>
      </div>

      {(error || ok) && (
        <div className="sm:col-span-2">
          {error && (
            <p className="text-xs font-semibold text-red-600 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4" /> {error}
            </p>
          )}
          {ok && <p className="text-xs font-semibold text-green-700">{ok}</p>}
        </div>
      )}
    </div>
  );
}
