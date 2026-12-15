import Link from "next/link";
import { ArrowLeft, Calendar, Trophy } from "lucide-react";
import { obtenerResultadoPublicoConTarjetas } from "@/lib/actions/home.actions";
import { EstadisticasPartidoVoley } from "@/components/estadisticas/EstadisticasPartidoVoley";

export const dynamic = "force-dynamic";

/**
 * PÁGINA PÚBLICA COMPARTIBLE DE RESULTADO Y TARJETAS CON FOTO — FVF
 * Muestra marcador por sets, las 4 tarjetas póster 3D con foto de perfil real
 * y desglose por equipo, garantizando 0 exposición de errores individuales.
 */
export default async function ResultadoPartidoPublicoPage({
  params,
}: {
  params: Promise<{ matchId: string }>;
}) {
  const { matchId } = await params;
  const res = await obtenerResultadoPublicoConTarjetas(matchId);

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/fixture"
          className="inline-flex items-center gap-1.5 text-xs font-black text-slate-500 hover:text-[#1A2A44] bg-white border border-slate-200 px-3.5 py-2 rounded-xl shadow-xs transition"
        >
          <ArrowLeft className="w-4 h-4" /> Volver al Fixture
        </Link>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-black text-[#F97316] hover:underline"
        >
          <Trophy className="w-4 h-4" /> Ir a la Portada FVF
        </Link>
      </div>

      {res.ok && res.partido && res.estadisticas ? (
        <EstadisticasPartidoVoley
          partido={res.partido}
          estadisticas={res.estadisticas}
          miLado={null}
          esAdmin={false}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center shadow-sm flex flex-col items-center gap-3">
          <Calendar className="w-10 h-10 text-slate-300" />
          <h1 className="font-serif text-xl font-black text-[#1A2A44]">
            Estadísticas aún no disponibles
          </h1>
          <p className="text-sm text-slate-500 max-w-md">
            {res.error ??
              "Este partido todavía no tiene puntos individuales cargados en la planilla digital FVF."}
          </p>
        </div>
      )}
    </div>
  );
}
