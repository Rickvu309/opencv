-- A CV is now free styled paragraphs (doc := block+). Every CV in the old form starts with its
-- `header` node and no longer parses, and all v2 data is test data, so those CVs are reset
-- rather than migrated. Their steps, snapshots and Coach ops go with them by cascade. Letters
-- and CVs already in the new form stay. Run it before the v1 cutover imports real CVs.
DELETE FROM "papers" WHERE "kind" = 'cv' AND "doc"->'content'->0->>'type' = 'header';
