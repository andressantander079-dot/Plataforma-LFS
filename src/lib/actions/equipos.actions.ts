"use server";

import { revalidatePath } from "next/cache";
import { createLfsServerClient } from "@/lib/infrastructure/supabase/server";
import { createLfsAdminClient } from "@/lib/infrastructure/supabase/admin";
import {
  anioDeFecha,
  validarCategoriasPorAnio,
  validarMontoAbonadoInscripcion,
  DOCUMENTOS_INSCRIPCION,
  type CategoriaConRango,
} from "@/lib/core/rules/jugadoresRules";
import { parsearPesosAr } from "@/lib/core/tesoreria/money";
import { registrarMovimientoInscripcionJugador } from "@/lib/infrastructure/inscripcionTesoreria";
import {
  InscripcionJugadorInputSchema,
  type ActionResponse,
  type InscripcionJugadorInput,
  type PlayerStatus,
} from "@/lib/core/rules/pasesRules";

/**
 * ACCIONES DEL MÓDULO EQUIPOS (Pasos 2 y 4)
 * Se ejecutan en el servidor de forma segura.
 * Nunca exponen claves ni permiten operaciones a usuarios sin rol admin.
 */

type ActionResult = { ok: boolean; error?: string; aviso?: string };

interface Representante {
  full_name: string;
  dni: string;
  phone: string;
  cargo: string;
}

// Verifica que haya sesión y que el usuario sea admin
async function requireAdmin() {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { supabase, error: "No hay sesión activa. Iniciá sesión nuevamente." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin") {
    return { supabase, error: "Solo el administrador puede realizar esta operación." };
  }

  return { supabase, error: null };
}

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim();
}

// Verifica sesión y que el usuario sea admin O el club dueño del clubId (Paso 10:
// el club inscribe sus propios jugadores; la liga sigue pudiendo en cualquier club)
async function requireAdminOClubDuenio(clubId: string) {
  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { supabase, error: "No hay sesión activa. Iniciá sesión nuevamente.", esAdmin: false };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, club_id")
    .eq("id", user.id)
    .single();

  if (profile?.role === "admin") {
    return { supabase, error: null, esAdmin: true, userId: user.id };
  }
  if (profile?.role === "club" && profile.club_id === clubId) {
    return { supabase, error: null, esAdmin: false, userId: user.id };
  }
  return {
    supabase,
    error: "Solo la liga o el propio club pueden inscribir jugadores en este plantel.",
    esAdmin: false,
    userId: user.id,
  };
}

// Crea el usuario de acceso del club y lo vincula (usa la clave service_role)
async function crearUsuarioClub(
  clubId: string,
  clubName: string,
  email: string,
  password: string
): Promise<{ error?: string }> {
  const admin = createLfsAdminClient();

  const { data: nuevoUsuario, error: authError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: clubName },
  });

  if (authError) {
    if (authError.message.toLowerCase().includes("already")) {
      return { error: `El correo ${email} ya está registrado en el sistema.` };
    }
    return { error: `No se pudo crear el usuario: ${authError.message}` };
  }

  // Vincular el perfil con el club (el trigger ya creó la fila de profile)
  const { error: linkError } = await admin
    .from("profiles")
    .update({ club_id: clubId, full_name: clubName })
    .eq("id", nuevoUsuario.user.id);

  if (linkError) {
    return { error: `El usuario se creó pero no se vinculó al club: ${linkError.message}` };
  }

  return {};
}

