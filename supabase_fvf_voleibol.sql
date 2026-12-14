-- =============================================================================
-- PLATAFORMA FVF — FEDERACIÓN DE VOLEIBOL FUEGUINA (Ushuaia, Tolhuin, Río Grande)
-- MIGRACIÓN INTEGRAL DE VOLEIBOL FIVB + RAMAS + SETS + ESTADÍSTICAS INDIVIDUALES
-- =============================================================================
-- Características:
--   * 100% idempotente (seguro ejecutar más de una vez, sin pérdida de datos).
--   * Aplica Supabase Postgres Best Practices: índices en FKs, RLS con TO clause
--     y (select auth.uid()), restricciones CHECK explícitas.
--   * Mantiene compatibilidad con datos históricos existentes.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. SEPARACIÓN ESTRICTA POR RAMAS (femenino / masculino / mixto)
--    Cada categoría, plantel, equipo y competencia pertenece a una rama.
-- -----------------------------------------------------------------------------
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS rama text NOT NULL DEFAULT 'mixto';

ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_rama_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_rama_check CHECK (rama IN ('femenino', 'masculino', 'mixto'));

ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS rama text NOT NULL DEFAULT 'mixto',
  ADD COLUMN IF NOT EXISTS formato_sets smallint NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS formato_sets_playoff smallint NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS ciudad_sede text;

ALTER TABLE public.competitions
  DROP CONSTRAINT IF EXISTS competitions_rama_check;
ALTER TABLE public.competitions
  ADD CONSTRAINT competitions_rama_check CHECK (rama IN ('femenino', 'masculino', 'mixto'));

ALTER TABLE public.competitions
  DROP CONSTRAINT IF EXISTS competitions_formato_sets_check;
ALTER TABLE public.competitions
  ADD CONSTRAINT competitions_formato_sets_check CHECK (formato_sets IN (3, 5));

ALTER TABLE public.competitions
  DROP CONSTRAINT IF EXISTS competitions_formato_sets_playoff_check;
ALTER TABLE public.competitions
  ADD CONSTRAINT competitions_formato_sets_playoff_check CHECK (formato_sets_playoff IN (3, 5));

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS rama text NOT NULL DEFAULT 'mixto';

ALTER TABLE public.teams
  DROP CONSTRAINT IF EXISTS teams_rama_check;
ALTER TABLE public.teams
  ADD CONSTRAINT teams_rama_check CHECK (rama IN ('femenino', 'masculino', 'mixto'));

ALTER TABLE public.club_planteles
  ADD COLUMN IF NOT EXISTS rama text NOT NULL DEFAULT 'mixto';

ALTER TABLE public.club_planteles
  DROP CONSTRAINT IF EXISTS club_planteles_rama_check;
ALTER TABLE public.club_planteles
  ADD CONSTRAINT club_planteles_rama_check CHECK (rama IN ('femenino', 'masculino', 'mixto'));

-- Permitir que un mismo club tenga plantel Femenino, Masculino y Mixto en la misma categoría
ALTER TABLE public.club_planteles
  DROP CONSTRAINT IF EXISTS club_planteles_club_id_category_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS club_planteles_club_cat_rama_uidx
  ON public.club_planteles (club_id, category_id, rama);

CREATE INDEX IF NOT EXISTS competitions_rama_idx ON public.competitions (rama);
CREATE INDEX IF NOT EXISTS categories_rama_idx ON public.categories (rama);
CREATE INDEX IF NOT EXISTS teams_rama_idx ON public.teams (rama);

-- -----------------------------------------------------------------------------
-- 2. MATCHES: formato_sets adaptable (regular y play-off), set actual, saque
--    y estado completo en vivo (sheet_data jsonb).
-- -----------------------------------------------------------------------------
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS formato_sets smallint NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS set_actual smallint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS saque_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sheet_data jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.matches
  DROP CONSTRAINT IF EXISTS matches_formato_sets_check;
ALTER TABLE public.matches
  ADD CONSTRAINT matches_formato_sets_check CHECK (formato_sets IN (3, 5));

ALTER TABLE public.matches
  DROP CONSTRAINT IF EXISTS matches_set_actual_check;
ALTER TABLE public.matches
  ADD CONSTRAINT matches_set_actual_check CHECK (set_actual BETWEEN 1 AND 5);

CREATE INDEX IF NOT EXISTS matches_saque_team_idx ON public.matches (saque_team_id)
  WHERE saque_team_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 3. TABLA NORMALIZADA DE SETS POR PARTIDO (public.match_sets)
--    Almacena parciales exactos, ganador de cada set, tiempos pedidos (máx. 2)
--    y cambios realizados (máx. 6) por set.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.match_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  set_number smallint NOT NULL CHECK (set_number BETWEEN 1 AND 5),
  home_points smallint NOT NULL DEFAULT 0 CHECK (home_points >= 0),
  away_points smallint NOT NULL DEFAULT 0 CHECK (away_points >= 0),
  winner_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  tiempos_local smallint NOT NULL DEFAULT 0 CHECK (tiempos_local >= 0),
  tiempos_visitante smallint NOT NULL DEFAULT 0 CHECK (tiempos_visitante >= 0),
  cambios_local smallint NOT NULL DEFAULT 0 CHECK (cambios_local >= 0),
  cambios_visitante smallint NOT NULL DEFAULT 0 CHECK (cambios_visitante >= 0),
  finalizado boolean NOT NULL DEFAULT false,
  iniciado_at timestamptz DEFAULT now(),
  finalizado_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, set_number)
);

CREATE INDEX IF NOT EXISTS match_sets_match_idx ON public.match_sets (match_id, set_number);
CREATE INDEX IF NOT EXISTS match_sets_winner_idx ON public.match_sets (winner_team_id)
  WHERE winner_team_id IS NOT NULL;

