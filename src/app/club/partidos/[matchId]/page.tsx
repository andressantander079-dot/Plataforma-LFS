import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Clock } from "lucide-react";
import { obtenerPlanilla } from "@/lib/actions/planilla.actions";
import { obtenerEstadisticasPartidoVoley } from "@/lib/actions/voley.actions";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { VistaPlanilla, EstadoPlanillaBadge } from "@/components/planilla/VistaPlanilla";
import { BotonImprimir } from "@/components/planilla/BotonImprimir";
import { PrecargaCuerpoTecnico } from "@/components/club/PrecargaCuerpoTecnico";
import { PlanillaYEstadisticasClub } from "@/components/club/PlanillaYEstadisticasClub";
import { EstadisticasPartidoVoley } from "@/components/estadisticas/EstadisticasPartidoVoley";

/**
 * PLANILLA DEL PARTIDO (club) — Paso 7A
 * El club puede VER y DESCARGAR la planilla una vez que la federación
 * la aprobó. Antes de eso, ve el estado en el que está.
 * Paso 17C: si el partido todavía no se juega, el club precarga acá su
 * cuerpo técnico (DT y ayudante) para que salgan impresos en la planilla.
 */
export default async function PlanillaClub({
  params,
  searchParams,
}: {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { matchId } = await params;
  const { tab } = await searchParams;

  let planilla;
  try {
    planilla = await obtenerPlanilla(matchId);
  } catch {
    redirect("/club/partidos");
  }

  const statsRes = await obtenerEstadisticasPartidoVoley(matchId);

  const aprobada = planilla.sheet?.status === "aprobada";
  const soyAdmin = planilla.esAdmin;

  // Paso 17C — precarga del cuerpo técnico (solo antes de que se juegue).
  let mostrarPrecarga = false;
  let dtInicial = "";
  let ayudanteInicial = "";
  const miClub = planilla.miClubId;
  if (
    !aprobada &&
    !soyAdmin &&
    miClub &&
    (miClub === planilla.clubLocalId || miClub === planilla.clubVisitanteId)
  ) {
    const supabase = await createLfsServerClient();
    const { data: partido } = await supabase
      .from("matches")
      .select("status, live_status")
      .eq("id", matchId)
      .single();
    const sinArrancar =
      partido?.status === "programado" &&
      ((partido.live_status ?? "sin_iniciar") === "sin_iniciar" ||
        partido.live_status === "pre_partido");
    if (sinArrancar) {
      mostrarPrecarga = true;
      const ct = (planilla.sheet?.cuerpoTecnico ?? {}) as Record<string, unknown>;
      if (miClub === planilla.clubLocalId) {
        dtInicial = (ct.dtLocal as string) ?? "";
        ayudanteInicial = (ct.ayudanteLocal as string) ?? "";
      } else {
        dtInicial = (ct.dtVisitante as string) ?? "";
        ayudanteInicial = (ct.ayudanteVisitante as string) ?? "";
      }
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 print:bg-white">
      <div className="bg-[#1A2A44] print:hidden">
        <div className="max-w-4xl mx-auto px-4 py-6 flex items-center gap-3">
          <Link
            href="/club/partidos"
            className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white text-xs font-bold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Mis partidos
          </Link>
          <h1 className="font-serif text-xl font-black text-white ml-auto">Planilla del partido</h1>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-6 flex flex-col gap-4">
        <PlanillaYEstadisticasClub
          vistaInicial={tab === "estadisticas" ? "estadisticas" : "planilla"}
          planillaNode={
            !aprobada && !soyAdmin ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm flex flex-col items-center gap-3">
                <Clock className="w-8 h-8 text-[#F97316]" />
                <p className="font-serif text-lg font-black text-[#1A2A44]">
                  La planilla todavía no está aprobada
                </p>
                <p className="text-xs text-slate-500 max-w-sm">
                  Cuando la federación apruebe la planilla de este partido, vas a poder verla y
                  descargarla desde acá, de manera automática.
                </p>
                <EstadoPlanillaBadge status={planilla.sheet?.status ?? null} />
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex justify-end">
                  <BotonImprimir />
                </div>
                <VistaPlanilla planilla={planilla} />
              </div>
            )
          }
          estadisticasNode={
            statsRes.ok && statsRes.partido && statsRes.estadisticas ? (
              <EstadisticasPartidoVoley
                partido={statsRes.partido}
                estadisticas={statsRes.estadisticas}
                miLado={statsRes.miLado ?? null}
                esAdmin={statsRes.esAdmin}
              />
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
                Todavía no hay estadísticas registradas para este partido.
              </div>
            )
          }
        />

        {mostrarPrecarga && (
          <PrecargaCuerpoTecnico
            matchId={matchId}
            dtInicial={dtInicial}
            ayudanteInicial={ayudanteInicial}
          />
        )}
      </div>
    </main>
  );
}