// ---------- CREAR CLUB (con representantes extra y credenciales opcionales) ----------
export async function crearClub(formData: FormData): Promise<ActionResult> {
  const name = texto(formData, "name");
  const president_name = texto(formData, "president_name");
  const president_dni = texto(formData, "president_dni");
  const president_phone = texto(formData, "president_phone");
  const treasurer_name = texto(formData, "treasurer_name");
  const treasurer_dni = texto(formData, "treasurer_dni");
  const treasurer_phone = texto(formData, "treasurer_phone");
  const status = texto(formData, "status") || "inhabilitado";
  const club_email = texto(formData, "club_email");
  const club_password = texto(formData, "club_password");

  if (
    !name || !president_name || !president_dni || !president_phone ||
    !treasurer_name || !treasurer_dni || !treasurer_phone
  ) {
    return { ok: false, error: "Completá todos los campos obligatorios." };
  }

  const estadosValidos = ["inhabilitado", "en_revision", "habilitado"];
  if (!estadosValidos.includes(status)) {
    return { ok: false, error: "Estado de habilitación inválido." };
  }

  // Credenciales: o las dos completas o ninguna
  if ((club_email && !club_password) || (!club_email && club_password)) {
    return { ok: false, error: "Para asignar credenciales, completá el email Y la contraseña." };
  }
  if (club_password && club_password.length < 6) {
    return { ok: false, error: "La contraseña del club debe tener al menos 6 caracteres." };
  }

  // Representantes extra (vienen como JSON desde el formulario)
  let representantes: Representante[] = [];
  const repsRaw = texto(formData, "representantes");
  if (repsRaw) {
    try {
      representantes = JSON.parse(repsRaw) as Representante[];
    } catch {
      return { ok: false, error: "Los datos de los representantes llegaron con un formato inválido." };
    }
  }

  const { supabase, error } = await requireAdmin();
  if (error) return { ok: false, error };

  // 1. Crear el club
  const { data: club, error: dbError } = await supabase
    .from("clubs")
    .insert({
      name,
      president_name,
      president_dni,
      president_phone,
      treasurer_name,
      treasurer_dni,
      treasurer_phone,
      status,
    })
    .select("id")
    .single();

  if (dbError) {
    if (dbError.code === "23505") {
      return { ok: false, error: `Ya existe un club llamado "${name}".` };
    }
    return { ok: false, error: `Error de base de datos: ${dbError.message}` };
  }

  const avisos: string[] = [];

  // 2. Guardar los representantes extra
  const repsValidos = representantes.filter(
    (r) => r.full_name.trim() && r.dni.trim() && r.phone.trim()
  );
  if (repsValidos.length > 0) {
    const { error: repsError } = await supabase.from("club_representatives").insert(
      repsValidos.map((r) => ({
        club_id: club.id,
        full_name: r.full_name.trim(),
        dni: r.dni.trim(),
        phone: r.phone.trim(),
        cargo: r.cargo || "Delegado",
      }))
    );
    if (repsError) {
      avisos.push(`El club se creó pero fallaron los representantes: ${repsError.message}`);
    }
  }

  // 3. Crear las credenciales de acceso (si se completaron)
  if (club_email && club_password) {
    const { error: credError } = await crearUsuarioClub(
      club.id,
      name,
      club_email,
      club_password
    );
    if (credError) {
      avisos.push(`El club se creó pero fallaron las credenciales: ${credError}`);
    }
  }

  revalidatePath("/admin/equipos");
  return {
    ok: true,
    aviso: avisos.length > 0 ? avisos.join(" | ") : undefined,
  };
}

// ---------- CAMBIAR ESTADO DE HABILITACIÓN DEL CLUB ----------
export async function cambiarEstadoClub(
  clubId: string,
  nuevoEstado: "inhabilitado" | "en_revision" | "habilitado"
): Promise<ActionResult> {
  if (!clubId) return { ok: false, error: "Falta el club." };

  const estadosValidos = ["inhabilitado", "en_revision", "habilitado"];
  if (!estadosValidos.includes(nuevoEstado)) {
    return { ok: false, error: "Estado de habilitación inválido." };
  }

  const { error } = await requireAdmin();
  if (error) return { ok: false, error };

  const admin = createLfsAdminClient();
  const { error: dbError } = await admin
    .from("clubs")
    .update({ status: nuevoEstado })
    .eq("id", clubId);

  if (dbError) {
    return { ok: false, error: `Error al actualizar estado: ${dbError.message}` };
  }

  revalidatePath("/admin/equipos");
  revalidatePath("/club/dashboard");
  revalidatePath("/club/planteles");
  revalidatePath("/club/tramites");
  return { ok: true };
}

