"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import {
  Home,
  Radio,
  Calendar,
  ListOrdered,
  BarChart3,
  Newspaper,
  ArrowLeftRight,
  Download,
  Menu,
  X,
  LogIn,
  ShieldCheck,
  Users,
  ClipboardCheck,
  ChevronDown,
  LayoutGrid,
} from "lucide-react";
import { TooltipFvf } from "@/components/ui/TooltipFvf";

export const RUTAS_PUBLICAS_FVF = [
  {
    name: "Inicio",
    href: "/",
    icon: Home,
    detalle: "Portada oficial FVF con partidos en vivo, figuras y novedades",
  },
  {
    name: "En Vivo",
    href: "/en-vivo",
    icon: Radio,
    detalle: "Seguimiento punto a punto de los partidos jugándose ahora",
  },
  {
    name: "Fixture",
    href: "/fixture",
    icon: Calendar,
    detalle: "Calendario de fechas, resultados y tarjetas con foto de cada partido",
  },
  {
    name: "Posiciones",
    href: "/posiciones",
    icon: ListOrdered,
    detalle: "Tablas oficiales por torneo y rama con desempate federativo",
  },
  {
    name: "Estadísticas",
    href: "/estadisticas",
    icon: BarChart3,
    detalle: "Rankings provinciales de la temporada",
  },
  {
    name: "Noticias",
    href: "/noticias",
    icon: Newspaper,
    detalle: "Comunicados, crónicas y novedades de la FVF",
  },
  {
    name: "Pases",
    href: "/transferencias",
    icon: ArrowLeftRight,
    detalle: "Libro público de transferencias habilitadas",
  },
  {
    name: "Descargas",
    href: "/descargas",
    icon: Download,
    detalle: "Reglamentos, fichas médicas y documentos oficiales",
  },
] as const;

const TABS_INFERIORES_MOVIL = [
  RUTAS_PUBLICAS_FVF[0], // Inicio
  RUTAS_PUBLICAS_FVF[1], // En Vivo
  RUTAS_PUBLICAS_FVF[2], // Fixture
  RUTAS_PUBLICAS_FVF[3], // Posiciones
] as const;

export function indiceRutaPublica(pathname: string): number {
  if (pathname === "/") return 0;
  if (pathname.startsWith("/resultados")) return 2;
  const idx = RUTAS_PUBLICAS_FVF.findIndex(
    (r) => r.href !== "/" && pathname.startsWith(r.href)
  );
  return idx >= 0 ? idx : 0;
}

