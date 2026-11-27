"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { MarkdownContent } from "@/components/markdown-content";

export type CitationItem = {
  chunkId: string;
  documentId: string;
  title: string;
  page?: number | null;
  excerpt: string;
  score?: number;
};

export type ChatMessageItem = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  retrieval?: string;
  citations: CitationItem[];
  optimistic?: boolean;
};

export type ConversationSummary = {
  id: string;
  title: string | null;
  updatedAt: string;
  messageCount: number;
};

type KnowledgeChatProps = {
  slug: string;
  hasSources: boolean;
  initialConversations: ConversationSummary[];
};

const RETRIEVAL_LABELS: Record<string, string> = {
  hybrid: "Hybrid RAG",
  semantic: "Semantic RAG",
  "keyword-fallback": "Keyword fallback",
  "no-match": "No matching source",
};

export function KnowledgeChat({ slug, hasSources, initialConversations }: KnowledgeChatProps) {
  const [conversations, setConversations] = useState<ConversationSummary[]>(initialConversations);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [selectedCitation, setSelectedCitation] = useState<{
    messageId: string;
    citation: CitationItem;
  } | null>(null);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingConvId, setDeletingConvId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (messages.length > 0 || pending) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages.length, pending]);

  async function selectConversation(id: string) {
    if (id === activeConversationId) return;
    setLoadingConversation(true);
    setError(null);
    setSelectedCitation(null);
    setConfirmDeleteId(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}/conversations/${id}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to load conversation.");
      setActiveConversationId(id);
      setMessages(
        data.conversation.messages.map((msg: ChatMessageItem) => ({
          id: msg.id,
          role: msg.role,
          content: msg.content,
          citations: msg.citations ?? [],
        })),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to load conversation.");
    } finally {
      setLoadingConversation(false);
    }
  }

  function startNewConversation() {
    setActiveConversationId(null);
    setMessages([]);
    setSelectedCitation(null);
    setConfirmDeleteId(null);
    setError(null);
  }

  async function deleteConversation(id: string) {
    setDeletingConvId(id);
    setError(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}/conversations/${id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "Failed to delete conversation.");
      }
      setConversations((prev) => prev.filter((item) => item.id !== id));
      if (activeConversationId === id) {
        startNewConversation();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to delete conversation.");
    } finally {
      setDeletingConvId(null);
      setConfirmDeleteId(null);
    }
  }

  async function ask(event: FormEvent) {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || pending) return;

    const tempUserId = `optimistic-user-${Date.now()}`;
    const optimisticUser: ChatMessageItem = {
      id: tempUserId,
      role: "USER",
      content: trimmed,
      citations: [],
      optimistic: true,
    };

    setPending(true);
    setError(null);
    setQuestion("");
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const response = await fetch(`/api/workspaces/${slug}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          ...(activeConversationId ? { conversationId: activeConversationId } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to search your sources.");

      const userMessage: ChatMessageItem = {
        id: data.userMessageId ?? `u-${Date.now()}`,
        role: "USER",
        content: trimmed,
        citations: [],
      };
      const assistantMessage: ChatMessageItem = {
        id: data.assistantMessageId ?? `a-${Date.now()}`,
        role: "ASSISTANT",
        content: data.answer,
        retrieval: data.retrieval,
        citations: data.citations ?? [],
      };

      setMessages((prev) => [
        ...prev.filter((item) => item.id !== tempUserId),
        userMessage,
        assistantMessage,
      ]);
      setActiveConversationId(data.conversationId);

      setConversations((prev) => {
        const existing = prev.find((c) => c.id === data.conversationId);
        const updatedItem: ConversationSummary = {
          id: data.conversationId,
          title: data.title ?? trimmed.slice(0, 100),
          updatedAt: new Date().toISOString(),
          messageCount: (existing?.messageCount ?? 0) + 2,
        };
        return [updatedItem, ...prev.filter((c) => c.id !== data.conversationId)];
      });
    } catch (caught) {
      setMessages((prev) => prev.filter((item) => item.id !== tempUserId));
      setQuestion(trimmed);
      setError(caught instanceof Error ? caught.message : "Unable to search your sources.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="grid gap-5 lg:grid-cols-[260px_1fr]">
      {/* Conversation sidebar */}
      <aside className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4">
        <button
          type="button"
          onClick={startNewConversation}
          className="w-full rounded-xl bg-slate-900 px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700"
        >
          + New conversation
        </button>

        <p className="mt-5 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">
          Recent chats
        </p>

        {conversations.length ? (
          <ul className="mt-2 max-h-[460px] space-y-1 overflow-y-auto">
            {conversations.map((conv) => {
              const active = conv.id === activeConversationId;
              const confirming = confirmDeleteId === conv.id;
              const deleting = deletingConvId === conv.id;
              return (
                <li key={conv.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => selectConversation(conv.id)}
                    className={`min-w-0 flex-1 rounded-xl px-3 py-2 text-left text-sm transition ${
                      active
                        ? "bg-indigo-50 font-semibold text-indigo-700"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <p className="truncate">{conv.title || "Untitled chat"}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {conv.messageCount} messages
                    </p>
                  </button>

                  {confirming ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => deleteConversation(conv.id)}
                        className="rounded-md bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        {deleting ? "…" : "Delete"}
                      </button>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-md border border-slate-200 px-1.5 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-50"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label="Delete conversation"
                      onClick={() => setConfirmDeleteId(conv.id)}
                      className="rounded-lg p-1.5 text-xs text-slate-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"
                    >
                      ✕
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 px-1 text-xs leading-5 text-slate-400">
            Your conversation history will appear here once you ask a question.
          </p>
        )}
      </aside>

      {/* Main chat area */}
      <div className="flex min-h-[540px] max-h-[760px] flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-indigo-600">
              Knowledge Assistant
            </p>
            <h2 className="mt-1 text-lg font-bold text-slate-900">Ask your trusted sources</h2>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            Source-grounded · Multi-turn
          </span>
        </div>

        {!hasSources && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Upload a PDF, TXT, or Markdown document in the <strong>Sources</strong> tab first to
            enable source-grounded answers.
          </div>
        )}

        {/* Messages thread */}
        <div className="mt-5 flex-1 space-y-5 overflow-y-auto pr-1">
          {loadingConversation ? (
            <p className="py-12 text-center text-sm text-slate-500">Loading conversation…</p>
          ) : messages.length === 0 && !pending ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-xl text-indigo-600">
                ✦
              </div>
              <p className="mt-4 text-base font-semibold text-slate-900">
                Ready to answer from your workspace documents
              </p>
              <p className="mt-1.5 max-w-md text-sm text-slate-500">
                Every response is retrieved via hybrid semantic + full-text search and linked back
                to verifiable citations.
              </p>
            </div>
          ) : (
            <>
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={msg.role === "USER" ? "flex justify-end" : "flex justify-start"}
                >
                  {msg.role === "USER" ? (
                    <div
                      className={`max-w-[85%] rounded-2xl rounded-br-md bg-slate-900 px-4 py-3 text-sm leading-6 text-white ${
                        msg.optimistic ? "opacity-80" : ""
                      }`}
                    >
                      {msg.content}
                    </div>
                  ) : (
                    <article className="w-full rounded-2xl rounded-bl-md border border-indigo-100 bg-indigo-50/40 p-4 sm:p-5">
                      {msg.retrieval && (
                        <div className="mb-2.5 flex items-center gap-2">
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 shadow-xs">
                            {RETRIEVAL_LABELS[msg.retrieval] ?? msg.retrieval}
                          </span>
                        </div>
                      )}

                      <MarkdownContent
                        content={msg.content}
                        citationCount={msg.citations.length}
                        onSelectCitation={(idx) => {
                          const citation = msg.citations[idx];
                          if (!citation) return;
                          setSelectedCitation({ messageId: msg.id, citation });
                        }}
                      />

                      {msg.citations.length > 0 && (
                        <div className="mt-4 border-t border-indigo-100 pt-3.5">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
                            Sources used (click to inspect excerpt)
                          </p>
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {msg.citations.map((citation, idx) => {
                              const isSelected =
                                selectedCitation?.messageId === msg.id &&
                                selectedCitation.citation.chunkId === citation.chunkId;
                              return (
                                <button
                                  type="button"
                                  key={citation.chunkId}
                                  onClick={() =>
                                    setSelectedCitation(
                                      isSelected ? null : { messageId: msg.id, citation },
                                    )
                                  }
                                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                                    isSelected
                                      ? "bg-indigo-600 text-white shadow-sm"
                                      : "bg-white text-indigo-700 shadow-xs hover:bg-indigo-100/70"
                                  }`}
                                >
                                  [{idx + 1}] {citation.title}
                                  {citation.page ? ` · p. ${citation.page}` : ""}
                                </button>
                              );
                            })}
                          </div>

                          {selectedCitation?.messageId === msg.id && (
                            <div className="mt-3 rounded-xl border border-indigo-200 bg-white p-3.5 text-xs leading-6 text-slate-700">
                              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-900">
                                <span>
                                  {selectedCitation.citation.title}
                                  {selectedCitation.citation.page
                                    ? ` · Page ${selectedCitation.citation.page}`
                                    : ""}
                                </span>
                                <div className="flex items-center gap-3">
                                  <a
                                    href={`/api/workspaces/${slug}/documents/${selectedCitation.citation.documentId}/download?inline=1`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-indigo-600 hover:text-indigo-700"
                                  >
                                    Open source ↗
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedCitation(null)}
                                    className="text-slate-400 hover:text-slate-600"
                                  >
                                    Close
                                  </button>
                                </div>
                              </div>
                              <p className="mt-2 whitespace-pre-line text-slate-600">
                                “{selectedCitation.citation.excerpt}”
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  )}
                </div>
              ))}

              {pending && (
                <div className="flex justify-start" role="status" aria-live="polite">
                  <div className="w-full rounded-2xl rounded-bl-md border border-indigo-100 bg-indigo-50/40 p-4 sm:p-5">
                    <div className="flex items-center gap-2.5 text-sm font-medium text-indigo-700">
                      <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-600" />
                      Searching workspace sources &amp; drafting cited answer…
                    </div>
                    <div className="mt-3 space-y-2">
                      <div className="h-3 w-3/4 animate-pulse rounded bg-indigo-100/80" />
                      <div className="h-3 w-1/2 animate-pulse rounded bg-indigo-100/80" />
                    </div>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </p>
        )}

        {/* Question input */}
        <form onSubmit={ask} className="mt-5 flex gap-2.5 border-t border-slate-100 pt-4">
          <input
            disabled={!hasSources || pending}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            minLength={3}
            maxLength={2000}
            placeholder={
              activeConversationId
                ? "Ask a follow-up question…"
                : "Ask a question about your documents…"
            }
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none ring-indigo-200 focus:border-indigo-400 focus:ring-4 disabled:bg-slate-100"
          />
          <button
            disabled={!hasSources || pending || question.trim().length < 3}
            className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Thinking…" : "Ask"}
          </button>
        </form>
      </div>
    </section>
  );
}