// ---------- ASIGNAR CREDENCIALES A UN CLUB EXISTENTE ----------
export async function asignarCredencialesClub(
  clubId: string,
  formData: FormData
): Promise<ActionResult> {
  const email = texto(formData, "email");
  const password = texto(formData, "password");

  if (!email || !password) {
    return { ok: false, error: "Completá el email y la contraseña." };
  }
  if (password.length < 6) {
    return { ok: false, error: "La contraseña debe tener al menos 6 caracteres." };
  }

  const { supabase, error } = await requireAdmin();
  if (error) return { ok: false, error };

  const { data: club } = await supabase
    .from("clubs")
    .select("name")
    .eq("id", clubId)
    .single();

  if (!club) return { ok: false, error: "El club no existe." };

  const { error: credError } = await crearUsuarioClub(clubId, club.name, email, password);
  if (credError) return { ok: false, error: credError };

  revalidatePath(`/admin/equipos/${clubId}/plantel`);
  return { ok: true };
}

// ---------- INSCRIBIR JUGADOR ----------
export async function inscribirJugador(
  clubId: string,
  formData: FormData
): Promise<ActionResult> {
  const first_name = texto(formData, "first_name");
  const last_name = texto(formData, "last_name");
  const dni = texto(formData, "dni");
  const fecha_nacimiento = texto(formData, "fecha_nacimiento");
  const categoryIds = formData.getAll("categoryIds").map(String);

  if (!first_name || !last_name || !dni) {
    return { ok: false, error: "Completá nombre, apellido y DNI." };
  }
  if (!/^\d{6,10}$/.test(dni)) {
    return { ok: false, error: "El DNI debe tener entre 6 y 10 números, sin puntos ni letras." };
  }

  // Fecha de nacimiento OBLIGATORIA (Paso 9B): define la categoría por año
  if (!fecha_nacimiento) {
    return { ok: false, error: "Cargá la fecha de nacimiento: define en qué categoría juega." };
  }
  const nac = new Date(`${fecha_nacimiento}T00:00:00`);
  if (Number.isNaN(nac.getTime()) || !anioDeFecha(fecha_nacimiento)) {
    return { ok: false, error: "La fecha de nacimiento no es válida." };
  }
  if (nac > new Date()) {
    return { ok: false, error: "La fecha de nacimiento no puede ser futura." };
  }

  if (categoryIds.length === 0) {
    return { ok: false, error: "Asigná al menos una categoría al jugador." };
  }

  // Foto OBLIGATORIA (Paso 10B): es la cara del jugador en planillas y pases
  const foto = formData.get("foto") as File | null;
  if (!foto || foto.size === 0) {
    return { ok: false, error: "Falta la foto del jugador (obligatoria para inscribirlo)." };
  }
  if (!foto.type.startsWith("image/")) {
    return { ok: false, error: "La foto tiene que ser una imagen (JPG, PNG o WebP)." };
  }
  if (foto.size > 5 * 1024 * 1024) {
    return { ok: false, error: "La foto no puede pesar más de 5 MB." };
  }

  // Número de camiseta opcional (1 a 99)
  const numeroCamisetaRaw = formData.get("numero_camiseta");
  let numero_camiseta: number | null = null;
  if (numeroCamisetaRaw && String(numeroCamisetaRaw).trim() !== "") {
    const num = Number(numeroCamisetaRaw);
    if (!Number.isNaN(num) && num >= 1 && num <= 99) {
      numero_camiseta = Math.floor(num);
    }
  }

  // Documentos de inscripción (Paso 10B):
  // DNI + CEMAD médico + CEMAD de autorización + comprobante de federación.
  // Si no se adjuntan todos en el momento, se aceptan los disponibles y el jugador
  // se inscribe pasando a ser revisado por la federación con la documentación faltante.
  const documentosArchivos: { clave: string; archivo: File }[] = [];
  for (const doc of DOCUMENTOS_INSCRIPCION) {
    const archivo = formData.get(`doc_${doc.clave}`) as File | null;
    if (!archivo || archivo.size === 0) {
      continue;
    }
    const esImagen = archivo.type.startsWith("image/");
    const esPdf = archivo.type === "application/pdf";
    if (!esImagen && !esPdf) {
      return { ok: false, error: `El documento "${doc.nombre}" tiene que ser PDF o imagen.` };
    }
    if (archivo.size > 5 * 1024 * 1024) {
      return { ok: false, error: `El documento "${doc.nombre}" no puede pesar más de 5 MB.` };
    }
    documentosArchivos.push({ clave: doc.clave, archivo });
  }

  // Monto declarado como abonado en la inscripción (soporta 1 o 2 pagos)
  const montoAbonado = Math.max(0, parsearPesosAr(formData.get("monto_abonado") as string));
  const adminResolucion = texto(formData, "admin_resolucion");

  // Paso 10: la liga inscribe en cualquier club; el club solo en el suyo
  const { supabase, error, esAdmin, userId } = await requireAdminOClubDuenio(clubId);
  if (error) return { ok: false, error };

  // Validación por año de nacimiento — REGLA ESTRICTA (Paso 10B)
  const { data: categoriasInitial, error: catErr } = await supabase
    .from("categories")
    .select("id, name, level_hierarchy, anio_desde, anio_hasta, monto_inscripcion");
  let categorias = categoriasInitial;
  if (catErr) {
    const fbCat = await supabase
      .from("categories")
      .select("id, name, level_hierarchy, anio_desde, anio_hasta");
    categorias = (fbCat.data ?? []).map((c) => ({ ...c, monto_inscripcion: 0 }));
  }

  const validacionAnio = validarCategoriasPorAnio(
    anioDeFecha(fecha_nacimiento) as number,
    categoryIds,
    (categorias ?? []) as CategoriaConRango[]
  );
  if (!validacionAnio.ok) {
    return { ok: false, error: validacionAnio.error };
  }

  // Arancel vigente de la categoría seleccionada
  const catElegida = (categorias ?? []).find((c) => categoryIds.includes(c.id as string));
  const arancelCategoria = Math.max(
    0,
    Number((catElegida as { monto_inscripcion?: number | null } | undefined)?.monto_inscripcion ?? 0)
  );
  const tieneComprobante = documentosArchivos.some((d) => d.clave === "comprobante_federacion");
  const validacionPago = validarMontoAbonadoInscripcion({
    arancel: arancelCategoria,
    montoAbonado,
    tieneComprobante,
  });
  if (!validacionPago.ok) {
    return { ok: false, error: validacionPago.error };
  }

  // Planteles (Paso 10B): primero hay que CREAR el plantel de la categoría
  const { data: planteles } = await supabase
    .from("club_planteles")
    .select("category_id")
    .eq("club_id", clubId)
    .in("category_id", categoryIds);

  const conPlantel = new Set((planteles ?? []).map((p) => p.category_id as string));
  const sinPlantel = (categorias ?? []).filter(
    (c) => categoryIds.includes(c.id as string) && !conPlantel.has(c.id as string)
  );
  if (sinPlantel.length > 0) {
    const nombres = sinPlantel.map((c) => c.name as string).join(", ");
    return {
      ok: false,
      error: `Primero creá el plantel de ${nombres} desde la pantalla de Planteles, y después inscribí al jugador ahí.`,
    };
  }

  // 1. Crear el jugador (el DNI es único en toda la liga).
  // Las inscripciones enviadas por los clubes SIEMPRE quedan en "pendiente" hasta habilitación FVF.
  let statusInicial: "activo" | "pendiente" | "en_deuda" = "pendiente";
  if (esAdmin) {
    if (arancelCategoria <= 0) {
      statusInicial = "activo";
    } else if (adminResolucion === "aprobar_directo" && montoAbonado >= arancelCategoria) {
      statusInicial = "activo";
    } else if (adminResolucion === "habilitar_en_deuda") {
      statusInicial = "en_deuda";
    } else {
      statusInicial = "pendiente";
    }
  }

  const baseInsert: Record<string, unknown> = {
    dni,
    first_name,
    last_name,
    fecha_nacimiento,
    status: statusInicial,
    inscripcion_arancel: arancelCategoria,
    inscripcion_monto_informado: montoAbonado,
  };
  if (numero_camiseta !== null) {
    baseInsert.numero_camiseta = numero_camiseta;
  }

  let playerRes = await supabase.from("players").insert(baseInsert).select("id").single();

  // Fallback progresivo si faltara alguna columna opcional de SQL
  if (
    playerRes.error &&
    /numero_camiseta|inscripcion_arancel|inscripcion_monto_informado/i.test(
      playerRes.error.message ?? ""
    )
  ) {
    if (
      /inscripcion_arancel/i.test(playerRes.error.message ?? "") &&
      (arancelCategoria > 0 || montoAbonado > 0)
    ) {
      return {
        ok: false,
        error:
          "Falta ejecutar el script supabase_inscripcion_jugadores_tesoreria.sql en Supabase para registrar inscripciones con arancel.",
      };
    }
    const sinNuevos = {
      dni,
      first_name,
      last_name,
      fecha_nacimiento,
      status: statusInicial,
      ...(numero_camiseta !== null && !/numero_camiseta/i.test(playerRes.error.message ?? "")
        ? { numero_camiseta }
        : {}),
    };
    playerRes = await supabase.from("players").insert(sinNuevos).select("id").single();
  }

  const { data: player, error: playerError } = playerRes;

  if (playerError) {
    if (playerError.code === "23505") {
      return {
        ok: false,
        error: `Ya existe un jugador con el DNI ${dni}. Si cambió de club, corresponde un pase (módulo Trámites).`,
      };
    }
    return { ok: false, error: `Error al crear el jugador: ${playerError.message}` };
  }

  // 2. Vincularlo a las categorías seleccionadas dentro de este club
  const vinculos = categoryIds.map((category_id) => ({
    player_id: player.id,
    category_id,
    club_id: clubId,
  }));

  const { error: linkError } = await supabase
    .from("player_categories")
    .insert(vinculos);

  if (linkError) {
    return {
      ok: false,
      error: `El jugador se creó pero falló la asignación de categorías: ${linkError.message}`,
    };
  }

  // 3. Subir la foto y los 4 documentos obligatorios, y vincular todo al
  //    jugador. Si algo falla, se deshace el alta completo (jugador, vínculos
  //    y archivos) para no dejar inscripciones a medias.
  const admin = createLfsAdminClient();

  const extFoto = foto.type.includes("png")
    ? "png"
    : foto.type.includes("webp")
      ? "webp"
      : "jpg";
  const fotoPath = `${clubId}/${player.id}.${extFoto}`;

  const { error: errorFoto } = await supabase.storage
    .from("fotos-jugadores")
    .upload(fotoPath, foto, { contentType: foto.type, upsert: true });

  if (errorFoto) {
    await admin.from("player_categories").delete().eq("player_id", player.id);
    await admin.from("players").delete().eq("id", player.id);
    return {
      ok: false,
      error: "No se pudo subir la foto y no se inscribió al jugador. Probá con otra foto.",
    };
  }

  // Subir los documentos al bucket privado (misma convención del Paso 3)
  const documents: Record<string, string> = {};
  for (const { clave, archivo } of documentosArchivos) {
    const ext = archivo.type === "application/pdf"
      ? "pdf"
      : archivo.type.includes("png")
        ? "png"
        : archivo.type.includes("webp")
          ? "webp"
          : "jpg";
    const ruta = `${clubId}/${player.id}/${clave}.${ext}`;
    const { error: errorDoc } = await supabase.storage
      .from("documentos-jugadores")
      .upload(ruta, archivo, { contentType: archivo.type, upsert: true });
    if (errorDoc) {
      const nombreDoc = DOCUMENTOS_INSCRIPCION.find((d) => d.clave === clave)?.nombre ?? clave;
      await admin.from("player_categories").delete().eq("player_id", player.id);
      await admin.from("players").delete().eq("id", player.id);
      return {
        ok: false,
        error: `No se pudo subir el documento "${nombreDoc}" y no se inscribió al jugador. Probá de nuevo.`,
      };
    }
    documents[clave] = ruta;
  }

  const { data: dataFoto, error: errorRpc } = await supabase.rpc(
    "club_actualizar_jugador",
    { p_player_id: player.id, p_foto_path: fotoPath, p_documents: documents }
  );
  if (errorRpc || dataFoto !== "OK") {
    await admin.from("player_categories").delete().eq("player_id", player.id);
    await admin.from("players").delete().eq("id", player.id);
    return {
      ok: false,
      error: "No se pudo vincular la documentación y no se inscribió al jugador. Probá de nuevo.",
    };
  }

  // 4. Si el Admin resolvió directo en la carga (Aprobar directo o Habilitar en deuda)
  //    y hay arancel > 0, registrar automáticamente en Tesorería.
  if (
    esAdmin &&
    userId &&
    arancelCategoria > 0 &&
    (adminResolucion === "aprobar_directo" || adminResolucion === "habilitar_en_deuda")
  ) {
    const mov = await registrarMovimientoInscripcionJugador({
      admin,
      operatorUserId: userId,
      playerId: player.id,
      clubId,
      playerNombreCompleto: `${last_name}, ${first_name}`,
      categoriaNombre: (catElegida?.name as string | undefined) ?? "",
      arancel: arancelCategoria,
      montoCobrarAhora: montoAbonado,
      metodo: "transferencia",
      origenCobro: documents["comprobante_federacion"] ? "club_comprobante" : "caja_presencial",
      comprobanteDocPath: documents["comprobante_federacion"] ?? null,
    });
    if (!mov.ok) {
      await admin.from("player_categories").delete().eq("player_id", player.id);
      await admin.from("players").delete().eq("id", player.id);
      return { ok: false, error: mov.error ?? "No se pudo registrar el movimiento en Tesorería." };
    }
  }

  revalidatePath(`/admin/equipos/${clubId}/plantel`);
  revalidatePath(`/club/planteles`);
  revalidatePath(`/admin/tramites`);
  revalidatePath(`/admin/tesoreria`);
  revalidatePath(`/club/finanzas`);
  return { ok: true };
}


