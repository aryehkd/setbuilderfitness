CREATE TABLE IF NOT EXISTS program_instances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID REFERENCES programs(id) ON DELETE SET NULL,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  trainer_id UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
  program_name TEXT NOT NULL,
  week_count INT NOT NULL,
  start_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS program_instances_trainer_id_idx
  ON program_instances (trainer_id);

CREATE INDEX IF NOT EXISTS program_instances_client_id_idx
  ON program_instances (client_id);

ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS program_instance_id UUID
    REFERENCES program_instances(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS sessions_program_instance_id_idx
  ON sessions (program_instance_id);
