import { sanitizeGroundedOutput } from "@/lib/ai-guardrails";

export type SearchChunk = {
  id: string;
  content: string;
  page?: number | null;
  document: { id: string; title: string };
};

export type RankedChunk = SearchChunk & {
  score: number;
  matchType?: "semantic" | "keyword" | "hybrid";
};

export type SemanticCandidate = {
  id: string;
  content: string;
  page: number | null;
  documentId: string;
  title: string;
  distance: number;
};

export const MAX_SEMANTIC_DISTANCE = 0.62;

const STOP_WORDS = new Set([
  // English
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "have", "has",
  "had", "what", "when", "where", "which", "who", "whom", "how", "why", "can", "could",
  "should", "would", "about", "into", "your", "our", "their", "there", "please", "tell",
  // Indonesian
  "yang", "untuk", "dengan", "dari", "pada", "dalam", "atau", "dan", "ini", "itu", "apa",
  "bagaimana", "berapa", "siapa", "dimana", "kapan", "apakah", "bisa", "dapat", "tolong",
  "jelaskan", "tentang", "kami", "kita", "saya", "mereka", "adalah", "akan", "sudah",
]);

function terms(value: string) {
  return [...new Set(value.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}-]{2,}/gu) ?? [])];
}

export function buildFtsQuery(question: string): string | null {
  const rawTokens = [...new Set(question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])];
  if (!rawTokens.length) return null;
  const filtered = rawTokens.filter((token) => !STOP_WORDS.has(token));
  const selected = (filtered.length ? filtered : rawTokens).slice(0, 16);
  return selected.join(" | ");
}

export function rankChunks(question: string, chunks: SearchChunk[], limit = 5): RankedChunk[] {
  const queryTerms = terms(question);
  if (!queryTerms.length) return [];
  return chunks
    .map((chunk) => {
      const haystack = `${chunk.document.title} ${chunk.content}`.toLowerCase();
      const score = queryTerms.reduce((total, term) => {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const matches = haystack.match(new RegExp(`\\b${escaped}\\b`, "gu"))?.length ?? 0;
        return total + matches;
      }, 0);
      return { ...chunk, score, matchType: "keyword" as const };
    })
    .filter((chunk) => chunk.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function mergeHybridResults(
  semanticCandidates: SemanticCandidate[],
  keywordResults: RankedChunk[],
  limit = 5,
): RankedChunk[] {
  const relevantSemantic = semanticCandidates.filter(
    (item) => Number.isFinite(item.distance) && item.distance <= MAX_SEMANTIC_DISTANCE,
  );

  const byId = new Map<string, RankedChunk>();
  const maxKeyword = keywordResults[0]?.score || 1;

  for (const item of relevantSemantic) {
    const similarity = Math.max(0, 1 - item.distance);
    byId.set(item.id, {
      id: item.id,
      content: item.content,
      page: item.page,
      document: { id: item.documentId, title: item.title },
      score: similarity,
      matchType: "semantic",
    });
  }

  for (const kw of keywordResults) {
    const normalizedKw = Math.min(1, kw.score / maxKeyword) * 0.45;
    const existing = byId.get(kw.id);
    if (existing) {
      existing.score = existing.score + normalizedKw * 0.35;
      existing.matchType = "hybrid";
    } else {
      byId.set(kw.id, {
        ...kw,
        score: normalizedKw,
        matchType: "keyword",
      });
    }
  }

  return [...byId.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

export function groundedResponse(_question: string, results: RankedChunk[]) {
  if (!results.length) {
    return "I couldn't find an answer in the sources available to this workspace. Try using more specific terms or upload a relevant document.";
  }
  const excerpts = results.slice(0, 2).map((result, index) => {
    const pageLabel = result.page ? ` (p. ${result.page})` : "";
    const snippet = sanitizeGroundedOutput(result.content.replace(/\s+/g, " ").trim().slice(0, 520));
    return `[${index + 1}] ${result.document.title}${pageLabel}: ${snippet}`;
  });
  return `Based on the available workspace sources, here is the most relevant information found:\n\n${excerpts.map((excerpt) => `• ${excerpt}`).join("\n\n")}\n\nReview the linked citations below for the full context.`;
}
