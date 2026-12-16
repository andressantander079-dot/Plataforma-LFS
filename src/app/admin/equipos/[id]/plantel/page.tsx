import { notFound } from "next/navigation";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import type { EstadoJugador } from "@/lib/core/rules/jugadoresRules";
import {
  PlantelInteractivo,
  type JugadorPlantel,
  type UsuarioClub,
} from "@/components/admin/PlantelInteractivo";
import { FormularioPaseHistorico } from "@/components/pases/FormularioPaseHistorico";
import { GestionPlanteles, type PlantelResumen } from "@/components/admin/GestionPlanteles";

/**
 * PLANTEL DE UN CLUB (server component)
 * Trae club, jugadores (con documentos, foto y fecha de nacimiento), categorías y usuarios
 * con acceso desde Supabase y se los pasa al componente interactivo.
 */

interface PlayerRow {
  player_id: string;
  players: {
    id: string;
    dni: string;
    first_name: string;
    last_name: string;
    status: EstadoJugador;
    fecha_nacimiento?: string | null;
    foto_path?: string | null;
    numero_camiseta?: number | null;
    documents: Record<string, string> | null;
  } | null;
  categories: { id: string; name: string } | null;
}

interface Category {
  id: string;
  name: string;
  level_hierarchy: number;
  monto_inscripcion?: number | null;
}

export default async function ClubPlantelAdmin({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ nuevo?: string }>;
}) {
  const { id } = await params;
  const { nuevo } = await searchParams;
  const supabase = await createLfsServerClient();

  // 1. Datos del club
  const { data: club } = await supabase
    .from("clubs")
    .select("id, name")
    .eq("id", id)
    .single();

  if (!club) notFound();

  // 2. Categorías de la liga (para el formulario del panel)
  const { data: categoriesInitial, error: catErr } = await supabase
    .from("categories")
    .select("id, name, level_hierarchy, monto_inscripcion")
    .order("level_hierarchy");
  let categories = categoriesInitial;
  if (catErr) {
    const fbCat = await supabase
      .from("categories")
      .select("id, name, level_hierarchy")
      .order("level_hierarchy");
    categories = (fbCat.data ?? []).map((c) => ({ ...c, monto_inscripcion: 0 }));
  }

  // 3. Jugadores del club con sus categorías
  const { data: rows } = await supabase
    .from("player_categories")
    .select(
      "player_id, players ( id, dni, first_name, last_name, status, fecha_nacimiento, foto_path, documents, numero_camiseta ), categories ( id, name )"
    )
    .eq("club_id", id);

  // 4. Usuarios con acceso al panel del club
  const { data: usuarios } = await supabase
    .from("profiles")
    .select("id, full_name, email, created_at")
    .eq("club_id", id)
    .order("created_at");

  // 4b. Planteles del club (Paso 10B: la inscripción exige plantel existente)
  const { data: plantelesRows } = await supabase
    .from("club_planteles")
    .select("id, category_id, categories ( id, name, level_hierarchy )")
    .eq("club_id", id);

  // 4c. Cantidad de jugadores por categoría (para saber qué planteles están vacíos)
  const jugadoresPorCategoriaId = new Map<string, number>();
  for (const row of (rows ?? []) as unknown as PlayerRow[]) {
    const catId = row.categories?.id;
    if (catId) {
      jugadoresPorCategoriaId.set(catId, (jugadoresPorCategoriaId.get(catId) ?? 0) + 1);
    }
  }

  interface PlantelRow {
    id: string;
    category_id: string;
    categories: { id: string; name: string; level_hierarchy: number } | null;
  }

  const planteles: PlantelResumen[] = ((plantelesRows ?? []) as unknown as PlantelRow[])
    .filter((p) => p.categories)
    .map((p) => ({
      plantelId: p.id,
      categoryId: p.category_id,
      categoriaNombre: p.categories!.name,
      cantidadJugadores: jugadoresPorCategoriaId.get(p.category_id) ?? 0,
    }))
    .sort((a, b) => a.categoriaNombre.localeCompare(b.categoriaNombre));

  const idsConPlantel = new Set(planteles.map((p) => p.categoryId));
  const todasLasCategorias = (categories ?? []) as Category[];
  const categoriasSinPlantel = todasLasCategorias.filter((c) => !idsConPlantel.has(c.id));
  // Para inscribir solo se ofrecen categorías con plantel creado
  const categoriasConPlantel = todasLasCategorias.filter((c) => idsConPlantel.has(c.id));

  const urlFotos = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/fotos-jugadores/`;

  // 5. Agrupar: un jugador puede aparecer en varias filas (una por categoría)
  const mapa = new Map<string, JugadorPlantel>();
  for (const row of (rows ?? []) as unknown as PlayerRow[]) {
    if (!row.players) continue;
    const existente = mapa.get(row.player_id);
    const categoria = row.categories?.name;
    if (existente) {
      if (categoria && !existente.categories.includes(categoria)) {
        existente.categories.push(categoria);
      }
    } else {
      mapa.set(row.player_id, {
        id: row.players.id,
        dni: row.players.dni,
        fullName: `${row.players.last_name}, ${row.players.first_name}`,
        status: row.players.status,
        fechaNacimiento: row.players.fecha_nacimiento ?? null,
        fotoUrl: row.players.foto_path ? `${urlFotos}${row.players.foto_path}` : null,
        numeroCamiseta: row.players.numero_camiseta ?? null,
        categories: categoria ? [categoria] : [],
        documents: (row.players.documents as Record<string, string>) ?? {},
      });
    }
  }

  const jugadores = Array.from(mapa.values()).sort((a, b) =>
    a.fullName.localeCompare(b.fullName)
  );

  // 6. Todos los clubes (para la carga de pases históricos en papel)
  const { data: todosLosClubes } = await supabase
    .from("clubs")
    .select("id, name")
    .order("name");

  return (
    <div className="flex flex-col gap-6">
      {/* Paso 10B: gestión de planteles (requisito previo a inscribir jugadores) */}
      <GestionPlanteles
        clubId={club.id}
        planteles={planteles}
        categoriasSinPlantel={categoriasSinPlantel}
      />

      <PlantelInteractivo
        clubId={club.id}
        clubName={club.name}
        jugadores={jugadores}
        categories={categoriasConPlantel}
        usuarios={(usuarios ?? []) as UsuarioClub[]}
        abrirPanelInicial={nuevo === "1"}
      />

      {/* Paso 9B: registro de pases históricos en papel (solo carga, no altera nada) */}
      <FormularioPaseHistorico clubes={(todosLosClubes ?? []) as { id: string; name: string }[]} />
    </div>
  );
}
