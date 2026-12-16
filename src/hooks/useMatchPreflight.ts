"use client";

import { useMemo } from "react";
import type { JugadorCanchaVoley } from "@/lib/core/rules/voleyRules";
import type { MapaFirmas } from "@/lib/core/rules/firmasRules";

export interface PreflightStatus {
  refereesAssigned: boolean;
  r5Loaded: boolean;
  captainsAssigned: boolean;
  numbersUnique: boolean;
  dtSignatures: boolean;
  convocatoriasOk: boolean;
  isAllDone: boolean;
}

export interface PreflightParams {
  sheetData?: Record<string, unknown> | null;
  posHome: (JugadorCanchaVoley | null)[];
  posAway: (JugadorCanchaVoley | null)[];
  benchHome: JugadorCanchaVoley[];
  benchAway: JugadorCanchaVoley[];
  staff: {
    ref1?: string | null;
    ref2?: string | null;
    scorer?: string | null;
    staffConfirmado?: boolean;
  };
  firmas?: MapaFirmas | null;
  signatures?: {
    dtHome?: string | null;
    dtAway?: string | null;
    capHome?: string | null;
    capAway?: string | null;
    ref1?: string | null;
    ref2?: string | null;
    scorer?: string | null;
  } | null;
  convocatoriaConfirmadaLocal?: boolean;
  convocatoriaConfirmadaVisitante?: boolean;
  partidoIniciado?: boolean;
  partidoFinalizado?: boolean;
}

/**
 * Preflight reactivo de Planilla Digital FVF:
 * valida en vivo árbitros designados, formación R5 (6 titulares por lado),
 * capitanes asignados, dorsales únicos por equipo, firmas digitales de ambos DTs
 * y estado reactivo de convocatorias confirmadas.
 */
export function useMatchPreflight({
  sheetData,
  posHome,
  posAway,
  benchHome,
  benchAway,
  staff,
  firmas,
  signatures,
  convocatoriaConfirmadaLocal = false,
  convocatoriaConfirmadaVisitante = false,
  partidoIniciado = false,
  partidoFinalizado = false,
}: PreflightParams): PreflightStatus {
  return useMemo(() => {
    const rawReferees = sheetData?.referees;
    const rawStaff =
      sheetData?.staff && typeof sheetData.staff === "object"
        ? (sheetData.staff as Record<string, unknown>)
        : null;
    const rawSignatures =
      sheetData?.signatures && typeof sheetData.signatures === "object"
        ? (sheetData.signatures as Record<string, unknown>)
        : null;

    // 1. Árbitros designados
    const refereesAssigned = Boolean(
      (Array.isArray(rawReferees) && rawReferees.length > 0) ||
        rawStaff?.ref1 ||
        staff?.ref1?.trim() ||
        staff?.staffConfirmado
    );

    // 2. Formación R5 cargada (6 titulares posicionados por equipo)
    const r5Loaded =
      posHome.length === 6 &&
      posAway.length === 6 &&
      posHome.every((p) => p !== null) &&
      posAway.every((p) => p !== null);

    // 3. Capitanes asignados (al menos uno por equipo)
    const homePlayers = [...posHome, ...benchHome].filter(
      (p): p is JugadorCanchaVoley => p !== null
    );
    const awayPlayers = [...posAway, ...benchAway].filter(
      (p): p is JugadorCanchaVoley => p !== null
    );
    const captainsAssigned =
      homePlayers.some((p) => Boolean(p.esCapitan)) &&
      awayPlayers.some((p) => Boolean(p.esCapitan));

    // 4. Dorsales únicos por equipo
    const homeUnique = new Set(homePlayers.map((p) => p.numero)).size === homePlayers.length;
    const awayUnique = new Set(awayPlayers.map((p) => p.numero)).size === awayPlayers.length;
    const numbersUnique = homeUnique && awayUnique;

    // 5. Firmas digitales de ambos Directores Técnicos (Local y Visitante)
    const dtLocalOk = Boolean(
      firmas?.dt_local?.firmo || signatures?.dtHome || rawSignatures?.dtHome
    );
    const dtVisitanteOk = Boolean(
      firmas?.dt_visitante?.firmo || signatures?.dtAway || rawSignatures?.dtAway
    );
    const dtSignatures = Boolean(sheetData?.dtSignatures || (dtLocalOk && dtVisitanteOk));

    // 6. Convocatorias confirmadas (reactivo: nunca queda pendiente si ya se resolvió o hay R5/partido en curso)
    const convocatoriasOk = Boolean(
      (convocatoriaConfirmadaLocal && convocatoriaConfirmadaVisitante) ||
        partidoIniciado ||
        partidoFinalizado ||
        r5Loaded
    );

    const isAllDone =
      refereesAssigned &&
      r5Loaded &&
      captainsAssigned &&
      numbersUnique &&
      dtSignatures &&
      convocatoriasOk;

    return {
      refereesAssigned,
      r5Loaded,
      captainsAssigned,
      numbersUnique,
      dtSignatures,
      convocatoriasOk,
      isAllDone,
    };
  }, [
    sheetData,
    posHome,
    posAway,
    benchHome,
    benchAway,
    staff,
    firmas,
    signatures,
    convocatoriaConfirmadaLocal,
    convocatoriaConfirmadaVisitante,
    partidoIniciado,
    partidoFinalizado,
  ]);
}
