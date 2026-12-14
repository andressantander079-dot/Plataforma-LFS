"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Trophy,
  Users,
  FileText,
  ShieldCheck,
  Wallet,
  MessageSquare,
  ClipboardList,
  Scale,
  Settings,
  Menu,
  X,
  Newspaper,
  Download,
  CalendarDays,
  BarChart3
} from "lucide-react";
import { BotonCerrarSesion } from "@/components/auth/BotonCerrarSesion"
import { BadgeMensajeria } from "@/components/mensajeria/BadgeMensajeria"
import { BottomNav } from "@/components/navigation/BottomNav"

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const menuItems = [
    { name: "Dashboard", href: "/admin/dashboard", icon: Trophy },
    { name: "Competencias", href: "/admin/competencias", icon: Trophy },
    { name: "Agenda", href: "/admin/agenda", icon: CalendarDays },
    { name: "Equipos (Clubes)", href: "/admin/equipos", icon: Users },
    { name: "Tesorería", href: "/admin/tesoreria", icon: Wallet },
    { name: "Trámites", href: "/admin/tramites", icon: ClipboardList },
    { name: "Colegio de Árbitros", href: "/admin/colegiodearbitros", icon: ShieldCheck },
    { name: "Tribunal de Disciplina", href: "/admin/tribunal/sanciones", icon: Scale },
    { name: "Noticias", href: "/admin/noticias", icon: Newspaper },
    { name: "Descargas", href: "/admin/descargas", icon: Download },
    { name: "Reglamento", href: "/admin/reglamento", icon: FileText },
    { name: "Estadísticas", href: "/admin/estadisticas", icon: BarChart3 },
    { name: "Mensajería", href: "/admin/mensajeria", icon: MessageSquare },
    { name: "Configuración", href: "/admin/configuracion", icon: Settings },
  ];

  return (
    <div className="min-h-screen flex bg-slate-100 font-sans">
      {/* Botón de Menú para Móviles */}
      <button
        id="btn-admin-sidebar-toggle"
        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
        className="md:hidden fixed top-4 left-4 z-50 p-2 bg-[#1A2A44] text-white rounded-xl shadow-md"
      >
        {isSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>

      {/* Sidebar Fijo en Escritorio y Desplizable en Móvil */}
      <aside
        id="admin-sidebar"
        className={`w-64 bg-[#1A2A44] text-white flex flex-col justify-between p-4 z-40 transition-all duration-300 fixed md:sticky top-0 h-screen ${isSidebarOpen ? "left-0" : "-left-64 md:left-0"
          }`}
      >
        <div className="flex flex-col gap-6">
          {/* Logo / Header */}
          <div className="flex items-center gap-3 border-b border-slate-750 pb-4">
            <div className="w-10 h-10 bg-white rounded-full p-1 flex items-center justify-center shadow-md shrink-0 overflow-hidden ring-2 ring-[#F97316]/60">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-fvf.png"
                alt="Escudo FVF"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <span className="font-serif text-base font-bold block leading-tight">Panel Admin</span>
              <span className="text-[10px] text-orange-300 font-bold uppercase tracking-widest block">
                FVF · Tierra del Fuego
              </span>
            </div>
          </div>

          {/* Menú de Navegación */}
          <nav className="flex flex-col gap-1">
            {menuItems.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                id={`admin-menu-${item.name.toLowerCase().replace(/\s+/g, "-")}`}
                onClick={() => setIsSidebarOpen(false)}
                className="flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-800 hover:text-[#F97316] transition-colors"
              >
                <item.icon className="w-4 h-4 text-slate-450" />
                {item.name}
                {item.href === "/admin/mensajeria" && <BadgeMensajeria />}
              </Link>
            ))}
          </nav>
        </div>

        {/* Footer del Sidebar */}
        <div className="border-t border-slate-750 pt-4 flex flex-col gap-2">
          <div className="flex items-center gap-3 px-2 py-1">
            <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center font-bold text-xs">
              AD
            </div>
            <div>
              <p className="text-xs font-bold truncate">Administrador FVF</p>
              <span className="text-[9px] text-[#F97316] font-bold">Acceso Total</span>
            </div>
          </div>
          <BotonCerrarSesion />
        </div>
      </aside>

      {/* Área del Contenido Principal (padding inferior extra en móvil para la barra de navegación) */}
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 p-6 md:p-8 pb-24 md:pb-8 overflow-y-auto">
          {children}
        </main>
      </div>

      {/* Barra de navegación inferior estilo app (solo móvil) */}
      <BottomNav rol="admin" />
    </div>
  );
}
