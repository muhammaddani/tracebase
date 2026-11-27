-- Add PostgreSQL GIN full-text search indexes for scalable hybrid keyword retrieval
CREATE INDEX IF NOT EXISTS "DocumentChunk_content_fts_idx"
  ON "DocumentChunk"
  USING gin (to_tsvector('simple', "content"));

CREATE INDEX IF NOT EXISTS "Document_title_fts_idx"
  ON "Document"
  USING gin (to_tsvector('simple', "title"));
