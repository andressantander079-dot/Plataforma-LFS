/**
 * IDENTIDAD INSTITUCIONAL — Federación de Voleibol Fueguina (FVF)
 * Fuente única de verdad para textos de marca, jurisdicción, logo y ramas.
 * Colores oficiales conservados: azul marino (#1A2A44) y naranja (#F97316).
 */

export const BRAND_FVF = {
  nombreOficial: "Federación de Voleibol Fueguina",
  nombreCorto: "Plataforma FVF",
  sigla: "FVF",
  deporte: "Voleibol",
  jurisdiccion: "Ushuaia · Tolhuin · Río Grande",
  provincia: "Tierra del Fuego, Argentina",
  logoUrl: "/logo-fvf.png",
  colores: {
    primario: "#1A2A44",
    acento: "#F97316",
    acentoHover: "#EA580C",
    superficie: "#F8FAFC",
  },
  descripcionSeo:
    "Portal oficial de la Federación de Voleibol Fueguina (Ushuaia, Tolhuin y Río Grande). Competencias, planillas digitales en vivo, estadísticas individuales, planteles y pases.",
} as const;

export const RAMAS_COMPETENCIA = ["femenino", "masculino", "mixto"] as const;
export type RamaCompetencia = (typeof RAMAS_COMPETENCIA)[number];

export const ETIQUETA_RAMA: Record<RamaCompetencia, string> = {
  femenino: "Femenino",
  masculino: "Masculino",
  mixto: "Mixto",
};

export const BADGE_RAMA_CLASE: Record<RamaCompetencia, string> = {
  femenino: "bg-pink-50 text-pink-700 border-pink-200",
  masculino: "bg-sky-50 text-sky-700 border-sky-200",
  mixto: "bg-violet-50 text-violet-700 border-violet-200",
};

export const CIUDADES_FVF = ["Ushuaia", "Tolhuin", "Río Grande"] as const;
export type CiudadFvf = (typeof CIUDADES_FVF)[number];
