-- Add load_config JSONB on template_exercises for % of 1RM / % range of 1RM prescriptions
-- and rpe NUMERIC on session_set_logs for client per-set RPE logging.

ALTER TABLE template_exercises
  ADD COLUMN IF NOT EXISTS load_config JSONB;

ALTER TABLE session_set_logs
  ADD COLUMN IF NOT EXISTS rpe NUMERIC;
