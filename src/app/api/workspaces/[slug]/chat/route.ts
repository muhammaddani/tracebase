import { NextResponse } from "next/server";
import { sanitizeGroundedOutput } from "@/lib/ai-guardrails";
import {
  createGroundedAnswer,
  isGeminiConfigured,
  rewriteFollowUpQuestion,
  streamGroundedAnswer,
  type ChatTurn,
} from "@/lib/gemini";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { groundedResponse, mergeHybridResults, type RankedChunk } from "@/lib/retrieval";
import { chatSchema } from "@/lib/validation";
import { keywordSearch, semanticSearch } from "@/lib/vector-store";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export const maxDuration = 60;

function formatCitations(results: RankedChunk[]) {
  return results.map((result) => ({
    chunkId: result.id,
    documentId: result.document.id,
    title: result.document.title,
    page: result.page ?? null,
    excerpt: result.content.slice(0, 420),
    score: Number(result.score.toFixed(3)),
    matchType: result.matchType ?? "keyword",
  }));
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  const parsedChatLimit = Number(process.env.CHAT_RATE_LIMIT_MAX);
  const chatLimit = checkRateLimit(`chat:user:${access.userId}`, {
    limit: Number.isFinite(parsedChatLimit) && parsedChatLimit > 0 ? parsedChatLimit : 30,
    windowMs: 5 * 60 * 1000,
  });
  if (!chatLimit.allowed) {
    return NextResponse.json(
      { error: "You have reached the query rate limit. Please wait a moment before asking again." },
      { status: 429, headers: { "Retry-After": String(chatLimit.retryAfterSeconds) } },
    );
  }

  const parsed = chatSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Questions must be between 3 and 2,000 characters." },
      { status: 400 },
    );
  }
  const {
    question,
    conversationId: requestedConversationId,
    documentIds,
    stream: streamFlag,
  } = parsed.data;
  const wantsStream =
    Boolean(streamFlag) || (request.headers.get("accept") ?? "").includes("text/event-stream");
  const scopedDocIds = documentIds?.length ? [...new Set(documentIds)] : undefined;

  let existingHistory: ChatTurn[] = [];
  let activeConversationId: string | null = null;
  let activeTitle = question.slice(0, 100);

  if (requestedConversationId) {
    const existing = await prisma.conversation.findFirst({
      where: {
        id: requestedConversationId,
        workspaceId: access.workspace.id,
        userId: access.userId,
      },
      include: {
        messages: {
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 12,
          select: { role: true, content: true },
        },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }
    activeConversationId = existing.id;
    activeTitle = existing.title ?? activeTitle;
    existingHistory = existing.messages
      .slice()
      .reverse()
      .map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));
  }

  const searchQuery =
    existingHistory.length > 0 && isGeminiConfigured()
      ? await rewriteFollowUpQuestion(question, existingHistory)
      : question;
  const rewrittenQuery = searchQuery !== question ? searchQuery : null;

  const [keywordResults, vectorOutcome] = await Promise.all([
    keywordSearch(access.workspace.id, searchQuery, 5, scopedDocIds).catch((error) => {
      console.error("PostgreSQL FTS keyword search failed", error);
      return [] as RankedChunk[];
    }),
    isGeminiConfigured()
      ? semanticSearch(access.workspace.id, searchQuery, 6, scopedDocIds)
          .then((items) => ({ ok: true as const, items }))
          .catch((error) => {
            console.error("Semantic retrieval failed; using keyword fallback", error);
            return { ok: false as const, items: [] };
          })
      : Promise.resolve({ ok: false as const, items: [] }),
  ]);

  let results: RankedChunk[] = keywordResults;
  let retrievalMode: "hybrid" | "semantic" | "keyword-fallback" | "no-match" = keywordResults.length
    ? "keyword-fallback"
    : "no-match";

  if (isGeminiConfigured()) {
    if (vectorOutcome.ok) {
      const merged = mergeHybridResults(vectorOutcome.items, keywordResults, 5);
      if (merged.length) {
        results = merged;
        const hasSemantic = merged.some(
          (r) => r.matchType === "semantic" || r.matchType === "hybrid",
        );
        const hasKeyword = merged.some(
          (r) => r.matchType === "keyword" || r.matchType === "hybrid",
        );
        retrievalMode =
          hasSemantic && hasKeyword ? "hybrid" : hasSemantic ? "semantic" : "keyword-fallback";
      } else {
        results = [];
        retrievalMode = "no-match";
      }
    } else {
      results = keywordResults;
      retrievalMode = keywordResults.length ? "keyword-fallback" : "no-match";
    }
  }

  const citations = formatCitations(results);
  // Where the answer text came from. Gemini failures fall back to document excerpts, and callers
  // such as the live security gate need to tell the two apart.
  let generation: "model" | "excerpt" = "excerpt";

  async function persistTurn(finalAnswer: string) {
    return prisma.$transaction(async (tx) => {
      const conversation = activeConversationId
        ? await tx.conversation.update({
            where: { id: activeConversationId },
            data: { updatedAt: new Date() },
          })
        : await tx.conversation.create({
            data: {
              workspaceId: access.workspace.id,
              userId: access.userId,
              title: activeTitle,
            },
          });

      const userMsg = await tx.message.create({
        data: { conversationId: conversation.id, role: "USER", content: question },
      });
      const assistantMsg = await tx.message.create({
        data: { conversationId: conversation.id, role: "ASSISTANT", content: finalAnswer },
      });

      if (results.length) {
        await tx.citation.createMany({
          data: results.map((result) => ({
            messageId: assistantMsg.id,
            documentChunkId: result.id,
          })),
          skipDuplicates: true,
        });
      }

      await tx.auditEvent.create({
        data: {
          workspaceId: access.workspace.id,
          actorId: access.userId,
          action: "knowledge.queried",
          entityType: "conversation",
          entityId: conversation.id,
          metadata: {
            citationCount: results.length,
            retrieval: retrievalMode,
            followUp: Boolean(activeConversationId),
            queryRewritten: Boolean(rewrittenQuery),
            scopedDocuments: scopedDocIds?.length ?? 0,
          },
        },
      });

      return {
        conversationId: conversation.id,
        title: conversation.title ?? activeTitle,
        userMessageId: userMsg.id,
        assistantMessageId: assistantMsg.id,
      };
    });
  }

  if (wantsStream) {
    const encoder = new TextEncoder();
    const sse = new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        };

        try {
          send("meta", { retrieval: retrievalMode, rewrittenQuery, citations });

          let streamedAnswer = "";
          if (isGeminiConfigured() && results.length > 0) {
            try {
              for await (const delta of streamGroundedAnswer(
                question,
                results.map((result) => ({
                  title: result.document.title,
                  page: result.page,
                  content: result.content,
                })),
                existingHistory,
              )) {
                generation = "model";
                streamedAnswer += delta;
                send("delta", { text: delta });
              }
            } catch (error) {
              console.error("Gemini stream failed; falling back to grounded excerpt", error);
              if (!streamedAnswer.trim()) {
                generation = "excerpt";
                streamedAnswer = groundedResponse(question, results);
                send("delta", { text: streamedAnswer });
              }
            }
          } else {
            streamedAnswer = groundedResponse(question, results);
            send("delta", { text: streamedAnswer });
          }

          const finalAnswer = sanitizeGroundedOutput(
            streamedAnswer.trim() || groundedResponse(question, results),
          );
          const saved = await persistTurn(finalAnswer);
          send("done", {
            ...saved,
            answer: finalAnswer,
            generation,
            retrieval: retrievalMode,
            rewrittenQuery,
            citations,
          });
        } catch (error) {
          console.error("SSE chat stream error", error);
          send("error", { error: "Unable to complete response stream." });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(sse, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  let answer = groundedResponse(question, results);
  if (isGeminiConfigured() && results.length) {
    try {
      answer = await createGroundedAnswer(
        question,
        results.map((result) => ({
          title: result.document.title,
          page: result.page,
          content: result.content,
        })),
        existingHistory,
      );
      generation = "model";
    } catch (error) {
      console.error("Gemini answer generation failed; using grounded excerpt fallback", error);
      answer = groundedResponse(question, results);
    }
  }

  answer = sanitizeGroundedOutput(answer);
  const saved = await persistTurn(answer);
  return NextResponse.json({
    ...saved,
    answer,
    generation,
    retrieval: retrievalMode,
    rewrittenQuery,
    citations,
  });
}
