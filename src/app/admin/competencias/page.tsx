import { redirect } from "next/navigation";
import Link from "next/link";
import { Trophy, Plus, MapPin, Users, CalendarRange, Layers } from "lucide-react";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import {
  BADGE_RAMA_CLASE,
  ETIQUETA_RAMA,
  type RamaCompetencia,
} from "@/lib/config/brand";

/**
 * COMPETENCIAS FVF — Lista de torneos de Voleibol (admin)
 */

const ESTADO_UI: Record<string, { label: string; className: string }> = {
  borrador: { label: "Borrador", className: "bg-slate-100 text-slate-600" },
  en_curso: { label: "En curso", className: "bg-green-100 text-green-700" },
  finalizado: { label: "Finalizado", className: "bg-[#1A2A44]/10 text-[#1A2A44]" },
};

const FORMATO_UI: Record<string, string> = {
  liga: "Liga",
  eliminacion: "Eliminación directa",
  grupos_playoffs: "Grupos + Play-Offs",
  liga_playoffs: "Liga + Play-Offs",
};

interface TorneoListado {
  id: string;
  name: string;
  season: string;
  format: string;
  status: string;
  rama?: string | null;
  formato_sets?: number | null;
  formato_sets_playoff?: number | null;
  categories: unknown;
  competition_teams: unknown;
  matches: unknown;
}

function normalizarRama(valor: string | null | undefined): RamaCompetencia {
  if (valor === "femenino" || valor === "masculino" || valor === "mixto") return valor;
  return "mixto";
}

function normalizarBo(valor: number | null | undefined, fallback: 3 | 5 = 5): 3 | 5 {
  return valor === 3 || valor === 5 ? valor : fallback;
}

export default async function AdminCompetencias() {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let torneos: TorneoListado[] = [];
  const resExt = await supabase
    .from("competitions")
    .select(
      "id, name, season, format, status, rama, formato_sets, formato_sets_playoff, categories(name), competition_teams(count), matches(count)"
    )
    .order("created_at", { ascending: false });

  if (resExt.error) {
    const resBase = await supabase
      .from("competitions")
      .select("id, name, season, format, status, categories(name), competition_teams(count), matches(count)")
      .order("created_at", { ascending: false });
    torneos = (resBase.data as TorneoListado[] | null) ?? [];
  } else {
    torneos = (resExt.data as TorneoListado[] | null) ?? [];
  }

  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto">
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-serif text-2xl font-black text-[#1A2A44] flex items-center gap-2">
            <Trophy className="w-7 h-7 text-[#F97316] shrink-0" />
            Competencias FVF
          </h1>
          <p className="text-slate-500 text-xs mt-0.5">
            Torneos de voleibol por categoría y rama: equipos, fixture, formato de sets (Bo3/Bo5),
            resultados y posiciones 3-2-1-0.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/competencias/canchas"
            className="min-h-[42px] px-4 py-2.5 rounded-xl border border-slate-300 text-[#1A2A44] text-xs font-bold hover:border-[#F97316] hover:text-[#F97316] transition flex items-center gap-1.5"
          >
            <MapPin className="w-4 h-4" /> Gimnasios / Canchas
          </Link>
          <Link
            href="/admin/competencias/crear"
            className="min-h-[42px] px-4 py-2.5 rounded-xl bg-[#F97316] text-white text-xs font-bold hover:bg-[#EA580C] transition shadow-md flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Crear Torneo
          </Link>
        </div>
      </div>

      {torneos.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center flex flex-col items-center gap-3 shadow-sm">
          <div className="w-14 h-14 rounded-full bg-slate-100 flex items-center justify-center">
            <Trophy className="w-6 h-6 text-slate-400" />
          </div>
          <p className="font-serif text-lg font-bold text-[#1A2A44]">Todavía no hay torneos</p>
          <p className="text-xs text-slate-500 max-w-sm">
            Creá el primer torneo de voleibol con el botón de arriba. Elegí rama y formato de sets
            (Bo3 / Bo5), los clubes habilitados se inscriben automáticamente y luego generás el
            fixture con un clic.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {torneos.map((t) => {
          const categoria = (t.categories as unknown as { name: string } | null)?.name ?? "—";
          const equipos = (t.competition_teams as unknown as { count: number }[])?.[0]?.count ?? 0;
          const partidos = (t.matches as unknown as { count: number }[])?.[0]?.count ?? 0;
          const estado = ESTADO_UI[t.status] ?? ESTADO_UI.borrador;
          const rama = normalizarRama(t.rama);
          const boRegular = normalizarBo(t.formato_sets, 5);
          const boPlayoff = normalizarBo(t.formato_sets_playoff, boRegular);
          const tienePlayoffs =
            t.format === "liga_playoffs" || t.format === "grupos_playoffs";
          const esEliminacion = t.format === "eliminacion";

          return (
            <Link
              key={t.id}
              href={`/admin/competencias/${t.id}`}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:border-[#F97316]/60 hover:shadow-md transition flex flex-col gap-3 min-w-0"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-serif text-lg font-black text-[#1A2A44] truncate">
                    {t.name}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {categoria} · Temporada {t.season} · {FORMATO_UI[t.format] ?? t.format}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0 ${estado.className}`}
                >
                  {estado.label}
                </span>
              </div>

              {/* Badges de Rama y Formato de Sets (Bo3 / Bo5) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${BADGE_RAMA_CLASE[rama]}`}
                >
                  Rama {ETIQUETA_RAMA[rama]}
                </span>

                {esEliminacion ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#1A2A44]/10 text-[#1A2A44] border border-[#1A2A44]/15">
                    <Layers className="w-3 h-3 text-[#F97316]" />
                    Play-Offs: Bo{boPlayoff}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#1A2A44]/10 text-[#1A2A44] border border-[#1A2A44]/15">
                    <Layers className="w-3 h-3 text-[#F97316]" />
                    Regular: Bo{boRegular}
                  </span>
                )}

                {tienePlayoffs && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-orange-50 text-[#F97316] border border-orange-200">
                    Play-Offs: Bo{boPlayoff}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 pt-0.5">
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-[#F97316]" /> {equipos} equipos
                </span>
                <span className="flex items-center gap-1">
                  <CalendarRange className="w-3.5 h-3.5 text-[#F97316]" /> {partidos} partidos
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
