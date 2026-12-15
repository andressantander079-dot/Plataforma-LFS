import Link from "next/link";
import { NavegacionPublicaFvf } from "@/components/home/NavegacionPublicaFvf";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 overflow-x-clip">
      <NavegacionPublicaFvf />

      {/* Contenido Dinámico de la Página (envuelto por template.tsx con deslizamiento) */}
      <main className="flex-1 flex flex-col">{children}</main>

      {/* Footer Institucional FVF limpio con acceso sutil a portales (con espacio para Bottom Tab Bar en móvil) */}
      <footer
        className="bg-[#0F1A2E] text-slate-400 border-t border-white/10 mt-auto pb-20 lg:pb-0"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
            {/* Identidad */}
            <div className="flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-fvf.png"
                alt="Federación de Voleibol Fueguina"
                className="w-11 h-11 rounded-xl bg-white/10 p-1 object-contain border border-white/10 shrink-0"
              />
              <div>
                <p className="font-serif text-base font-black text-white">
                  Federación de Voleibol Fueguina
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ushuaia · Tolhuin · Río Grande — Tierra del Fuego, Argentina
                </p>
              </div>
            </div>

            {/* Accesos públicos */}
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold">
              <Link href="/en-vivo" className="hover:text-[#F97316] transition">
                En Vivo
              </Link>
              <Link href="/fixture" className="hover:text-[#F97316] transition">
                Fixture y Resultados
              </Link>
              <Link href="/posiciones" className="hover:text-[#F97316] transition">
                Posiciones
              </Link>
              <Link href="/estadisticas" className="hover:text-[#F97316] transition">
                Estadísticas
              </Link>
              <Link href="/noticias" className="hover:text-[#F97316] transition">
                Noticias
              </Link>
              <Link href="/descargas" className="hover:text-[#F97316] transition">
                Reglamentos
              </Link>
            </div>

            {/* Acceso sutil a portales internos */}
            <div className="md:text-right flex flex-col gap-1.5 text-xs">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                Gestión Interna FVF
              </span>
              <div className="flex md:justify-end flex-wrap gap-3">
                <Link href="/club/dashboard" className="text-slate-300 hover:text-[#F97316] transition">
                  Clubes
                </Link>
                <span className="text-slate-600">·</span>
                <Link href="/arbitro/dashboard" className="text-slate-300 hover:text-[#F97316] transition">
                  Árbitros
                </Link>
                <span className="text-slate-600">·</span>
                <Link href="/admin/dashboard" className="text-slate-300 hover:text-[#F97316] transition">
                  Administración
                </Link>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-white/10 flex flex-col sm:flex-row justify-between items-center gap-2 text-[11px] text-slate-500">
            <p>© 2026 Federación de Voleibol Fueguina (FVF). Todos los derechos reservados.</p>
            <p>Voleibol Oficial del Fin del Mundo</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
