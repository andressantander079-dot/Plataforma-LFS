import { NavegacionPublicaFvf } from "@/components/home/NavegacionPublicaFvf";

export default function EnVivoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 overflow-x-clip pb-20 lg:pb-0">
      <NavegacionPublicaFvf />
      <div className="flex-1 flex flex-col">{children}</div>
    </div>
  );
}
