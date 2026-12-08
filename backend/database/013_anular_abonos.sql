-- =============================================================
-- 013_anular_abonos.sql
-- Migración ADITIVA: no elimina ni renombra nada existente.
--   1) pagos.estado: permite anular un abono registrado sin
--      borrarlo. Los abonos anulados dejan de contar en el
--      abonado y el saldo de la cotización, pero su registro
--      se conserva en el historial con la marca "Anulado".
-- =============================================================

BEGIN;

ALTER TABLE pagos
  ADD COLUMN IF NOT EXISTS estado VARCHAR(16) NOT NULL DEFAULT 'Activo';

COMMIT;
