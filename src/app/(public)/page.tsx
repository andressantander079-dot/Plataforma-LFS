import { obtenerNoticiasPublicas } from "@/lib/actions/noticias.actions";
import { obtenerSeccionEnVivo } from "@/lib/actions/planilla-en-vivo.actions";
import { obtenerDatosHomePublicoFvf } from "@/lib/actions/home.actions";
import { HomePublicoFvf } from "@/components/home/HomePublicoFvf";
import type { DatosSeccion } from "@/components/transmision/SeccionEnVivo";

export const dynamic = "force-dynamic";

/**
 * PORTADA PÚBLICA OFICIAL — FEDERACIÓN DE VOLEIBOL FUEGUINA (FVF)
 * Vive dentro del route group `(public)` para compartir la barra superior fija
 * con indicador naranja deslizante y transiciones direccionales entre pestañas.
 */
export default async function Home() {
  const [noticias, seccionVivoRes, datosHome] = await Promise.all([
    obtenerNoticiasPublicas(),
    obtenerSeccionEnVivo(),
    obtenerDatosHomePublicoFvf(),
  ]);

  const datosVivo = (seccionVivoRes.data ?? {
    enVivo: [],
    proximosHoy: [],
    ultimosResultados: [],
  }) as unknown as DatosSeccion;

  return (
    <HomePublicoFvf
      noticias={noticias}
      datosVivo={datosVivo}
      datosHome={datosHome}
    />
  );
}
