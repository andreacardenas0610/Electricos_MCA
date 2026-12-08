-- =============================================================
-- 012_tiempo_estimado_cotizacion_items.sql
-- Migración ADITIVA: no elimina ni renombra nada existente.
--   1) cotizacion_items.tiempo: horas estimadas por ítem de
--      servicio en la cotización (los materiales quedan en 0).
--      La API la usa para calcular el tiempo estimado total.
-- =============================================================

BEGIN;

ALTER TABLE cotizacion_items
  ADD COLUMN IF NOT EXISTS tiempo NUMERIC(8, 2) NOT NULL DEFAULT 0;

COMMIT;
