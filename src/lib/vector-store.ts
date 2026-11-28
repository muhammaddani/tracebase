import { prisma } from "@/lib/prisma";
import { createEmbedding, EMBEDDING_DIMENSIONS, isGeminiConfigured } from "@/lib/gemini";
import { buildFtsQuery, type RankedChunk } from "@/lib/retrieval";

export type SemanticResult = {
  id: string;
  content: string;
  page: number | null;
  documentId: string;
  title: string;
  distance: number;
};

export type EmbeddingSummary = {
  attempted: boolean;
  embedded: number;
  failed: number;
  total: number;
};

const vectorLiteral = (values: number[]) => `[${values.join(",")}]`;
const EMBED_CONCURRENCY = 3;

export async function embedDocumentChunks(
  chunks: { id: string; content: string }[],
): Promise<EmbeddingSummary> {
  const total = chunks.length;
  if (!isGeminiConfigured() || !total) {
    return { attempted: false, embedded: 0, failed: 0, total };
  }

  let embedded = 0;
  let failed = 0;

  for (let i = 0; i < chunks.length; i += EMBED_CONCURRENCY) {
    const batch = chunks.slice(i, i + EMBED_CONCURRENCY);
    const settled = await Promise.allSettled(
      batch.map(async (chunk) => {
        const embedding = await createEmbedding(chunk.content, "RETRIEVAL_DOCUMENT");
        await prisma.$executeRawUnsafe(
          `UPDATE "DocumentChunk" SET embedding = $1::vector WHERE id = $2`,
          vectorLiteral(embedding),
          chunk.id,
        );
      }),
    );
    for (const outcome of settled) {
      if (outcome.status === "fulfilled") embedded += 1;
      else {
        failed += 1;
        console.error("Chunk embedding failed:", outcome.reason);
      }
    }
  }

  return { attempted: true, embedded, failed, total };
}

export async function semanticSearch(
  workspaceId: string,
  question: string,
  limit = 5,
  documentIds?: string[],
): Promise<SemanticResult[]> {
  if (!isGeminiConfigured()) return [];
  const embedding = await createEmbedding(question, "RETRIEVAL_QUERY");
  const scopedIds = documentIds?.length ? documentIds : null;

  if (scopedIds) {
    return prisma.$queryRawUnsafe<SemanticResult[]>(
      `SELECT c.id, c.content, c.page, c."documentId", d.title, (c.embedding <=> $1::vector)::float8 AS distance
       FROM "DocumentChunk" c
       INNER JOIN "Document" d ON d.id = c."documentId"
       WHERE d."workspaceId" = $2
         AND d.status = 'READY'
         AND d.id = ANY($4::text[])
         AND c.embedding IS NOT NULL
       ORDER BY c.embedding <=> $1::vector ASC
       LIMIT $3`,
      vectorLiteral(embedding),
      workspaceId,
      limit,
      scopedIds,
    );
  }

  return prisma.$queryRawUnsafe<SemanticResult[]>(
    `SELECT c.id, c.content, c.page, c."documentId", d.title, (c.embedding <=> $1::vector)::float8 AS distance
     FROM "DocumentChunk" c
     INNER JOIN "Document" d ON d.id = c."documentId"
     WHERE d."workspaceId" = $2
       AND d.status = 'READY'
       AND c.embedding IS NOT NULL
     ORDER BY c.embedding <=> $1::vector ASC
     LIMIT $3`,
    vectorLiteral(embedding),
    workspaceId,
    limit,
  );
}

export async function keywordSearch(
  workspaceId: string,
  question: string,
  limit = 5,
  documentIds?: string[],
): Promise<RankedChunk[]> {
  const ftsQuery = buildFtsQuery(question);
  if (!ftsQuery) return [];
  const scopedIds = documentIds?.length ? documentIds : null;

  const rows = scopedIds
    ? await prisma.$queryRawUnsafe<
        {
          id: string;
          content: string;
          page: number | null;
          documentId: string;
          title: string;
          score: number;
        }[]
      >(
        `WITH q AS (
           SELECT to_tsquery('simple', $2) AS query
         )
         SELECT
           c.id,
           c.content,
           c.page,
           c."documentId",
           d.title,
           (
             ts_rank_cd(to_tsvector('simple', c.content), q.query) +
             ts_rank_cd(to_tsvector('simple', d.title), q.query) * 1.5
           )::float8 AS score
         FROM "DocumentChunk" c
         INNER JOIN "Document" d ON d.id = c."documentId"
         CROSS JOIN q
         WHERE d."workspaceId" = $1
           AND d.status = 'READY'
           AND d.id = ANY($4::text[])
           AND (
             to_tsvector('simple', c.content) @@ q.query
             OR to_tsvector('simple', d.title) @@ q.query
           )
         ORDER BY score DESC
         LIMIT $3`,
        workspaceId,
        ftsQuery,
        limit,
        scopedIds,
      )
    : await prisma.$queryRawUnsafe<
        {
          id: string;
          content: string;
          page: number | null;
          documentId: string;
          title: string;
          score: number;
        }[]
      >(
        `WITH q AS (
           SELECT to_tsquery('simple', $2) AS query
         )
         SELECT
           c.id,
           c.content,
           c.page,
           c."documentId",
           d.title,
           (
             ts_rank_cd(to_tsvector('simple', c.content), q.query) +
             ts_rank_cd(to_tsvector('simple', d.title), q.query) * 1.5
           )::float8 AS score
         FROM "DocumentChunk" c
         INNER JOIN "Document" d ON d.id = c."documentId"
         CROSS JOIN q
         WHERE d."workspaceId" = $1
           AND d.status = 'READY'
           AND (
             to_tsvector('simple', c.content) @@ q.query
             OR to_tsvector('simple', d.title) @@ q.query
           )
         ORDER BY score DESC
         LIMIT $3`,
        workspaceId,
        ftsQuery,
        limit,
      );

  return rows.map((row) => ({
    id: row.id,
    content: row.content,
    page: row.page,
    document: { id: row.documentId, title: row.title },
    score: Number(row.score),
    matchType: "keyword" as const,
  }));
}

export async function getDocumentEmbeddingCounts(documentIds: string[]) {
  const counts = new Map<string, number>();
  if (!documentIds.length) return counts;
  const rows = await prisma.$queryRawUnsafe<{ documentId: string; embeddedCount: number }[]>(
    `SELECT "documentId", COUNT(*)::int AS "embeddedCount"
     FROM "DocumentChunk"
     WHERE "documentId" = ANY($1::text[]) AND embedding IS NOT NULL
     GROUP BY "documentId"`,
    documentIds,
  );
  for (const row of rows) {
    counts.set(row.documentId, Number(row.embeddedCount));
  }
  return counts;
}

export { EMBEDDING_DIMENSIONS };
