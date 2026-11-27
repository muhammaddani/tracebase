import { NextResponse } from "next/server";
import {
  createGroundedAnswer,
  isGeminiConfigured,
  rewriteFollowUpQuestion,
  type ChatTurn,
} from "@/lib/gemini";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { groundedResponse, mergeHybridResults, type RankedChunk } from "@/lib/retrieval";
import { chatSchema } from "@/lib/validation";
import { keywordSearch, semanticSearch } from "@/lib/vector-store";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  const chatLimit = checkRateLimit(`chat:user:${access.userId}`, {
    limit: 30,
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
  const { question, conversationId: requestedConversationId } = parsed.data;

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

  const [keywordResults, vectorOutcome] = await Promise.all([
    keywordSearch(access.workspace.id, searchQuery, 5).catch((error) => {
      console.error("PostgreSQL FTS keyword search failed", error);
      return [] as RankedChunk[];
    }),
    isGeminiConfigured()
      ? semanticSearch(access.workspace.id, searchQuery, 6)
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
  let answer = groundedResponse(question, results);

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

    if (results.length) {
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
      } catch (error) {
        console.error("Gemini answer generation failed; using grounded excerpt fallback", error);
        answer = groundedResponse(question, results);
      }
    } else {
      answer = groundedResponse(question, []);
    }
  }

  const saved = await prisma.$transaction(async (tx) => {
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
      data: { conversationId: conversation.id, role: "ASSISTANT", content: answer },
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
          queryRewritten: searchQuery !== question,
        },
      },
    });

    return {
      conversationId: conversation.id,
      title: conversation.title ?? activeTitle,
      userMessageId: userMsg.id,
      assistantMessageId: assistantMsg.id,
      createdAt: assistantMsg.createdAt,
    };
  });

  return NextResponse.json({
    conversationId: saved.conversationId,
    title: saved.title,
    userMessageId: saved.userMessageId,
    assistantMessageId: saved.assistantMessageId,
    answer,
    retrieval: retrievalMode,
    citations: results.map((result) => ({
      chunkId: result.id,
      documentId: result.document.id,
      title: result.document.title,
      page: result.page ?? null,
      excerpt: result.content.slice(0, 420),
      score: Number(result.score.toFixed(3)),
    })),
  });
}
