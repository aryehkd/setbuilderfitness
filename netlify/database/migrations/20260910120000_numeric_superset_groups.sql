-- Swap superset group naming from letters (A, B, ...) to numbers (1, 2, ...)
-- so members are displayed as 1a, 1b, 2a, etc.

UPDATE template_exercises
SET superset_group = (ASCII(UPPER(TRIM(superset_group))) - 64)::TEXT
WHERE superset_group IS NOT NULL
  AND TRIM(superset_group) ~ '^[A-Za-z]$';

UPDATE program_sessions
SET prescription = jsonb_set(
  prescription,
  '{exercises}',
  COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN elem->>'supersetGroup' IS NOT NULL
            AND TRIM(elem->>'supersetGroup') ~ '^[A-Za-z]$'
          THEN jsonb_set(
            elem,
            '{supersetGroup}',
            to_jsonb((ASCII(UPPER(TRIM(elem->>'supersetGroup'))) - 64)::TEXT)
          )
          ELSE elem
        END
      )
      FROM jsonb_array_elements(COALESCE(prescription->'exercises', '[]'::jsonb)) AS elem
    ),
    '[]'::jsonb
  )
)
WHERE prescription ? 'exercises'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(prescription->'exercises', '[]'::jsonb)) AS elem
    WHERE elem->>'supersetGroup' IS NOT NULL
      AND TRIM(elem->>'supersetGroup') ~ '^[A-Za-z]$'
  );

UPDATE sessions
SET prescription = jsonb_set(
  prescription,
  '{exercises}',
  COALESCE(
    (
      SELECT jsonb_agg(
        CASE
          WHEN elem->>'supersetGroup' IS NOT NULL
            AND TRIM(elem->>'supersetGroup') ~ '^[A-Za-z]$'
          THEN jsonb_set(
            elem,
            '{supersetGroup}',
            to_jsonb((ASCII(UPPER(TRIM(elem->>'supersetGroup'))) - 64)::TEXT)
          )
          ELSE elem
        END
      )
      FROM jsonb_array_elements(COALESCE(prescription->'exercises', '[]'::jsonb)) AS elem
    ),
    '[]'::jsonb
  )
)
WHERE prescription ? 'exercises'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(prescription->'exercises', '[]'::jsonb)) AS elem
    WHERE elem->>'supersetGroup' IS NOT NULL
      AND TRIM(elem->>'supersetGroup') ~ '^[A-Za-z]$'
  );
