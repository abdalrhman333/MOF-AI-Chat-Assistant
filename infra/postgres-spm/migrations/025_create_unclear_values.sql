-- Table values the PDF reader was not sure about, waiting for a person.
--
-- WHY: a "no" on a scanned form was returned as "1". The reader was only 9%
-- sure, but nothing looked at that number, so the assistant gave the
-- opposite of what the form says.
--
-- The indexer fills this table and shows the assistant "unclear" instead of
-- the doubtful value. A person who checks the original can record the right
-- one (python -m pipeline.unclear), and it is used from the next index run.

CREATE TABLE document_unclear_values (
  document_link_id  INTEGER NOT NULL REFERENCES document_links(id) ON DELETE CASCADE,
  -- Where the value starts in document_content.markdown.
  char_start        INTEGER NOT NULL,
  page              INTEGER,
  label             TEXT    NOT NULL DEFAULT '',
  as_read           TEXT    NOT NULL,
  confidence        REAL    NOT NULL,
  -- The version of the file this was read from. A correction belongs to
  -- that version only: an edited file may say something else there.
  file_hash         TEXT,
  corrected_value   TEXT,
  corrected_at      TIMESTAMPTZ,
  PRIMARY KEY (document_link_id, char_start)
);

-- The pipeline's table. The chat application has no reason to read it, so
-- spm_app is given nothing, and row-level security is on as a second lock.
ALTER TABLE document_unclear_values ENABLE ROW LEVEL SECURITY;

-- Existing documents have never been checked. The next pipeline run
-- re-indexes them from the stored text (no OCR is paid for again), and each
-- keeps its current vectors until then.
UPDATE document_links SET indexing_status = 'pending' WHERE indexing_status = 'indexed';
