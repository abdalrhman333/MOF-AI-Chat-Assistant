-- Project PRJ-10, "Real Documents", assigned to noura.alharbi only.
--
-- ⚠️ ITS DOCUMENTS ARE REAL MINISTRY DOCUMENTS, so this file deliberately
-- carries nothing from them: no real name, budget, date or person. This
-- file goes to GitHub and cannot be taken back from there.
--
-- The real details live in infra/postgres-spm/private/PRJ-10.sql, which git
-- ignores. Load it by hand after this migration (MIGRATION.md §4). Without
-- it the project still works: the assistant answers from the documents and
-- says the record itself does not hold those fields.

INSERT INTO projects (code, name_ar, name_en, status)
VALUES ('PRJ-10', 'وثائق حقيقية', 'Real Documents', 'completed');

-- The assignment is the access boundary: no other user can see the project.
INSERT INTO project_assignments (username, project_code)
VALUES ('noura.alharbi', 'PRJ-10');
