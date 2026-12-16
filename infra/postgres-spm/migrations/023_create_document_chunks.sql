-- The document vectors move into Postgres (pgvector). They used to live in
-- Qdrant, one collection per project.
--
-- WHY: a document's row and its vectors were written to two systems, so a
-- crash between the two left them disagreeing. In one database they are one
-- transaction: both are saved, or neither is.
--
-- ISOLATION (BRD AC09). One shared table, and the DATABASE applies the
-- project filter through row-level security, exactly as it already does for
-- risks, issues and documents. Forgetting to set the project returns
-- nothing, not everything. See SOLUTION_ARCHITECTURE.md 4.2.

CREATE EXTENSION IF NOT EXISTS vector;

-- Lets the chunk table point at (document, project) as a PAIR, below.
ALTER TABLE document_links
  ADD CONSTRAINT document_links_id_project_code_key UNIQUE (id, project_code);

CREATE TABLE document_chunks (
  document_link_id  INTEGER      NOT NULL,
  project_code      TEXT         NOT NULL,
  chunk_index       INTEGER      NOT NULL,
  -- 1536 is fixed by the embedding model (text-embedding-3-small). A vector
  -- of any other size is refused by the database.
  embedding         vector(1536) NOT NULL,
  text              TEXT         NOT NULL,
  page              INTEGER,
  section           TEXT         NOT NULL DEFAULT '',
  char_start        INTEGER      NOT NULL,
  char_end          INTEGER      NOT NULL,
  has_table         BOOLEAN      NOT NULL DEFAULT FALSE,
  PRIMARY KEY (document_link_id, chunk_index),
  -- The pair, not just the id: a chunk filed under a project its document
  -- does not belong to is impossible, not merely wrong. Deleting a document
  -- deletes its vectors.
  FOREIGN KEY (document_link_id, project_code)
    REFERENCES document_links (id, project_code)
    ON UPDATE CASCADE ON DELETE CASCADE
);

-- Every search is inside one project. There is deliberately NO vector index
-- (HNSW/IVFFlat): those are approximate, and with a few hundred chunks per
-- project comparing against all of them is exact and takes milliseconds.
-- Add one when a single project reaches tens of thousands of chunks.
CREATE INDEX document_chunks_project_code_idx ON document_chunks (project_code);

-- RLS is granted per table. A new table without a policy would be readable
-- across every project, and nothing would warn (see 019).
GRANT SELECT ON document_chunks TO spm_app;
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
CREATE POLICY document_chunks_scope ON document_chunks FOR SELECT TO spm_app
  USING (project_code = current_setting('app.current_project', true));

-- The table starts empty, so nothing is indexed yet. Saying so makes the
-- next pipeline run fill it. Text extraction (the paid OCR) is kept.
UPDATE document_links
   SET indexing_status = 'pending', indexed_at = NULL, chunk_count = NULL
 WHERE indexing_status = 'indexed';
