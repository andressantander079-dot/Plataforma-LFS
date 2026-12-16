import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  obtenerActaOficialVoleyAction,
  type DatosActaOficialVoley,
} from "@/lib/actions/voley.actions";
import { ETIQUETA_RAMA, type RamaCompetencia } from "@/lib/config/brand";
import type { RolFirma } from "@/lib/core/rules/firmasRules";
import { BotonesExportarActaA4 } from "@/components/planilla-oficial/BotonesExportarActaA4";
import { PlanillaOficialA4Voley } from "@/components/planilla-oficial/PlanillaOficialA4Voley";
import {
  etiquetaSancionDisciplinaria,
  type DatosActaOficialA4,
} from "@/components/planilla-oficial/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Acta Oficial de Partido — Federación de Voleibol Fueguina",
  description:
    "Planilla oficial imprimible en formato A4 vertical y descargable en PDF de la Federación de Voleibol Fueguina (FVF).",
};

const QR_CONTAINER_ID = "acta-fvf-qr-validacion";

const ETIQUETA_ROL_ACTA: Record<RolFirma, string> = {
  capitan_local: "Capitán Local",
  capitan_visitante: "Capitán Visitante",
  dt_local: "Director Técnico Local",
  dt_visitante: "Director Técnico Visitante",
  principal: "1.º Árbitro",
  segundo_arbitro: "2.º Árbitro",
  planillero: "Planillero",
};

function formatearRama(rama: string | null): string | null {
  if (!rama) return null;
  const clave = rama.trim().toLowerCase() as RamaCompetencia;
  if (clave in ETIQUETA_RAMA) return ETIQUETA_RAMA[clave];
  return rama.trim();
}

function mapearDatosActa(d: DatosActaOficialVoley): DatosActaOficialA4 {
  const statusNormalizado =
    d.statusPartido === "wo" || d.statusPartido === "suspendido"
      ? d.statusPartido
      : d.statusPartido === "jugado" || d.liveStatus === "finalizado"
        ? "finalizado"
        : d.liveStatus && d.liveStatus !== "sin_iniciar" && d.liveStatus !== "pre_partido"
          ? "en_curso"
          : d.statusPartido;

  const firmasFiltradas = d.firmas
    .filter((f) => f.rol !== "segundo_arbitro" || d.tieneSegundoArbitro || f.firmo)
    .map((f) => ({
      rol: f.rol,
      etiqueta: ETIQUETA_ROL_ACTA[f.rol] ?? f.etiquetaRol,
      nombre: f.nombre,
      imagenSrc: f.imagenUrl,
      firmo: f.firmo,
      firmadoAt: f.firmadoAt,
    }));

  return {
    matchId: d.matchId,
    codigoActa: d.codigoActa,
    urlValidacion: d.urlValidacion,
    urlVolver: d.volverHref,
    torneo: d.torneo || "Torneo Oficial FVF",
    temporada: d.temporada || null,
    categoria: d.categoria || "Primera",
    rama: formatearRama(d.rama),
    sede: d.sede || "Sede Oficial FVF",
    sedeDireccion: d.sedeDireccion,
    fechaIso: d.iniciadoAt ?? d.fechaProgramada,
    iniciadoAt: d.iniciadoAt,
    finalizadoAt: d.finalizadoAt,
    duracionTotalMin: d.duracionTotalMin,
    statusPartido: statusNormalizado,
    motivoEstado: d.motivoEstado,
    ausenteNombre: d.ausenteNombre,
    formatoSets: d.formatoSets,
    equipoLocal: {
      id: d.homeTeamId,
      nombre: d.localNombre,
      setsGanados: d.setsLocal,
      puntosTotales: d.totalPuntosLocal,
      colorPrimario: null,
      directorTecnico: d.cuerpoTecnico.dtLocal,
      ayudanteTecnico: d.cuerpoTecnico.ayudanteLocal,
      jugadores: d.jugadoresLocal.map((j) => ({
        id: j.id,
        dorsal: j.numero,
        nombreCompleto: j.nombre,
        esCapitan: j.esCapitan,
        esLibero: j.esLibero,
        dni: j.dni,
      })),
    },
    equipoVisitante: {
      id: d.awayTeamId,
      nombre: d.visitanteNombre,
      setsGanados: d.setsVisitante,
      puntosTotales: d.totalPuntosVisitante,
      colorPrimario: null,
      directorTecnico: d.cuerpoTecnico.dtVisitante,
      ayudanteTecnico: d.cuerpoTecnico.ayudanteVisitante,
      jugadores: d.jugadoresVisitante.map((j) => ({
        id: j.id,
        dorsal: j.numero,
        nombreCompleto: j.nombre,
        esCapitan: j.esCapitan,
        esLibero: j.esLibero,
        dni: j.dni,
      })),
    },
    ganadorLado: d.ganador,
    ganadorNombre: d.ganadorNombre,
    sets: d.sets.map((s) => ({
      numero: s.numero,
      puntosLocal: s.puntosLocal,
      puntosVisitante: s.puntosVisitante,
      duracionMin: s.duracionMin,
      ganadorLado: s.ganador,
      ganadorNombre: s.ganadorNombre,
      finalizado: s.finalizado,
      iniciadoAt: s.iniciadoAt,
      finalizadoAt: s.finalizadoAt,
    })),
    sanciones: d.sanciones.map((s) => {
      const info = etiquetaSancionDisciplinaria(s.sancion);
      return {
        id: s.id,
        jugadorNombre: s.jugadorNombre,
        jugadorNumero: s.jugadorNumero,
        equipoNombre: s.equipoNombre,
        equipoLado: s.lado,
        tipo: info.tipoNormalizado,
        etiqueta: s.etiquetaSancion || info.etiqueta,
        setNumero: s.setNumber,
        marcador: s.marcador,
        createdAt: s.createdAt,
      };
    }),
    observaciones: d.observaciones,
    oficiales: {
      primerArbitro: d.arbitroPrincipalNombre ?? "",
      segundoArbitro: d.segundoArbitroNombre,
      tieneSegundoArbitro: d.tieneSegundoArbitro,
      planillero: d.planilleroNombre ?? "",
    },
    firmas: firmasFiltradas,
  };
}

/**
 * PLANILLA OFICIAL A4 FVF (`/planilla-oficial/[matchId]`)
 * Hoja institucional A4 vertical (210mm × 297mm) optimizada para impresión
 * nativa (`@media print`) y descarga directa en PDF 1.4 con todas las firmas digitales.
 */
export default async function PlanillaOficialPage({
  params,
}: {
  params: Promise<{ matchId: string }>;
}) {
  const { matchId } = await params;
  const res = await obtenerActaOficialVoleyAction(matchId);
  if (!res.ok || !res.data) {
    redirect("/");
  }

  const acta = mapearDatosActa(res.data);

  return (
    <main className="min-h-screen bg-slate-100/90 print:bg-white">
      <BotonesExportarActaA4 acta={acta} qrContainerId={QR_CONTAINER_ID} />
      <PlanillaOficialA4Voley acta={acta} qrContainerId={QR_CONTAINER_ID} />
    </main>
  );
}