// ---------- INSCRIPCIÓN DEL CLUB VÍA RPC (Fase 2) ----------
// Camino exclusivo del panel del club: la base valida todo (sesión, DNI, edad,
// categorías) dentro de la función inscribir_jugador_club y deja al jugador en
// estado 'pendiente' para que lo dictamine la federación. La foto se sube ANTES
// de llamar a la función, por eso cualquier fallo borra la foto del bucket
// (sin esto quedarían archivos huérfanos). Se usa el cliente autenticado normal:
// nunca service-role.

interface InscribirJugadorRpcResult {
  success: boolean;
  player_id?: string;
  status?: "pendiente";
  message?: string;
  error?: string;
  code?: "REQUIRES_TRANSFER";
  existing_club_id?: string;
  existing_club_name?: string;
}

export async function inscribirJugadorClubAction(
  input: InscripcionJugadorInput
): Promise<
  ActionResponse<{
    playerId?: string;
    status?: PlayerStatus;
    existingClubName?: string;
    existingClubId?: string;
  }>
> {
  const supabase = await createLfsServerClient();

  // Borra la foto ya subida si la inscripción no prosperó (nunca rompe la respuesta)
  async function rollbackPhoto(path?: string) {
    if (!path || !path.trim()) return;
    try {
      await supabase.storage.from("fotos-jugadores").remove([path]);
    } catch {
      // silencioso: no hay nada más que hacer si el borrado falla
    }
  }

  const parsed = InscripcionJugadorInputSchema.safeParse(input);
  if (!parsed.success) {
    await rollbackPhoto(input?.foto_path);
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Los datos del jugador no son válidos.",
    };
  }
  const datos = parsed.data;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    await rollbackPhoto(datos.foto_path);
    return { success: false, error: "No hay sesión activa. Iniciá sesión nuevamente." };
  }

  const playerId = datos.player_id ?? crypto.randomUUID();

  let rpcData: InscribirJugadorRpcResult | null = null;
  let rpcFailed = false;
  try {
    const res = await supabase.rpc("inscribir_jugador_club", {
      p_player_id: playerId,
      p_dni: datos.dni,
      p_first_name: datos.first_name,
      p_last_name: datos.last_name,
      p_fecha_nacimiento: datos.fecha_nacimiento,
      p_foto_path: datos.foto_path,
      p_category_ids: datos.category_ids,
    });
    rpcFailed = Boolean(res.error);
    rpcData = (res.data as InscribirJugadorRpcResult | null) ?? null;
  } catch {
    rpcFailed = true;
  }

  // Error de red / SQL, o la función respondió success:false → deshacer la foto
  if (rpcFailed || !rpcData || rpcData.success !== true) {
    await rollbackPhoto(datos.foto_path);
    if (rpcFailed || !rpcData) {
      return { success: false, error: "No se pudo inscribir al jugador. Probá de nuevo." };
    }
    return {
      success: false,
      error: rpcData.error ?? "No se pudo inscribir al jugador.",
      code: rpcData.code,
      data: {
        existingClubName: rpcData.existing_club_name,
        existingClubId: rpcData.existing_club_id,
      },
    };
  }

  revalidatePath("/club/planteles");
  revalidatePath("/club/dashboard");
  return { success: true, data: { playerId: rpcData.player_id, status: "pendiente" } };
}


