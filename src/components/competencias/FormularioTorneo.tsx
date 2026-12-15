"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Trophy,
  Loader2,
  AlertCircle,
  Info,
  Scale,
  Award,
  ShieldAlert,
  Layers,
  CheckCircle2,
  HelpCircle,
} from "lucide-react";
import { crearTorneo } from "@/lib/actions/competencias.actions";
import {
  BADGE_RAMA_CLASE,
  ETIQUETA_RAMA,
  RAMAS_COMPETENCIA,
  type RamaCompetencia,
} from "@/lib/config/brand";
import type { FormatoSets } from "@/lib/core/rules/voleyRules";
import { TooltipFvf } from "@/components/ui/TooltipFvf";

/**
 * FORMULARIO DE ALTA DE TORNEO — FEDERACIÓN DE VOLEIBOL FUEGUINA (FVF)
 * Configura nombre, temporada, categoría, rama obligatoria (Femenino / Masculino / Mixto),
 * formato de competencia y formato de sets (Bo3 / Bo5) para Fase Regular y Play-Offs.
 * Muestra en tiempo real el reglamento federativo FVF: puntaje 3-2-1-0 sin empates,
 * jerarquía oficial de desempate, W.O. automático en sets y disciplina FIVB.
 */

interface Categoria {
  id: string;
  name: string;
}

const CLASE_INPUT =
  "w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#1A2A44] focus:outline-none focus:ring-2 focus:ring-[#F97316]/60 focus:border-[#F97316] transition";
const CLASE_LABEL = "flex flex-col gap-1.5 text-xs font-bold text-[#1A2A44] min-w-0";

const JERARQUIA_DESEMPATE_FVF = [
  {
    orden: "1°",
    titulo: "Puntos Acumulados (PTS)",
    detalle: "Sistema federativo 3-2-1-0 sin empates.",
  },
  {
    orden: "2°",
    titulo: "Partidos Ganados (PG)",
    detalle: "Mayor cantidad total de victorias en fase regular.",
  },
  {
    orden: "3°",
    titulo: "Cociente de Sets (SF / SC)",
    detalle: "Sets a favor divididos por sets en contra.",
  },
  {
    orden: "4°",
    titulo: "Cociente de Tantos (PF / PC)",
    detalle: "Tantos totales a favor sobre tantos en contra.",
  },
  {
    orden: "5°",
    titulo: "Duelo Directo (Ida / Vuelta)",
    detalle: "Victorias, puntos, cociente de sets y tantos entre empatados.",
  },
  {
    orden: "6°",
    titulo: "Diferencia de Tantos (PF − PC)",
    detalle: "Diferencia aritmética general de tantos.",
  },
] as const;

