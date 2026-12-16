-- =============================================================================
-- PLATAFORMA FVF — PLANILLA DIGITAL, FIRMAS, HOMOLOGACIÓN Y POSICIONES AISLADAS
-- =============================================================================
-- 100% idempotente: seguro ejecutar más de una vez sin pérdida de datos.
-- Incluye:
--   1. Bucket `match-signatures` (coexiste con `firmas-planillas`) + RLS.
--   2. Columna `sheet_status` en `public.matches` + CHECK compatible de estados.
--   3. Tabla `public.competition_standings` aislada por tríada estricta:
--      (competition_id, rama, category_id, group_name, team_id).
--   4. RPC atómica e idempotente `public.recalcular_posiciones_torneo(uuid)`
--      (sistema FVF 3-2-1-0 para Bo3 y Bo5, sets, tantos y cocientes).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. MATCHES: trazabilidad de planilla (sheet_status) y estados compatibles
-- -----------------------------------------------------------------------------
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS sheet_status text NOT NULL DEFAULT 'draft';

ALTER TABLE public.matches
  DROP CONSTRAINT IF EXISTS matches_sheet_status_check;
ALTER TABLE public.matches
  ADD CONSTRAINT matches_sheet_status_check
  CHECK (sheet_status IN ('draft', 'live', 'submitted', 'suspended'));

-- Ampliar el CHECK de matches.status sin romper registros existentes
DO $$
DECLARE
  v_conname text;
BEGIN
  SELECT c.conname INTO v_conname
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'matches'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%status%'
    AND pg_get_constraintdef(c.oid) NOT ILIKE '%live_status%'
    AND pg_get_constraintdef(c.oid) NOT ILIKE '%sheet_status%'
  LIMIT 1;

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.matches DROP CONSTRAINT %I', v_conname);
  END IF;

  ALTER TABLE public.matches
    ADD CONSTRAINT matches_status_check
    CHECK (status IN ('programado', 'en_curso', 'suspendido', 'jugado', 'wo', 'finalizado', 'postergado'));
END $$;

CREATE INDEX IF NOT EXISTS matches_competition_confirmed_idx
  ON public.matches (competition_id, result_confirmed, status)
  WHERE result_confirmed = true;

-- -----------------------------------------------------------------------------
-- 2. BUCKET DE FIRMAS DIGITALES: `match-signatures` (con políticas RLS)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('match-signatures', 'match-signatures', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "match_signatures lectura publica" ON storage.objects;
CREATE POLICY "match_signatures lectura publica"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'match-signatures');

DROP POLICY IF EXISTS "match_signatures escritura admin y arbitros" ON storage.objects;
CREATE POLICY "match_signatures escritura admin y arbitros"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'match-signatures'
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = (SELECT auth.uid())
          AND p.role IN ('admin', 'arbitro', 'arbitro_asistente')
      )
    )
  );

DROP POLICY IF EXISTS "match_signatures update admin y arbitros" ON storage.objects;
CREATE POLICY "match_signatures update admin y arbitros"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'match-signatures'
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = (SELECT auth.uid())
          AND p.role IN ('admin', 'arbitro', 'arbitro_asistente')
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 3. TABLA DE POSICIONES AISLADA POR (competition_id, rama, category_id)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.competition_standings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  rama text NOT NULL DEFAULT 'mixto' CHECK (rama IN ('femenino', 'masculino', 'mixto')),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  group_name text NOT NULL DEFAULT '',
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  pj integer NOT NULL DEFAULT 0 CHECK (pj >= 0),
  pg integer NOT NULL DEFAULT 0 CHECK (pg >= 0),
  pp integer NOT NULL DEFAULT 0 CHECK (pp >= 0),
  puntos integer NOT NULL DEFAULT 0 CHECK (puntos >= 0),
  sets_favor integer NOT NULL DEFAULT 0 CHECK (sets_favor >= 0),
  sets_contra integer NOT NULL DEFAULT 0 CHECK (sets_contra >= 0),
  puntos_favor integer NOT NULL DEFAULT 0 CHECK (puntos_favor >= 0),
  puntos_contra integer NOT NULL DEFAULT 0 CHECK (puntos_contra >= 0),
  diferencia_puntos integer NOT NULL DEFAULT 0,
  cociente_sets numeric(14, 4) NOT NULL DEFAULT 0,
  cociente_tantos numeric(14, 4) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competition_standings_triada_team_uniq
    UNIQUE (competition_id, rama, category_id, group_name, team_id)
);

CREATE INDEX IF NOT EXISTS competition_standings_triada_order_idx
  ON public.competition_standings (competition_id, rama, category_id, group_name, puntos DESC, pg DESC, cociente_sets DESC);

CREATE INDEX IF NOT EXISTS competition_standings_team_idx
  ON public.competition_standings (team_id);