ALTER TABLE public.match_sets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "match_sets lectura publica en vivo o finalizados" ON public.match_sets;
CREATE POLICY "match_sets lectura publica en vivo o finalizados"
  ON public.match_sets FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_sets.match_id
        AND (
          m.status IN ('en_curso', 'jugado', 'finalizado', 'wo')
          OR public.is_admin()
        )
    )
  );

DROP POLICY IF EXISTS "match_sets lectura autenticados involucrados" ON public.match_sets;
CREATE POLICY "match_sets lectura autenticados involucrados"
  ON public.match_sets FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.matches m
      JOIN public.teams ht ON ht.id = m.home_team_id
      JOIN public.teams at ON at.id = m.away_team_id
      WHERE m.id = match_sets.match_id
        AND (
          m.referee_id = (SELECT auth.uid())
          OR ht.club_id = public.mi_club_id()
          OR at.club_id = public.mi_club_id()
          OR EXISTS (
            SELECT 1 FROM public.match_officials mo
            WHERE mo.match_id = m.id AND mo.user_id = (SELECT auth.uid())
          )
        )
    )
  );

DROP POLICY IF EXISTS "match_sets escritura admin y cuerpo arbitral" ON public.match_sets;
CREATE POLICY "match_sets escritura admin y cuerpo arbitral"
  ON public.match_sets FOR ALL TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_sets.match_id
        AND (
          m.referee_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.match_officials mo
            WHERE mo.match_id = m.id
              AND mo.user_id = (SELECT auth.uid())
              AND mo.designacion_estado = 'aceptada'
          )
        )
    )
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_sets.match_id
        AND (
          m.referee_id = (SELECT auth.uid())
          OR EXISTS (
            SELECT 1 FROM public.match_officials mo
            WHERE mo.match_id = m.id
              AND mo.user_id = (SELECT auth.uid())
              AND mo.designacion_estado = 'aceptada'
          )
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 4. MATCH_SHEET_PLAYERS: rol de Líbero y posición inicial R5 (Z1..Z6)
-- -----------------------------------------------------------------------------
ALTER TABLE public.match_sheet_players
  ADD COLUMN IF NOT EXISTS es_libero boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS posicion_inicial smallint;

ALTER TABLE public.match_sheet_players
  DROP CONSTRAINT IF EXISTS match_sheet_players_posicion_inicial_check;
ALTER TABLE public.match_sheet_players
  ADD CONSTRAINT match_sheet_players_posicion_inicial_check
    CHECK (posicion_inicial IS NULL OR posicion_inicial BETWEEN 1 AND 6);

-- -----------------------------------------------------------------------------
-- 5. MATCH_EVENTS: eventos de Voleibol FIVB + 5 tipos de punto + error rival
--    Nota de privacidad: error_player_id / error_team_id se filtran en el
--    servidor (Server Actions) para que ningún club vea los errores individuales
--    del equipo contrario.
-- -----------------------------------------------------------------------------
ALTER TABLE public.match_events
  ADD COLUMN IF NOT EXISTS set_number smallint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS origen_punto text,
  ADD COLUMN IF NOT EXISTS error_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS error_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL;

ALTER TABLE public.match_events
  DROP CONSTRAINT IF EXISTS match_events_set_number_check;
ALTER TABLE public.match_events
  ADD CONSTRAINT match_events_set_number_check CHECK (set_number BETWEEN 1 AND 5);

ALTER TABLE public.match_events
  DROP CONSTRAINT IF EXISTS match_events_origen_punto_check;
ALTER TABLE public.match_events
  ADD CONSTRAINT match_events_origen_punto_check
    CHECK (
      origen_punto IS NULL
      OR origen_punto IN ('saque_ace', 'bloqueo', 'remate', 'de_juego', 'error_rival')
    );

-- Ampliar restricción de tipo de evento preservando compatibilidad histórica
DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.match_events'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%tipo%'
  LOOP
    EXECUTE format('ALTER TABLE public.match_events DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.match_events
  ADD CONSTRAINT match_events_tipo_fvf_check CHECK (
    tipo IN (
      -- Voleibol FVF / FIVB
      'punto_saque',
      'punto_bloqueo',
      'punto_remate',
      'punto_juego',
      'punto_error_rival',
      'sustitucion',
      'reemplazo_libero',
      'tiempo_pedido',
      'tarjeta_amarilla',
      'tarjeta_roja',
      'expulsion_set',
      'descalificacion',
      'demora_aviso',
      'demora_castigo',
      -- Compatibilidad histórica
      'gol',
      'gol_en_contra',
      'amarilla',
      'roja',
      'cambio',
      'falta',
      'tiempo_muerto'
    )
  );

CREATE INDEX IF NOT EXISTS match_events_match_set_idx
  ON public.match_events (match_id, set_number, created_at);

CREATE INDEX IF NOT EXISTS match_events_error_player_idx
  ON public.match_events (error_player_id)
  WHERE error_player_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 6. REALTIME: sumar public.match_sets a la publicación supabase_realtime
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'match_sets'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.match_sets;
  END IF;
END $$;

COMMIT;

-- -----------------------------------------------------------------------------
-- VERIFICACIÓN FINAL (ejecutar para confirmar que todo quedó aplicado)
-- -----------------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'match_sets') AS tabla_match_sets,
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'matches' AND column_name IN ('formato_sets','set_actual','saque_team_id','sheet_data')) AS columnas_matches_voley,
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'match_events' AND column_name IN ('set_number','origen_punto','error_player_id','error_team_id')) AS columnas_events_voley,
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'competitions' AND column_name IN ('rama','formato_sets','formato_sets_playoff')) AS columnas_competitions_fvf;