// ---------- PLANTELES POR CATEGORÍA (Paso 10B) ----------
// Primero se crea el plantel de una categoría; recién después se puede
// inscribir jugadores en ella. Doble rol: la liga en cualquier club,
// el club solo en el suyo.

export async function crearPlantel(
  clubId: string,
  categoryId: string
): Promise<ActionResult> {
  if (!clubId || !categoryId) {
    return { ok: false, error: "Falta elegir la categoría del plantel." };
  }

  const { supabase, error } = await requireAdminOClubDuenio(clubId);
  if (error) return { ok: false, error };

  const { error: insertError } = await supabase
    .from("club_planteles")
    .insert({ club_id: clubId, category_id: categoryId });

  if (insertError) {
    if (insertError.code === "23505") {
      return { ok: false, error: "Ese plantel ya existe." };
    }
    return { ok: false, error: `No se pudo crear el plantel: ${insertError.message}` };
  }

  revalidatePath(`/admin/equipos/${clubId}/plantel`);
  revalidatePath(`/club/planteles`);
  return { ok: true };
}

export async function eliminarPlantel(plantelId: string): Promise<ActionResult> {
  if (!plantelId) return { ok: false, error: "Falta el plantel." };

  // Buscar el plantel para validar permisos sobre SU club
  const supabaseLectura = await createLfsServerClient();
  const { data: plantel } = await supabaseLectura
    .from("club_planteles")
    .select("id, club_id, category_id")
    .eq("id", plantelId)
    .maybeSingle();

  if (!plantel) return { ok: false, error: "El plantel no existe." };

  const { supabase, error } = await requireAdminOClubDuenio(plantel.club_id);
  if (error) return { ok: false, error };

  // Solo se puede eliminar un plantel VACÍO (sin jugadores inscriptos)
  const { count } = await supabase
    .from("player_categories")
    .select("player_id", { count: "exact", head: true })
    .eq("club_id", plantel.club_id)
    .eq("category_id", plantel.category_id);

  if ((count ?? 0) > 0) {
    return {
      ok: false,
      error: "El plantel tiene jugadores: primero dales de baja o pasalos a otro club.",
    };
  }

  const { error: deleteError } = await supabase
    .from("club_planteles")
    .delete()
    .eq("id", plantelId);

  if (deleteError) {
    return { ok: false, error: `No se pudo eliminar el plantel: ${deleteError.message}` };
  }

  revalidatePath(`/admin/equipos/${plantel.club_id}/plantel`);
  revalidatePath(`/club/planteles`);
  return { ok: true };
}

