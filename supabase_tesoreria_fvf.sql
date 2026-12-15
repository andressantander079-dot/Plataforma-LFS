-- ============================================================================
-- TESORERÍA UNIFICADA FVF — DATOS BANCARIOS Y AUDITORÍA DUAL DE COBROS
-- 100% IDEMPOTENTE (no borra ningún dato ni altera saldos existentes)
-- Ejecutar en Supabase SQL Editor
-- ============================================================================

-- 1) Datos bancarios oficiales de la FVF visibles para los clubes en /club/finanzas
ALTER TABLE public.treasury_settings
  ADD COLUMN IF NOT EXISTS bank_alias text,
  ADD COLUMN IF NOT EXISTS bank_cbu text,
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS bank_holder text;

-- 2) Trazabilidad dual de cobros en treasury_payments:
--    · 'club_comprobante'      -> el club subió el comprobante y tesorería lo aprobó
--    · 'caja_presencial'       -> cobro directo registrado por tesorería FVF en sede/efectivo
--    · 'conciliacion_bancaria' -> transferencia acreditada en homebanking conciliada por FVF
ALTER TABLE public.treasury_payments
  ADD COLUMN IF NOT EXISTS origen_cobro text NOT NULL DEFAULT 'club_comprobante',
  ADD COLUMN IF NOT EXISTS observacion text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'treasury_payments_origen_cobro_check'
  ) THEN
    ALTER TABLE public.treasury_payments
      ADD CONSTRAINT treasury_payments_origen_cobro_check
      CHECK (origen_cobro IN ('club_comprobante', 'caja_presencial', 'conciliacion_bancaria'));
  END IF;
END $$;

-- 3) Índice útil para filtros rápidos en Libro Diario y auditoría por origen
CREATE INDEX IF NOT EXISTS idx_treasury_payments_origen_cobro
  ON public.treasury_payments (origen_cobro, status);

-- 4) Verificación final
SELECT
  'treasury_settings' AS tabla,
  column_name,
  data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'treasury_settings'
  AND column_name IN ('bank_alias', 'bank_cbu', 'bank_name', 'bank_holder')
UNION ALL
SELECT
  'treasury_payments' AS tabla,
  column_name,
  data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'treasury_payments'
  AND column_name IN ('origen_cobro', 'observacion')
ORDER BY tabla, column_name;
