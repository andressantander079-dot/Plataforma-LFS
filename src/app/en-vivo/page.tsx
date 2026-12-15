import Link from "next/link";
import { Radio, ArrowLeft } from "lucide-react";
import { obtenerSeccionEnVivo } from "@/lib/actions/planilla-en-vivo.actions";
import {
  ListaEnVivoInteractiva,
  type DatosSeccion,
} from "@/components/transmision/SeccionEnVivo";

export const dynamic = "force-dynamic";

/**
 * EN VIVO — Federación de Voleibol Fueguina
 * Lista pública de los partidos que se están jugando (sets, parciales,
 * tanteador del set actual, saque, categoría, cancha y árbitros),
 * próximos del día y últimos resultados. Sin login y con actualización
 * automática en tiempo real.
 */
export default async function EnVivoPage() {
  const res = await obtenerSeccionEnVivo();
  const datos = (res.data ?? {
    enVivo: [],
    proximosHoy: [],
    ultimosResultados: [],
  }) as unknown as DatosSeccion;

  return (
    <main className="min-h-screen bg-slate-100">
      <div className="bg-[#1A2A44] border-b-4 border-[#F97316]">
        <div className="max-w-4xl mx-auto px-4 py-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white text-xs font-bold transition-colors mb-3"
          >
            <ArrowLeft className="w-4 h-4" /> Volver al inicio
          </Link>
          <h1 className="font-serif text-3xl font-black text-white flex items-center gap-3">
            <Radio className="w-8 h-8 text-red-500 animate-pulse" />
            Vóley en vivo
          </h1>
          <p className="text-slate-300 text-sm mt-1">
            Federación de Voleibol Fueguina · Transmisión punto a punto
          </p>
        </div>
      </div>

      <ListaEnVivoInteractiva datosIniciales={datos} />
    </main>
  );
}
