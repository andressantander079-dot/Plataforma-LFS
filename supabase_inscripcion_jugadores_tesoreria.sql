-- =============================================================================
-- PLATAFORMA FVF — ARANCEL DE INSCRIPCIÓN POR CATEGORÍA Y TESORERÍA EN TRÁMITES
-- =============================================================================
-- 100% IDEMPOTENTE: seguro de ejecutar varias veces.
-- NO modifica ni genera deuda sobre jugadores ya cargados anteriormente
-- (inscripcion_arancel permanece NULL para inscripciones históricas).
--
-- Ejecutar en: Supabase Dashboard → SQL Editor → New query → Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. CATEGORÍAS: monto de inscripción de jugadores en ARS
-- -----------------------------------------------------------------------------
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS monto_inscripcion NUMERIC(12,2) NOT NULL DEFAULT 0;

ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_monto_inscripcion_check;

ALTER TABLE public.categories
  ADD CONSTRAINT categories_monto_inscripcion_check CHECK (monto_inscripcion >= 0);

-- -----------------------------------------------------------------------------
-- 2. TESORERÍA: tipo 'inscripcion_jugador' y vínculo opcional con el jugador
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  nombre_constraint TEXT;
BEGIN
  SELECT conname INTO nombre_constraint
  FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
  WHERE c.conrelid = 'public.treasury_charges'::regclass
    AND c.contype = 'c'
    AND a.attname = 'tipo'
  LIMIT 1;

  IF nombre_constraint IS NOT NULL THEN
    EXECUTE format(
      'ALTER TABLE public.treasury_charges DROP CONSTRAINT %I',
      nombre_constraint
    );
  END IF;
END $$;

ALTER TABLE public.treasury_charges
  ADD CONSTRAINT treasury_charges_tipo_check CHECK (tipo IN (
    'inscripcion_torneo',
    'inscripcion_jugador',
    'cuota_mensual',
    'cuota_anual',
    'multa_roja',
    'multa_wo',
    'multa_acumulacion_amarillas',
    'derecho_pase',
    'multa_tribunal',
    'otro'
  ));

ALTER TABLE public.treasury_charges
  ADD COLUMN IF NOT EXISTS player_id UUID REFERENCES public.players(id) ON DELETE SET NULL;

-- Un único cargo activo de inscripción por jugador (si se anula, se puede recrear)
DROP INDEX IF EXISTS public.cargo_inscripcion_jugador_uniq;
CREATE UNIQUE INDEX cargo_inscripcion_jugador_uniq
  ON public.treasury_charges (player_id)
  WHERE player_id IS NOT NULL
    AND tipo = 'inscripcion_jugador'
    AND status <> 'anulado';

CREATE INDEX IF NOT EXISTS charges_player_idx
  ON public.treasury_charges (player_id)
  WHERE player_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 3. JUGADORES: trazabilidad económica para FUTURAS inscripciones
--    · inscripcion_arancel = NULL -> jugador histórico (no aplica gestión)
--    · inscripcion_arancel >= 0   -> arancel vigente al momento de inscribirse
--    · inscripcion_monto_informado -> monto declarado abonado en el formulario
--    · inscripcion_charge_id       -> cargo generado en Tesorería
-- -----------------------------------------------------------------------------
ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS inscripcion_arancel NUMERIC(12,2) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS inscripcion_monto_informado NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS inscripcion_charge_id UUID REFERENCES public.treasury_charges(id) ON DELETE SET NULL;

ALTER TABLE public.players
  DROP CONSTRAINT IF EXISTS players_inscripcion_arancel_check;
ALTER TABLE public.players
  ADD CONSTRAINT players_inscripcion_arancel_check
  CHECK (inscripcion_arancel IS NULL OR inscripcion_arancel >= 0);

ALTER TABLE public.players
  DROP CONSTRAINT IF EXISTS players_inscripcion_monto_informado_check;
ALTER TABLE public.players
  ADD CONSTRAINT players_inscripcion_monto_informado_check
  CHECK (inscripcion_monto_informado >= 0);

CREATE INDEX IF NOT EXISTS players_inscripcion_charge_idx
  ON public.players (inscripcion_charge_id)
  WHERE inscripcion_charge_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 4. VERIFICACIÓN FINAL
-- -----------------------------------------------------------------------------
SELECT
  'categories.monto_inscripcion' AS chequeo,
  COUNT(*)::TEXT || ' de 1' AS resultado
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'categories'
  AND column_name = 'monto_inscripcion'

UNION ALL

SELECT
  'treasury_charges.player_id',
  COUNT(*)::TEXT || ' de 1'
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'treasury_charges'
  AND column_name = 'player_id'

UNION ALL

SELECT
  'players.inscripcion_columnas',
  COUNT(*)::TEXT || ' de 3'
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'players'
  AND column_name IN ('inscripcion_arancel', 'inscripcion_monto_informado', 'inscripcion_charge_id')

UNION ALL

SELECT
  'constraint treasury_charges_tipo_check',
  COUNT(*)::TEXT || ' de 1'
FROM pg_constraint
WHERE conname = 'treasury_charges_tipo_check'

UNION ALL

SELECT
  'indice cargo_inscripcion_jugador_uniq',
  COUNT(*)::TEXT || ' de 1'
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname = 'cargo_inscripcion_jugador_uniq';