export function FormularioTorneo({ categorias }: { categorias: Categoria[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();
  const [formato, setFormato] = useState("liga");
  const [rama, setRama] = useState<RamaCompetencia | "">("");
  const [formatoSets, setFormatoSets] = useState<FormatoSets>(5);
  const [formatoSetsPlayoff, setFormatoSetsPlayoff] = useState<FormatoSets>(5);

  const tienePlayoff = formato === "liga_playoffs" || formato === "grupos_playoffs";
  const woSetsRegular = formatoSets === 5 ? 3 : 2;
  const woTantosRegular = woSetsRegular * 25;
  const woParcialesRegular = Array.from({ length: woSetsRegular }, () => "25-0").join(", ");
  const woSetsPlayoff = formatoSetsPlayoff === 5 ? 3 : 2;

  return (
    <form
      action={(formData) => {
        setError(null);
        if (!rama) {
          setError("Elegí la rama del torneo (Femenino, Masculino o Mixto) antes de crearlo.");
          return;
        }
        formData.set("rama", rama);
        formData.set("formato_sets", String(formatoSets));
        formData.set("formato_sets_playoff", String(formatoSetsPlayoff));

        startTransition(async () => {
          const res = await crearTorneo(formData);
          if (res.error) setError(res.error);
          else if (res.id) router.push(`/admin/competencias/${res.id}`);
        });
      }}
      className="w-full max-w-4xl bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-sm flex flex-col gap-6"
    >
      <input type="hidden" name="formato_sets" value={formatoSets} />
      <input type="hidden" name="formato_sets_playoff" value={formatoSetsPlayoff} />

      {/* 1. DATOS GENERALES */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#F97316]" />
            Datos generales de la competencia
          </h2>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Voleibol FVF
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className={CLASE_LABEL}>
            Nombre del torneo
            <input
              name="name"
              required
              placeholder="Ej: Torneo Apertura FVF 2026"
              className={CLASE_INPUT}
            />
          </label>

          <label className={CLASE_LABEL}>
            Temporada
            <input
              name="season"
              defaultValue={new Date().getFullYear().toString()}
              placeholder="2026"
              className={CLASE_INPUT}
            />
          </label>

          <label className={CLASE_LABEL}>
            Categoría
            <select name="category_id" required className={CLASE_INPUT}>
              <option value="">Elegí una categoría…</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className={CLASE_LABEL}>
            Formato de competencia
            <select
              name="format"
              value={formato}
              onChange={(e) => setFormato(e.target.value)}
              className={CLASE_INPUT}
            >
              <option value="liga">Liga — todos contra todos</option>
              <option value="eliminacion">Eliminación directa</option>
              <option value="grupos_playoffs">Grupos + Play-Offs</option>
              <option value="liga_playoffs">Liga + Play-Offs</option>
            </select>
          </label>

          {tienePlayoff && (
            <label className={CLASE_LABEL}>
              Clasifican al Play-Off
              <select name="playoff_qualifiers" defaultValue="4" className={CLASE_INPUT}>
                <option value="2">2 equipos (final directa)</option>
                <option value="4">4 equipos (semifinales)</option>
                <option value="8">8 equipos (cuartos de final)</option>
              </select>
            </label>
          )}

          {formato === "grupos_playoffs" && (
            <label className={CLASE_LABEL}>
              Cantidad de grupos
              <select name="groups_count" defaultValue="2" className={CLASE_INPUT}>
                <option value="2">2 grupos (A y B)</option>
                <option value="4">4 grupos (A, B, C y D)</option>
              </select>
            </label>
          )}

          {formato !== "eliminacion" ? (
            <label className={CLASE_LABEL}>
              Vueltas de Fase Regular
              <select name="rounds" defaultValue="1" className={CLASE_INPUT}>
                <option value="1">Solo ida</option>
                <option value="2">Ida y vuelta</option>
              </select>
            </label>
          ) : (
            <input type="hidden" name="rounds" value="1" />
          )}
        </div>

        {/* SELECTOR DE RAMA OBLIGATORIO */}
        <fieldset className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <legend className="px-1.5 text-xs font-bold text-[#1A2A44] flex items-center gap-1.5">
            <span>Rama de la competencia *</span>
            <TooltipFvf
              texto="Separación oficial por rama FVF"
              detalle="Obligatorio. Define si el torneo corresponde a Rama Femenina, Masculina o Mixta."
            >
              <span
                tabIndex={0}
                className="inline-flex text-slate-400 hover:text-[#F97316] cursor-help"
                aria-label="Información sobre rama obligatoria"
              >
                <HelpCircle className="w-3.5 h-3.5" />
              </span>
            </TooltipFvf>
          </legend>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-1">
            {RAMAS_COMPETENCIA.map((opcion) => {
              const seleccionada = rama === opcion;
              return (
                <TooltipFvf
                  key={opcion}
                  texto={`Seleccionar rama ${ETIQUETA_RAMA[opcion]}`}
                  detalle="Se mostrará en fixture, posiciones y planillas oficiales."
                  className="w-full"
                >
                  <label
                    className={`w-full min-h-[46px] flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 cursor-pointer transition ${
                      seleccionada
                        ? "border-[#F97316] bg-white ring-2 ring-[#F97316]/25 shadow-sm"
                        : "border-slate-200 bg-white/80 hover:border-slate-300"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="radio"
                        name="rama"
                        value={opcion}
                        checked={seleccionada}
                        onChange={() => setRama(opcion)}
                        required
                        className="accent-[#F97316] w-4 h-4 shrink-0"
                      />
                      <span className="text-sm font-bold text-[#1A2A44] truncate">
                        {ETIQUETA_RAMA[opcion]}
                      </span>
                    </span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${BADGE_RAMA_CLASE[opcion]}`}
                    >
                      {ETIQUETA_RAMA[opcion]}
                    </span>
                  </label>
                </TooltipFvf>
              );
            })}
          </div>
        </fieldset>
      </section>

      {/* 2. FORMATO DE SETS (BO3 / BO5) */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#F97316]" />
            Formato de sets (Bo3 / Bo5)
          </h2>
          <span className="text-[11px] font-semibold text-slate-500">
            Sets regulares a 25 pts (dif. 2) · Tie-break a 15 pts (dif. 2)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Fase Regular */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wide text-[#1A2A44]">
                Fase Regular
              </span>
              <TooltipFvf
                texto="Formato por defecto de Fase Regular"
                detalle="Configurable libremente para todas las categorías, incluida Primera División."
              >
                <span
                  tabIndex={0}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F97316] cursor-help"
                >
                  <HelpCircle className="w-3.5 h-3.5" /> Todas las categorías
                </span>
              </TooltipFvf>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {([3, 5] as const).map((valor) => {
                const activo = formatoSets === valor;
                return (
                  <TooltipFvf
                    key={valor}
                    texto={valor === 3 ? "Al mejor de 3 sets (Bo3)" : "Al mejor de 5 sets (Bo5)"}
                    detalle={
                      valor === 3
                        ? "Gana quien obtiene 2 sets. 3° set tie-break a 15 pts."
                        : "Gana quien obtiene 3 sets. 5° set tie-break a 15 pts."
                    }
                    className="w-full"
                  >
                    <button
                      type="button"
                      onClick={() => setFormatoSets(valor)}
                      aria-pressed={activo}
                      className={`w-full min-h-[56px] rounded-xl border px-3 py-2.5 text-left transition flex flex-col justify-center ${
                        activo
                          ? "border-[#1A2A44] bg-[#1A2A44] text-white shadow-sm"
                          : "border-slate-200 bg-white text-[#1A2A44] hover:border-[#F97316]/60"
                      }`}
                    >
                      <span className="text-xs font-black flex items-center justify-between gap-1">
                        <span>Al mejor de {valor} sets</span>
                        <span
                          className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md ${
                            activo ? "bg-[#F97316] text-white" : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          Bo{valor}
                        </span>
                      </span>
                      <span
                        className={`text-[10px] mt-0.5 ${
                          activo ? "text-slate-200" : "text-slate-500"
                        }`}
                      >
                        {valor === 3 ? "Gana a 2 sets (TB 3°)" : "Gana a 3 sets (TB 5°)"}
                      </span>
                    </button>
                  </TooltipFvf>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-600 leading-relaxed">
              Configurable libremente para <strong>todas las categorías, incluida Primera</strong>{" "}
              (Bo3 o Bo5 según calendario de la federación).
            </p>
          </div>

          {/* Play-Offs */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col gap-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wide text-[#1A2A44]">
                Play-Offs / Llaves
              </span>
              <TooltipFvf
                texto="Formato por defecto de Play-Offs"
                detalle="Cada partido de llave (cuartos, semis, final) puede adaptarse luego individualmente entre Bo3 y Bo5."
              >
                <span
                  tabIndex={0}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1A2A44] cursor-help"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-[#F97316]" /> Adaptable por partido
                </span>
              </TooltipFvf>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {([3, 5] as const).map((valor) => {
                const activo = formatoSetsPlayoff === valor;
                return (
                  <TooltipFvf
                    key={valor}
                    texto={
                      valor === 3
                        ? "Play-Offs al mejor de 3 sets (Bo3)"
                        : "Play-Offs al mejor de 5 sets (Bo5)"
                    }
                    detalle="Se aplicará al generar llaves y podrás cambiar cualquier cruce puntual después."
                    className="w-full"
                  >
                    <button
                      type="button"
                      onClick={() => setFormatoSetsPlayoff(valor)}
                      aria-pressed={activo}
                      className={`w-full min-h-[56px] rounded-xl border px-3 py-2.5 text-left transition flex flex-col justify-center ${
                        activo
                          ? "border-[#F97316] bg-[#F97316] text-white shadow-sm"
                          : "border-slate-200 bg-white text-[#1A2A44] hover:border-[#F97316]/60"
                      }`}
                    >
                      <span className="text-xs font-black flex items-center justify-between gap-1">
                        <span>Al mejor de {valor} sets</span>
                        <span
                          className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md ${
                            activo ? "bg-[#1A2A44] text-white" : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          Bo{valor}
                        </span>
                      </span>
                      <span
                        className={`text-[10px] mt-0.5 ${
                          activo ? "text-orange-50" : "text-slate-500"
                        }`}
                      >
                        {valor === 3 ? "Llaves rápidas a 2 sets" : "Llaves oficiales a 3 sets"}
                      </span>
                    </button>
                  </TooltipFvf>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-600 leading-relaxed">
              Administración podrá cambiar el formato <strong>Bo3 ↔ Bo5</strong> de cualquier
              partido individual antes de confirmarlo.
            </p>
          </div>
        </div>
      </section>

      {/* 3. SISTEMA DE PUNTOS FEDERATIVO FVF 3-2-1-0 */}
      <section className="rounded-2xl border border-[#1A2A44]/15 bg-gradient-to-br from-[#1A2A44] to-[#24385B] text-white p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-[#F97316] shrink-0" />
            <div>
              <h2 className="font-serif text-base font-black leading-tight">
                Sistema de Puntos Federativo FVF · 3-2-1-0
              </h2>
              <p className="text-[11px] text-slate-300">
                Sin empates · Cálculo automático según formato seleccionado (
                <strong className="text-orange-300">
                  Bo{formatoSets} en Fase Regular
                </strong>
                )
              </p>
            </div>
          </div>

          <TooltipFvf
            texto="Puntaje oficial FVF / FIVB"
            detalle="En voleibol siempre hay un ganador. El reparto de puntos depende de si se llega al set decisivo (tie-break)."
            posicion="left"
          >
            <span
              tabIndex={0}
              className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/10 text-orange-200 border border-white/15 cursor-help"
            >
              Sin empates
            </span>
          </TooltipFvf>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Victoria limpia */}
          <div className="rounded-xl bg-white/10 border border-white/15 p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-orange-300">
                {formatoSets === 5 ? "Marcador 3-0 o 3-1 (Bo5)" : "Marcador 2-0 (Bo3)"}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                Victoria limpia
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <div className="flex-1 rounded-lg bg-white/10 px-3 py-2">
                <span className="block text-[10px] text-slate-300">Ganador</span>
                <span className="text-lg font-black text-white">3 pts</span>
              </div>
              <div className="flex-1 rounded-lg bg-white/5 px-3 py-2">
                <span className="block text-[10px] text-slate-300">Perdedor</span>
                <span className="text-lg font-black text-slate-300">0 pts</span>
              </div>
            </div>
          </div>

          {/* Victoria en tie-break */}
          <div className="rounded-xl bg-white/10 border border-white/15 p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-orange-300">
                {formatoSets === 5 ? "Marcador 3-2 (Tie-Break 5° set)" : "Marcador 2-1 (Tie-Break 3° set)"}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F97316]/25 text-orange-200 border border-[#F97316]/40">
                Set decisivo
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <div className="flex-1 rounded-lg bg-white/10 px-3 py-2">
                <span className="block text-[10px] text-slate-300">Ganador</span>
                <span className="text-lg font-black text-white">2 pts</span>
              </div>
              <div className="flex-1 rounded-lg bg-white/10 px-3 py-2">
                <span className="block text-[10px] text-slate-300">Perdedor</span>
                <span className="text-lg font-black text-orange-200">1 pt</span>
              </div>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-300 flex items-start gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#F97316] shrink-0 mt-0.5" />
          <span>
            Sets 1 a {formatoSets - 1}: se ganan a <strong>25 tantos</strong> (diferencia mínima de
            2). Set {formatoSets} (Tie-Break): se gana a <strong>15 tantos</strong> (diferencia de
            2, cambio de lado a los 8).
          </span>
        </p>
      </section>

      {/* 4. JERARQUÍA OFICIAL DE DESEMPATE FVF */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-base font-black text-[#1A2A44] flex items-center gap-2">
            <Scale className="w-4 h-4 text-[#F97316]" />
            Jerarquía Oficial de Desempate FVF
          </h2>
          <TooltipFvf
            texto="Criterio automático e inalterable"
            detalle="La tabla de posiciones y el sembrado de Play-Offs aplican estrictamente estos 6 pasos en orden."
          >
            <span
              tabIndex={0}
              className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#1A2A44]/10 text-[#1A2A44] cursor-help"
            >
              Orden 1° → 6° + Definición Admin
            </span>
          </TooltipFvf>
        </div>

        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {JERARQUIA_DESEMPATE_FVF.map((paso) => (
            <li
              key={paso.orden}
              className="rounded-xl bg-white border border-slate-200/90 p-3 flex items-start gap-2.5 min-w-0"
            >
              <span className="w-7 h-7 rounded-lg bg-[#1A2A44] text-white text-[11px] font-black flex items-center justify-center shrink-0">
                {paso.orden}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#1A2A44] leading-snug">
                  {paso.titulo}
                </p>
                <p className="text-[11px] text-slate-500 leading-snug mt-0.5">{paso.detalle}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-[11px] text-amber-900 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p>
            <strong>Empate absoluto tras el 6° criterio:</strong> en la tabla visual se muestra en
            orden alfabético, pero al generar los <strong>Play-Offs</strong> el sistema se detiene
            y solicita <strong>definición manual de Administración</strong>.
          </p>
        </div>
      </section>

      {/* 5. W.O. AUTOMÁTICO Y DISCIPLINA FIVB */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#1A2A44] flex items-center gap-1.5">
              <Info className="w-4 h-4 text-[#F97316]" />
              W.O. automático en sets
            </h3>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-orange-50 text-[#F97316] border border-orange-200">
              {woSetsRegular}-0 · {woTantosRegular}-0 pts
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            En <strong>Bo{formatoSets}</strong>, un W.O. se registra automáticamente como{" "}
            <strong className="text-[#1A2A44]">{woSetsRegular}-0 en sets</strong> con parciales{" "}
            <strong className="text-[#1A2A44]">{woParcialesRegular}</strong> ({woTantosRegular}-0
            tantos) y genera multa automática en Tesorería al club ausente.
          </p>
          {formatoSetsPlayoff !== formatoSets && (
            <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
              En Play-Offs (Bo{formatoSetsPlayoff}): W.O. automático{" "}
              <strong>{woSetsPlayoff}-0</strong> con 25-0 por set.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#1A2A44] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#F97316]" />
              Disciplina oficial FIVB
            </h3>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
              Escala FIVB
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Rige la escala disciplinaria FIVB: <strong>Advertencia (Amarilla)</strong>,{" "}
            <strong>Castigo (Roja — punto y saque rival)</strong>,{" "}
            <strong className="text-[#1A2A44]">Expulsión de set</strong> (abandona el set en curso)
            y <strong className="text-[#1A2A44]">Descalificación</strong> (abandona el partido con
            pase al Tribunal de Disciplina). No hay suspensión por acumulación de amarillas.
          </p>
        </div>
      </section>

      <p className="text-xs text-slate-500 flex items-start gap-2 bg-slate-50 rounded-xl p-3 border border-slate-200/80">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#F97316]" />
        <span>
          Al crear el torneo, todos los clubes <strong>HABILITADOS</strong> se inscriben
          automáticamente con un equipo en la categoría y rama seleccionadas. Después podés agregar
          equipos extra (B, C…) o quitar los que no participen.
        </span>
      </p>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex justify-end">
        <TooltipFvf
          texto="Crear torneo oficial FVF"
          detalle="Guarda la configuración de rama y sets e inscribe automáticamente a los clubes habilitados."
          className="w-full sm:w-auto"
        >
          <button
            type="submit"
            disabled={pendiente}
            className="w-full sm:w-auto min-h-[48px] px-7 py-3 rounded-xl bg-[#F97316] text-white text-sm font-bold hover:bg-[#EA580C] transition disabled:opacity-50 shadow-md flex items-center justify-center gap-2 cursor-pointer"
          >
            {pendiente ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Trophy className="w-4 h-4" />
            )}
            Crear torneo FVF
          </button>
        </TooltipFvf>
      </div>
    </form>
  );
}
