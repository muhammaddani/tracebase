const apiKey = () => process.env.GEMINI_API_KEY?.trim();
const chatModel = () => process.env.GEMINI_CHAT_MODEL?.trim() || "gemini-3.5-flash-lite";
const FALLBACK_CHAT_MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite"];
const embeddingModel = () => process.env.GEMINI_EMBEDDING_MODEL?.trim() || "gemini-embedding-001";
export const EMBEDDING_DIMENSIONS = 768;

export type EmbeddingTaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";

export type GroundedSource = {
  title: string;
  page?: number | null;
  content: string;
};

export type ChatTurn = {
  role: "USER" | "ASSISTANT";
  content: string;
};

function normalizeVector(values: number[]) {
  const norm = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0));
  if (!norm || !Number.isFinite(norm)) return values;
  return values.map((v) => v / norm);
}

async function geminiFetch(path: string, init: RequestInit, timeoutMs = 25_000) {
  const key = apiKey();
  if (!key) throw new Error("Gemini is not configured.");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/${path}?key=${encodeURIComponent(key)}`,
    {
      ...init,
      headers: { "Content-Type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(timeoutMs),
    },
  );
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Gemini request failed (${response.status}): ${detail.slice(0, 300)}`);
  }
  return response.json();
}

export function isGeminiConfigured() {
  return Boolean(apiKey());
}

export async function createEmbedding(
  text: string,
  taskType: EmbeddingTaskType = "RETRIEVAL_DOCUMENT",
) {
  const model = embeddingModel();
  const result = (await geminiFetch(`models/${model}:embedContent`, {
    method: "POST",
    body: JSON.stringify({
      model: `models/${model}`,
      content: { parts: [{ text }] },
      taskType,
      outputDimensionality: EMBEDDING_DIMENSIONS,
    }),
  })) as { embedding?: { values?: number[] } };

  const values = result.embedding?.values;
  if (!values || values.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`Gemini returned an invalid embedding (expected ${EMBEDDING_DIMENSIONS} dims).`);
  }
  return normalizeVector(values);
}

export async function rewriteFollowUpQuestion(question: string, history: ChatTurn[] = []) {
  if (!isGeminiConfigured() || !history.length) return question;

  const recentHistory = history
    .slice(-4)
    .map((turn) => `${turn.role === "USER" ? "User" : "Assistant"}: ${turn.content.slice(0, 400)}`)
    .join("\n");

  const systemPrompt = [
    "Rewrite the user's latest follow-up question into a single standalone search query using the conversation history.",
    "Preserve the exact language of the latest question (Indonesian or English).",
    "If the question is already standalone, return it unchanged.",
    "Return ONLY the rewritten question without quotes, bullet points, or explanation.",
  ].join(" ");

  const prompt = `HISTORY:\n${recentHistory}\n\nLATEST QUESTION:\n${question}`;
  const candidateModels = [...new Set([chatModel(), ...FALLBACK_CHAT_MODELS])];

  for (const model of candidateModels) {
    try {
      const result = (await geminiFetch(
        `models/${model}:generateContent`,
        {
          method: "POST",
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0, maxOutputTokens: 160 },
          }),
        },
        10_000,
      )) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };

      const rewritten = result.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought)
        .map((part) => part.text ?? "")
        .join("")
        .replace(/^["'“”]+|["'“”]+$/g, "")
        .trim();

      if (rewritten && rewritten.length >= 3 && rewritten.length <= 500) {
        return rewritten;
      }
    } catch {
      // Try next fallback model or gracefully fall back to original question
    }
  }

  return question;
}

export async function createGroundedAnswer(
  question: string,
  context: GroundedSource[],
  history: ChatTurn[] = [],
) {
  const sources = context
    .map((item, index) => {
      const pageLabel = item.page ? ` · p. ${item.page}` : "";
      return `[${index + 1}] ${item.title}${pageLabel}\n${item.content}`;
    })
    .join("\n\n");

  const systemPrompt = [
    "You are Tracebase, a careful company knowledge assistant.",
    "Answer ONLY using facts present in the SOURCES provided in the latest user turn.",
    "If the sources do not contain enough information to answer the question, state clearly that you could not find the answer in the available workspace sources.",
    "Never invent policies, numbers, dates, or citations.",
    "Reply in the same language as the user's question (Indonesian or English), concisely and clearly.",
    "Cite supporting sources inline as [1], [2], etc.",
  ].join(" ");

  const recentHistory = history.slice(-6).map((turn) => ({
    role: turn.role === "USER" ? "user" : "model",
    parts: [{ text: turn.content }],
  }));

  const userPrompt = `SOURCES:\n${sources}\n\nQUESTION:\n${question}`;
  const candidateModels = [...new Set([chatModel(), ...FALLBACK_CHAT_MODELS])];
  let lastError: unknown = null;

  for (const model of candidateModels) {
    try {
      const result = (await geminiFetch(`models/${model}:generateContent`, {
        method: "POST",
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [...recentHistory, { role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.15, maxOutputTokens: 1024 },
        }),
      })) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };

      const text = result.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought)
        .map((part) => part.text ?? "")
        .join("")
        .trim();

      if (text) return text;
      lastError = new Error(`Gemini (${model}) returned no answer.`);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Gemini returned no answer.");
}
