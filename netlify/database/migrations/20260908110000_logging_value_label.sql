ALTER TABLE template_exercises
  ADD COLUMN IF NOT EXISTS logging_value_label TEXT NOT NULL DEFAULT 'weight';

ALTER TABLE template_exercises
  DROP CONSTRAINT IF EXISTS template_exercises_logging_value_label_check;

ALTER TABLE template_exercises
  ADD CONSTRAINT template_exercises_logging_value_label_check
  CHECK (logging_value_label IN ('weight', 'distance', 'height'));