// ============================================================================
// CONFIGURACIÓN DEL CLUB (teléfono del delegado y colores de camiseta)
// Lo edita el propio club desde /club/configuracion (o el admin).
// Se guarda en clubs.metadata (jsonb), sin tocar los datos oficiales.
// ============================================================================
export async function actualizarConfiguracionClub(
  clubId: string,
  formData: FormData
): Promise<ActionResult> {
  if (!clubId) return { ok: false, error: "Falta el club." };

  const { error } = await requireAdminOClubDuenio(clubId);
  if (error) return { ok: false, error };

  const telefono = String(formData.get("phone") ?? "").trim().slice(0, 40);
  const camiseta = String(formData.get("camiseta") ?? "").trim().slice(0, 80);
  const camisetaAlt = String(formData.get("camiseta_alternativa") ?? "").trim().slice(0, 80);

  // Leer el metadata actual para hacer un MERGE (no pisar otras claves)
  const admin = createLfsAdminClient();
  const { data: club } = await admin
    .from("clubs")
    .select("metadata")
    .eq("id", clubId)
    .single();
  if (!club) return { ok: false, error: "El club no existe." };

  const metadata = {
    ...((club.metadata as Record<string, unknown>) ?? {}),
    telefono_delegado: telefono,
    color_camiseta: camiseta,
    color_camiseta_alternativa: camisetaAlt,
  };

  const { error: updateError } = await admin
    .from("clubs")
    .update({ metadata })
    .eq("id", clubId);

  if (updateError) {
    return { ok: false, error: `No se pudo guardar: ${updateError.message}` };
  }

  revalidatePath("/club/configuracion");
  return { ok: true };
}

