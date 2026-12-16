import { redirect } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import type { EstadoJugador } from "@/lib/core/rules/jugadoresRules";
import {
  PlantelClubInteractivo,
  type PlantelUI,
  type JugadorFila,
  type CategoriaConRangoUI,
} from "@/components/club/PlantelClubInteractivo";
import { BotonCerrarSesion } from "@/components/auth/BotonCerrarSesion";

export const dynamic = "force-dynamic";

/**
 * PLANTELES DEL CLUB (rol club) — Paso 10B.
 * Flujo: 1) el club CREA sus planteles (uno por categoría) →
 * 2) inscribe jugadores DENTRO de cada plantel (DNI único, fecha de
 * nacimiento y foto obligatorias; la categoría tiene que ser la de su año).
 */

interface PlayerRow {
  player_id: string;
  category_id: string;
  players: {
    id: string;
    dni: string;
    first_name: string;
    last_name: string;
    numero_camiseta?: number | null;
    status: EstadoJugador;
    fecha_nacimiento: string | null;
    foto_path: string | null;
    documents: Record<string, string> | null;
    inscripcion_arancel?: number | null;
    inscripcion_monto_informado?: number | null;
    inscripcion_charge_id?: string | null;
  } | null;
}

interface PlantelRow {
  id: string;
  category_id: string;
  categories: {
    id: string;
    name: string;
    level_hierarchy: number;
    anio_desde: number | null;
    anio_hasta: number | null;
    monto_inscripcion?: number | null;
  } | null;
}

