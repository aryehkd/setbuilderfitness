-- Track whether assigned sessions, program sessions, and program instances
-- still match their source template/program so edits can cascade automatically.

ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS matches_template BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS program_session_id UUID REFERENCES program_sessions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS sessions_template_id_idx ON sessions (template_id);
CREATE INDEX IF NOT EXISTS sessions_program_session_id_idx ON sessions (program_session_id);

ALTER TABLE program_sessions
  ADD COLUMN IF NOT EXISTS matches_template BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS program_sessions_template_id_idx ON program_sessions (template_id);

ALTER TABLE program_instances
  ADD COLUMN IF NOT EXISTS matches_template BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS program_instances_program_id_idx ON program_instances (program_id);

-- Backfill existing rows that already have an edit event in version_history.
UPDATE sessions
SET matches_template = FALSE
WHERE matches_template = TRUE
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(version_history, '[]'::jsonb)) AS elem
    WHERE elem->>'kind' = 'edit'
  );

UPDATE program_sessions
SET matches_template = FALSE
WHERE matches_template = TRUE
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(version_history, '[]'::jsonb)) AS elem
    WHERE elem->>'kind' = 'edit'
  );