/**
 * Guarda o actualiza el número de camiseta oficial del jugador (1 al 99).
 * Puede ser ejecutado por la federación o por el propio club del jugador.
 */
export async function guardarNumeroCamisetaJugador(
  playerId: string,
  clubId: string | null | undefined,
  numero: number | null
): Promise<ActionResult> {
  if (!playerId) return { ok: false, error: "Identificador de jugador inválido." };
  if (numero !== null && (numero < 1 || numero > 99)) {
    return { ok: false, error: "El número de camiseta debe estar entre 1 y 99." };
  }

  const supabase = await createLfsServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "No hay sesión activa. Iniciá sesión nuevamente." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, club_id")
    .eq("id", user.id)
    .single();

  const esAdmin = profile?.role === "admin";
  const idClubFinal = clubId || profile?.club_id;
  const esClubPropio = profile?.role === "club" && (!idClubFinal || profile.club_id === idClubFinal);

  if (!esAdmin && !esClubPropio) {
    return { ok: false, error: "No tenés permisos para modificar este dorsal." };
  }

  const { error: updErr } = await supabase
    .from("players")
    .update({ numero_camiseta: numero })
    .eq("id", playerId);

  if (updErr) {
    const admin = createLfsAdminClient();
    const { error: adminErr } = await admin
      .from("players")
      .update({ numero_camiseta: numero })
      .eq("id", playerId);

    if (adminErr) {
      return { ok: false, error: "No se pudo actualizar el número de camiseta." };
    }
  }

  revalidatePath("/club/planteles");
  if (idClubFinal) {
    revalidatePath(`/admin/equipos/${idClubFinal}/plantel`);
  }
  return { ok: true };
}