CREATE INDEX IF NOT EXISTS competition_standings_category_idx
  ON public.competition_standings (category_id);

ALTER TABLE public.competition_standings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "competition_standings lectura publica" ON public.competition_standings;
CREATE POLICY "competition_standings lectura publica"
  ON public.competition_standings FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "competition_standings escritura admin" ON public.competition_standings;
CREATE POLICY "competition_standings escritura admin"
  ON public.competition_standings FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. RPC ATÓMICA E IDEMPOTENTE DE RECÁLCULO DE POSICIONES
--    Aislamiento estricto: SOLO toca filas de (competition_id, rama, category_id).
--    Idempotencia total: recalcula desde los partidos confirmados de fase regular
--    para jamás duplicar puntos tras reaperturas, ediciones o re-homologaciones.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.recalcular_posiciones_torneo(p_competition_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rama text;
  v_category_id uuid;
  v_formato_torneo smallint;
  v_rec record;
  v_formato smallint;
  v_es_bo3 boolean;
  v_tie_break boolean;
  v_pts_ganador integer;
  v_pts_perdedor integer;
  v_pts_home integer;
  v_pts_away integer;
  v_tantos_home integer;
  v_tantos_away integer;
  v_grupo text;
  v_total_filas integer := 0;
BEGIN
  SELECT
    COALESCE(c.rama, 'mixto'),
    c.category_id,
    COALESCE(c.formato_sets, 5)
  INTO v_rama, v_category_id, v_formato_torneo
  FROM public.competitions c
  WHERE c.id = p_competition_id;

  IF NOT FOUND OR v_category_id IS NULL THEN
    RETURN 0;
  END IF;

  -- Limpiar únicamente la tríada exacta (competition_id, rama, category_id)
  DELETE FROM public.competition_standings
  WHERE competition_id = p_competition_id
    AND rama = v_rama
    AND category_id = v_category_id;

  -- Sembrar todos los equipos inscriptos en la competencia con valores en 0
  INSERT INTO public.competition_standings (
    competition_id, rama, category_id, group_name, team_id
  )
  SELECT DISTINCT
    p_competition_id,
    v_rama,
    v_category_id,
    COALESCE(m_grp.group_name, ''),
    ct.team_id
  FROM public.competition_teams ct
  LEFT JOIN LATERAL (
    SELECT COALESCE(m.group_name, '') AS group_name
    FROM public.matches m
    WHERE m.competition_id = p_competition_id
      AND COALESCE(m.stage, 'fase_regular') = 'fase_regular'
      AND (m.home_team_id = ct.team_id OR m.away_team_id = ct.team_id)
    ORDER BY m.created_at ASC
    LIMIT 1
  ) m_grp ON true
  WHERE ct.competition_id = p_competition_id
  ON CONFLICT (competition_id, rama, category_id, group_name, team_id) DO NOTHING;

  -- Acumular únicamente partidos confirmados de fase regular de ESTA competencia
  FOR v_rec IN
    SELECT
      m.id,
      m.home_team_id,
      m.away_team_id,
      m.home_score,
      m.away_score,
      m.status,
      COALESCE(m.formato_sets, v_formato_torneo, 5) AS formato_partido,
      COALESCE(m.group_name, '') AS grupo,
      m.sheet_data
    FROM public.matches m
    WHERE m.competition_id = p_competition_id
      AND COALESCE(m.stage, 'fase_regular') = 'fase_regular'
      AND m.result_confirmed = true
      AND m.status IN ('jugado', 'wo', 'finalizado')
      AND m.home_score IS NOT NULL
      AND m.away_score IS NOT NULL
      AND m.home_score <> m.away_score
  LOOP
    v_grupo := v_rec.grupo;

    -- Asegurar fila para ambos equipos en su grupo
    INSERT INTO public.competition_standings (competition_id, rama, category_id, group_name, team_id)
    VALUES
      (p_competition_id, v_rama, v_category_id, v_grupo, v_rec.home_team_id),
      (p_competition_id, v_rama, v_category_id, v_grupo, v_rec.away_team_id)
    ON CONFLICT (competition_id, rama, category_id, group_name, team_id) DO NOTHING;

    -- Tantos totales del partido: prioridad 1) match_sets, 2) sheet_data.sets, 3) W.O. 25xSet
    SELECT
      COALESCE(SUM(ms.home_points), 0),
      COALESCE(SUM(ms.away_points), 0)
    INTO v_tantos_home, v_tantos_away
    FROM public.match_sets ms
    WHERE ms.match_id = v_rec.id;

    IF v_tantos_home = 0 AND v_tantos_away = 0 AND jsonb_typeof(v_rec.sheet_data->'sets') = 'array' THEN
      SELECT
        COALESCE(SUM(COALESCE((elem->>'home')::integer, 0)), 0),
        COALESCE(SUM(COALESCE((elem->>'away')::integer, 0)), 0)
      INTO v_tantos_home, v_tantos_away
      FROM jsonb_array_elements(v_rec.sheet_data->'sets') AS elem;
    END IF;

    IF v_tantos_home = 0 AND v_tantos_away = 0 AND v_rec.status = 'wo' THEN
      IF v_rec.home_score > v_rec.away_score THEN
        v_tantos_home := v_rec.home_score * 25;
        v_tantos_away := 0;
      ELSE
        v_tantos_home := 0;
        v_tantos_away := v_rec.away_score * 25;
      END IF;
    END IF;

    -- Puntos federativos FVF (sistema 3-2-1-0 para Bo3 y Bo5)
    v_formato := CASE WHEN v_rec.formato_partido = 3 THEN 3 ELSE 5 END;
    v_es_bo3 := (v_formato = 3) OR (GREATEST(v_rec.home_score, v_rec.away_score) = 2);
    v_tie_break := CASE
      WHEN v_es_bo3 THEN LEAST(v_rec.home_score, v_rec.away_score) = 1
      ELSE LEAST(v_rec.home_score, v_rec.away_score) = 2
    END;

    v_pts_ganador := CASE WHEN v_tie_break THEN 2 ELSE 3 END;
    v_pts_perdedor := CASE WHEN v_tie_break THEN 1 ELSE 0 END;

    IF v_rec.home_score > v_rec.away_score THEN
      v_pts_home := v_pts_ganador;
      v_pts_away := v_pts_perdedor;
    ELSE
      v_pts_home := v_pts_perdedor;
      v_pts_away := v_pts_ganador;
    END IF;

    -- Sumar estadísticas al equipo local
    UPDATE public.competition_standings
    SET
      pj = pj + 1,
      pg = pg + CASE WHEN v_rec.home_score > v_rec.away_score THEN 1 ELSE 0 END,
      pp = pp + CASE WHEN v_rec.home_score < v_rec.away_score THEN 1 ELSE 0 END,
      puntos = puntos + v_pts_home,
      sets_favor = sets_favor + v_rec.home_score,
      sets_contra = sets_contra + v_rec.away_score,
      puntos_favor = puntos_favor + v_tantos_home,
      puntos_contra = puntos_contra + v_tantos_away,
      updated_at = now()
    WHERE competition_id = p_competition_id
      AND rama = v_rama
      AND category_id = v_category_id
      AND group_name = v_grupo
      AND team_id = v_rec.home_team_id;

    -- Sumar estadísticas al equipo visitante
    UPDATE public.competition_standings
    SET
      pj = pj + 1,
      pg = pg + CASE WHEN v_rec.away_score > v_rec.home_score THEN 1 ELSE 0 END,
      pp = pp + CASE WHEN v_rec.away_score < v_rec.home_score THEN 1 ELSE 0 END,
      puntos = puntos + v_pts_away,
      sets_favor = sets_favor + v_rec.away_score,
      sets_contra = sets_contra + v_rec.home_score,
      puntos_favor = puntos_favor + v_tantos_away,
      puntos_contra = puntos_contra + v_tantos_home,
      updated_at = now()
    WHERE competition_id = p_competition_id
      AND rama = v_rama
      AND category_id = v_category_id
      AND group_name = v_grupo
      AND team_id = v_rec.away_team_id;
  END LOOP;

  -- Actualizar cocientes continuos y diferencia de tantos en la tríada
  UPDATE public.competition_standings
  SET
    diferencia_puntos = puntos_favor - puntos_contra,
    cociente_sets = CASE
      WHEN sets_contra = 0 THEN CASE WHEN sets_favor > 0 THEN 999999 + sets_favor ELSE 0 END
      ELSE ROUND(sets_favor::numeric / sets_contra::numeric, 4)
    END,
    cociente_tantos = CASE
      WHEN puntos_contra = 0 THEN CASE WHEN puntos_favor > 0 THEN 999999 + puntos_favor ELSE 0 END
      ELSE ROUND(puntos_favor::numeric / puntos_contra::numeric, 4)
    END,
    updated_at = now()
  WHERE competition_id = p_competition_id
    AND rama = v_rama
    AND category_id = v_category_id;

  GET DIAGNOSTICS v_total_filas = ROW_COUNT;
  RETURN v_total_filas;
END;
$$;

GRANT EXECUTE ON FUNCTION public.recalcular_posiciones_torneo(uuid) TO authenticated, service_role;

-- Backfill inicial seguro para todas las competencias existentes
DO $$
DECLARE
  v_comp_id uuid;
BEGIN
  FOR v_comp_id IN SELECT id FROM public.competitions LOOP
    PERFORM public.recalcular_posiciones_torneo(v_comp_id);
  END LOOP;
END $$;

COMMIT;
