-- Align DocumentChunk.embedding column with Gemini 768-dimensional vectors
-- and add an HNSW cosine index for fast semantic retrieval.
ALTER TABLE "DocumentChunk"
  ALTER COLUMN "embedding" TYPE vector(768)
  USING NULL;

CREATE INDEX IF NOT EXISTS "DocumentChunk_embedding_hnsw_idx"
  ON "DocumentChunk"
  USING hnsw ("embedding" vector_cosine_ops);
