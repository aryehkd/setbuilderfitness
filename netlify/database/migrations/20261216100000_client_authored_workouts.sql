-- Clients can author their own workout templates and schedule them.
-- A client-authored template has no trainer (trainer_id NULL) and an owner_client_id.
-- Sessions created from a client-authored template record client_authored = TRUE and
-- keep the client's trainer as trainer_id, so the trainer can view them and their results.

ALTER TABLE workout_templates
  ALTER COLUMN trainer_id DROP NOT NULL;

ALTER TABLE workout_templates
  ADD COLUMN IF NOT EXISTS owner_client_id UUID REFERENCES clients(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS workout_templates_owner_client_id_idx
  ON workout_templates (owner_client_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'workout_templates_single_owner'
  ) THEN
    ALTER TABLE workout_templates
      ADD CONSTRAINT workout_templates_single_owner
      CHECK (trainer_id IS NOT NULL OR owner_client_id IS NOT NULL);
  END IF;
END
$$;

ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS client_authored BOOLEAN NOT NULL DEFAULT FALSE;