export default async function ClubPlanteles() {
  const supabase = await createLfsServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Perfil del usuario logueado: a qué club pertenece
  const { data: profile } = await supabase
    .from("profiles")
    .select("club_id")
    .eq("id", user.id)
    .single();

  if (!profile?.club_id) {
    return (
      <main className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 max-w-md text-center flex flex-col items-center gap-3">
          <AlertCircle className="w-8 h-8 text-orange-500" />
          <h1 className="font-serif text-xl font-bold text-[#1A2A44]">
            Usuario sin club asignado
          </h1>
          <p className="text-slate-500 text-sm">
            Tu usuario todavía no está vinculado a ningún club. Pedile a la
            federación que asigne tu cuenta desde el panel de administración.
          </p>
          <div className="w-40">
            <BotonCerrarSesion />
          </div>
        </div>
      </main>
    );
  }

  const clubId = profile.club_id;

  const { data: club } = await supabase
    .from("clubs")
    .select("id, name")
    .eq("id", clubId)
    .single();

  if (!club) redirect("/login");

  // 1. Todas las categorías de la liga (con sus rangos de años y arancel de inscripción)
  const { data: categoriesInitial, error: catErr } = await supabase
    .from("categories")
    .select("id, name, level_hierarchy, anio_desde, anio_hasta, monto_inscripcion")
    .order("level_hierarchy");
  let categories = categoriesInitial;
  if (catErr) {
    const fb = await supabase
      .from("categories")
      .select("id, name, level_hierarchy, anio_desde, anio_hasta")
      .order("level_hierarchy");
    categories = (fb.data ?? []).map((c) => ({ ...c, monto_inscripcion: 0 }));
  }

  const todasLasCategorias = (categories ?? []) as CategoriaConRangoUI[];
  const montoCatPorId = new Map<string, number>(
    todasLasCategorias.map((c) => [c.id, Number(c.monto_inscripcion ?? 0)])
  );

  // 2. Planteles creados por el club
  const { data: plantelesRows } = await supabase
    .from("club_planteles")
    .select("id, category_id, categories ( id, name, level_hierarchy, anio_desde, anio_hasta )")
    .eq("club_id", clubId);

  // 3. Jugadores del club (con su categoría para repartirlos por plantel)
  const { data: rowsInitial, error: rowsErr } = await supabase
    .from("player_categories")
    .select(
      "player_id, category_id, players ( id, dni, first_name, last_name, numero_camiseta, status, fecha_nacimiento, foto_path, documents, inscripcion_arancel, inscripcion_monto_informado, inscripcion_charge_id )"
    )
    .eq("club_id", clubId);
  let rows = rowsInitial;
  if (rowsErr) {
    const fbRows = await supabase
      .from("player_categories")
      .select(
        "player_id, category_id, players ( id, dni, first_name, last_name, numero_camiseta, status, fecha_nacimiento, foto_path, documents )"
      )
      .eq("club_id", clubId);
    rows = (fbRows.data ?? []) as unknown as typeof rows;
  }

  // Consultar pagos aprobados por cargo de inscripción del club (solo para futuras inscripciones)
  const chargeIds = Array.from(
    new Set(
      ((rows ?? []) as unknown as PlayerRow[])
        .map((r) => r.players?.inscripcion_charge_id)
        .filter((cid): cid is string => Boolean(cid))
    )
  );
  const pagadoPorCargo = new Map<string, number>();
  const montoCargoPorId = new Map<string, number>();
  if (chargeIds.length > 0) {
    const [{ data: cargos }, { data: pagos }] = await Promise.all([
      supabase.from("treasury_charges").select("id, monto").in("id", chargeIds),
      supabase
        .from("treasury_payments")
        .select("charge_id, monto")
        .in("charge_id", chargeIds)
        .eq("status", "aprobado"),
    ]);
    for (const c of cargos ?? []) {
      montoCargoPorId.set(c.id as string, Number(c.monto ?? 0));
    }
    for (const p of pagos ?? []) {
      const cid = p.charge_id as string;
      pagadoPorCargo.set(cid, (pagadoPorCargo.get(cid) ?? 0) + Number(p.monto ?? 0));
    }
  }

  // URL pública del bucket de fotos (carpeta = club)
  const urlFotos = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/fotos-jugadores/`;

  // Repartir jugadores por categoría
  const jugadoresPorCategoria = new Map<string, JugadorFila[]>();
  for (const row of (rows ?? []) as unknown as PlayerRow[]) {
    if (!row.players) continue;
    const docsMap = (row.players.documents as Record<string, string>) ?? {};
    const cid = row.players.inscripcion_charge_id ?? null;
    const arancel =
      row.players.inscripcion_arancel !== undefined && row.players.inscripcion_arancel !== null
        ? Number(row.players.inscripcion_arancel)
        : null;
    const pagadoTes = cid ? (pagadoPorCargo.get(cid) ?? 0) : 0;
    const baseCargo = cid ? (montoCargoPorId.get(cid) ?? arancel ?? 0) : (arancel ?? 0);
    const saldoTes = arancel !== null ? Math.max(0, Math.round((baseCargo - pagadoTes) * 100) / 100) : 0;
    const lista = jugadoresPorCategoria.get(row.category_id) ?? [];
    lista.push({
      id: row.players.id,
      dni: row.players.dni,
      fullName: `${row.players.last_name}, ${row.players.first_name}`,
      status: row.players.status,
      fechaNacimiento: row.players.fecha_nacimiento,
      fotoUrl: row.players.foto_path ? `${urlFotos}${row.players.foto_path}` : null,
      numeroCamiseta: row.players.numero_camiseta ?? null,
      documentosCargados: Object.keys(docsMap),
      documents: docsMap,
      inscripcionArancel: arancel,
      inscripcionMontoInformado: Number(row.players.inscripcion_monto_informado ?? 0),
      inscripcionChargeId: cid,
      inscripcionPagadoTesoreria: pagadoTes,
      inscripcionSaldoTesoreria: saldoTes,
    });
    jugadoresPorCategoria.set(row.category_id, lista);
  }

  const planteles: PlantelUI[] = ((plantelesRows ?? []) as unknown as PlantelRow[])
    .filter((p) => p.categories)
    .map((p) => ({
      plantelId: p.id,
      categoria: {
        ...(p.categories as CategoriaConRangoUI),
        monto_inscripcion: montoCatPorId.get(p.category_id) ?? 0,
      },
      jugadores: (jugadoresPorCategoria.get(p.category_id) ?? []).sort((a, b) =>
        a.fullName.localeCompare(b.fullName)
      ),
    }))
    .sort((a, b) => a.categoria.level_hierarchy - b.categoria.level_hierarchy);

  const idsConPlantel = new Set(planteles.map((p) => p.categoria.id));
  const categoriasSinPlantel = todasLasCategorias.filter((c) => !idsConPlantel.has(c.id));

  return (
    <PlantelClubInteractivo
      clubId={club.id}
      clubName={club.name}
      planteles={planteles}
      categoriasSinPlantel={categoriasSinPlantel}
    />
  );
}