export function NavegacionPublicaFvf() {
  const pathname = usePathname() || "/";
  const [prevPathname, setPrevPathname] = useState(pathname);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const loginRef = useRef<HTMLDivElement>(null);

  const activoIdx = indiceRutaPublica(pathname);

  // Cerrar menús al cambiar de ruta sin useEffect extra
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setMobileOpen(false);
    setLoginOpen(false);
  }

  // Cerrar dropdown / menú con click afuera o tecla Escape
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (loginRef.current && !loginRef.current.contains(e.target as Node)) {
        setLoginOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        setLoginOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const registrarSalida = (destinoHref: string) => {
    try {
      const fromIdx = indiceRutaPublica(pathname);
      const toIdx = indiceRutaPublica(destinoHref);
      const dir = toIdx >= fromIdx ? 1 : -1;
      sessionStorage.setItem("fvf_nav_dir", String(dir));
    } catch {
      // ignorar
    }
    setMobileOpen(false);
    setLoginOpen(false);
  };

  return (
    <>
      <header className="sticky top-0 z-50 bg-[#1A2A44]/94 backdrop-blur-xl text-white border-b border-white/10 shadow-[0_10px_35px_-12px_rgba(10,18,35,0.65)]">
        {/* Línea superior acento naranja FVF */}
        <div className="h-[3px] w-full bg-gradient-to-r from-[#1A2A44] via-[#F97316] to-[#1A2A44]" />

        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-14 lg:h-16 gap-2">
            {/* Marca institucional FVF con escudo */}
            <Link
              href="/"
              onClick={() => registrarSalida("/")}
              className="flex items-center gap-2.5 group min-w-0 shrink"
              id="navbar-brand-logo"
            >
              <div className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 border border-white/15 p-1 flex items-center justify-center shadow-inner shrink-0 group-hover:scale-105 group-hover:border-[#F97316]/60 transition">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-fvf.png"
                  alt="Escudo FVF"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="leading-tight min-w-0">
                <span className="font-serif text-base sm:text-lg font-black tracking-tight block text-white truncate">
                  FVF <span className="text-[#F97316]">Vóley</span>
                </span>
                <span className="hidden sm:block text-[9px] text-slate-300 uppercase tracking-[0.18em] truncate">
                  Ushuaia · Tolhuin · Río Grande
                </span>
                <span className="sm:hidden text-[9px] text-slate-300 uppercase tracking-widest block truncate">
                  Tierra del Fuego
                </span>
              </div>
            </Link>

            {/* Menú Escritorio con indicador deslizante layoutId */}
            <nav
              aria-label="Navegación principal"
              className="hidden lg:flex items-center gap-1 bg-white/[0.06] border border-white/10 rounded-2xl p-1"
            >
              {RUTAS_PUBLICAS_FVF.map((item, idx) => {
                const activo = idx === activoIdx;
                const esVivo = item.href === "/en-vivo";
                return (
                  <TooltipFvf
                    key={item.href}
                    texto={item.name}
                    detalle={item.detalle}
                    posicion="bottom"
                  >
                    <Link
                      href={item.href}
                      onClick={() => registrarSalida(item.href)}
                      id={`nav-link-${item.name.toLowerCase()}`}
                      className={`relative px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                        activo ? "text-white" : "text-slate-200 hover:text-white"
                      }`}
                    >
                      {activo && (
                        <motion.span
                          layoutId="fvf-public-nav-pill"
                          transition={{ type: "spring", stiffness: 380, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#F97316] to-orange-500 shadow-lg shadow-[#F97316]/30"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-1.5">
                        {esVivo ? (
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-80" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
                          </span>
                        ) : (
                          <item.icon className="w-3.5 h-3.5" />
                        )}
                        {item.name}
                      </span>
                    </Link>
                  </TooltipFvf>
                );
              })}
            </nav>

            {/* Acciones derecha: botón "Ingresar" (>=44px táctil) + botón menú móvil */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="relative" ref={loginRef}>
                <TooltipFvf
                  texto="Acceso para Clubes, Árbitros y Federación"
                  detalle="Iniciá sesión en tu panel privado de gestión FVF"
                  posicion="left"
                >
                  <button
                    type="button"
                    onClick={() => setLoginOpen((v) => !v)}
                    aria-expanded={loginOpen}
                    aria-haspopup="menu"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-[42px] px-3 sm:px-3.5 rounded-xl bg-white/10 hover:bg-[#F97316] border border-white/15 hover:border-[#F97316] text-xs font-black text-white transition cursor-pointer shadow-sm"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Ingresar</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${loginOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                </TooltipFvf>

                <AnimatePresence>
                  {loginOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.16 }}
                      className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-[#132036] border border-white/15 shadow-2xl p-2 z-50"
                    >
                      <p className="px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                        Portales Privados FVF
                      </p>
                      <Link
                        href="/club/dashboard"
                        onClick={() => setLoginOpen(false)}
                        className="flex items-center gap-2.5 px-3 min-h-[44px] py-2 rounded-xl hover:bg-white/10 text-xs font-bold text-white transition"
                      >
                        <Users className="w-4 h-4 text-[#F97316] shrink-0" />
                        <div className="min-w-0">
                          <span className="block truncate">Portal de Clubes</span>
                          <span className="text-[10px] text-slate-400 font-normal block truncate">
                            Planteles, planillas y estadísticas
                          </span>
                        </div>
                      </Link>
                      <Link
                        href="/arbitro/dashboard"
                        onClick={() => setLoginOpen(false)}
                        className="flex items-center gap-2.5 px-3 min-h-[44px] py-2 rounded-xl hover:bg-white/10 text-xs font-bold text-white transition"
                      >
                        <ClipboardCheck className="w-4 h-4 text-sky-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="block truncate">Colegio de Árbitros</span>
                          <span className="text-[10px] text-slate-400 font-normal block truncate">
                            Planilla digital en vivo
                          </span>
                        </div>
                      </Link>
                      <Link
                        href="/admin/dashboard"
                        onClick={() => setLoginOpen(false)}
                        className="flex items-center gap-2.5 px-3 min-h-[44px] py-2 rounded-xl hover:bg-white/10 text-xs font-bold text-white transition"
                      >
                        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <span className="block truncate">Administración FVF</span>
                          <span className="text-[10px] text-slate-400 font-normal block truncate">
                            Torneos, tesorería y tribunal
                          </span>
                        </div>
                      </Link>
                      <div className="my-1.5 h-px bg-white/10" />
                      <Link
                        href="/login"
                        onClick={() => setLoginOpen(false)}
                        className="flex items-center justify-center min-h-[44px] rounded-xl bg-[#F97316] hover:bg-orange-500 text-xs font-black text-white transition"
                      >
                        Iniciar sesión con cuenta
                      </Link>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                type="button"
                id="btn-mobile-menu"
                onClick={() => setMobileOpen((v) => !v)}
                className="lg:hidden inline-flex items-center justify-center size-11 rounded-xl text-slate-200 hover:text-white hover:bg-white/10 transition cursor-pointer"
                aria-expanded={mobileOpen}
                aria-controls="mobile-navigation-menu"
                aria-label="Abrir menú completo"
              >
                {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Menú desplegable móvil (todas las secciones, targets de 48px) */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22 }}
              className="lg:hidden overflow-hidden bg-[#132036] border-t border-white/10"
              id="mobile-navigation-menu"
            >
              <div className="px-3 py-3 grid grid-cols-2 gap-2">
                {RUTAS_PUBLICAS_FVF.map((item, idx) => {
                  const activo = idx === activoIdx;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => registrarSalida(item.href)}
                      className={`flex items-center gap-2.5 px-3 min-h-[48px] rounded-xl text-xs font-bold transition ${
                        activo
                          ? "bg-[#F97316] text-white shadow"
                          : "bg-white/5 text-slate-200 active:bg-white/15"
                      }`}
                    >
                      <item.icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.name}</span>
                    </Link>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* =====================================================================
          BOTTOM TAB BAR NATIVA PARA CELULARES (alcance de pulgar + safe-area)
      ====================================================================== */}
      <nav
        aria-label="Accesos rápidos móviles"
        className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-[#132036]/96 backdrop-blur-xl border-t border-white/12 shadow-[0_-10px_30px_-10px_rgba(2,6,23,0.75)]"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="grid grid-cols-5 items-stretch max-w-lg mx-auto px-1">
          {TABS_INFERIORES_MOVIL.map((item, idx) => {
            const activo = idx === activoIdx;
            const esVivo = item.href === "/en-vivo";
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => registrarSalida(item.href)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 text-[10px] font-bold transition ${
                  activo ? "text-[#F97316]" : "text-slate-300 active:text-white"
                }`}
              >
                {activo && (
                  <motion.span
                    layoutId="fvf-mobile-bottom-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute top-0 inset-x-3 h-[3px] rounded-b-full bg-[#F97316]"
                  />
                )}
                <span className="relative">
                  <item.icon className="w-5 h-5" />
                  {esVivo && (
                    <span className="absolute -top-0.5 -right-1 flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-80" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
                    </span>
                  )}
                </span>
                <span className="truncate max-w-full">{item.name}</span>
              </Link>
            );
          })}

          {/* 5to botón: Más secciones (Estadísticas, Noticias, Pases, Descargas) */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 text-[10px] font-bold transition cursor-pointer ${
              mobileOpen || activoIdx >= 4 ? "text-[#F97316]" : "text-slate-300 active:text-white"
            }`}
          >
            {activoIdx >= 4 && !mobileOpen && (
              <motion.span
                layoutId="fvf-mobile-bottom-pill"
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                className="absolute top-0 inset-x-3 h-[3px] rounded-b-full bg-[#F97316]"
              />
            )}
            <LayoutGrid className="w-5 h-5" />
            <span>Más</span>
          </button>
        </div>
      </nav>
    </>
  );
}
