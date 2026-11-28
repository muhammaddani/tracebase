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
  matchType?: "semantic" | "keyword" | "hybrid";
};

export type ChatMessageItem = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  retrieval?: string;
  rewrittenQuery?: string | null;
  citations: CitationItem[];
  optimistic?: boolean;
  streaming?: boolean;
};

export type ConversationSummary = {
  id: string;
  title: string | null;
  updatedAt: string;
  messageCount: number;
};

export type ScopedDocOption = {
  id: string;
  title: string;
};

type KnowledgeChatProps = {
  slug: string;
  hasSources: boolean;
  availableDocuments: ScopedDocOption[];
  initialConversations: ConversationSummary[];
};

const RETRIEVAL_LABELS: Record<string, string> = {
  hybrid: "Hybrid RAG",
  semantic: "Semantic RAG",
  "keyword-fallback": "Full-text search",
  "no-match": "No matching source",
};

function formatMatchBadge(citation: CitationItem) {
  const match = citation.matchType;
  const pct =
    typeof citation.score === "number" && Number.isFinite(citation.score)
      ? Math.min(99, Math.max(1, Math.round(citation.score * 100)))
      : null;

  if (match === "hybrid") return pct ? `Hybrid · ${pct}% match` : "Hybrid match";
  if (match === "semantic") return pct ? `Semantic · ${pct}% match` : "Semantic match";
  if (match === "keyword") return "Full-text match";
  return pct ? `${pct}% relevance` : null;
}

function buildConversationMarkdown(title: string, messages: ChatMessageItem[]) {
  const lines: string[] = [`# ${title}`, "", `_Exported from Tracebase · ${new Date().toISOString()}_`, ""];
  for (const msg of messages) {
    lines.push(msg.role === "USER" ? "## Question" : "## Answer", "", msg.content, "");
    if (msg.role === "ASSISTANT" && msg.citations.length) {
      lines.push("### Citations", "");
      msg.citations.forEach((cit, index) => {
        const page = cit.page ? ` (p. ${cit.page})` : "";
        lines.push(`- **[${index + 1}] ${cit.title}${page}**: ${cit.excerpt.replace(/\s+/g, " ").trim()}`);
      });
      lines.push("");
    }
  }
  return lines.join("\n");
}

export function KnowledgeChat({
  slug,
  hasSources,
  availableDocuments,
  initialConversations,
}: KnowledgeChatProps) {
  const [conversations, setConversations] = useState<ConversationSummary[]>(initialConversations);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [selectedCitation, setSelectedCitation] = useState<{
    messageId: string;
    citation: CitationItem;
  } | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [showScopePicker, setShowScopePicker] = useState(false);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingConvId, setDeletingConvId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const localIdSeqRef = useRef(0);

  const activeDocIdSet = new Set(availableDocuments.map((d) => d.id));
  const effectiveDocIds = selectedDocIds.filter((id) => activeDocIdSet.has(id));

  useEffect(() => {
    if (messages.length > 0 || pending) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, pending]);

  function toggleDocScope(docId: string) {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  }

  async function copyAnswer(msgId: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId((curr) => (curr === msgId ? null : curr)), 1800);
    } catch {
      // Ignore clipboard API failure
    }
  }

  function exportConversation() {
    if (!messages.length) return;
    const activeConv = conversations.find((c) => c.id === activeConversationId);
    const title = activeConv?.title || messages[0]?.content.slice(0, 80) || "Tracebase Conversation";
    const markdown = buildConversationMarkdown(title, messages);
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slug}-conversation.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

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

    localIdSeqRef.current += 1;
    const seq = localIdSeqRef.current;
    const tempUserId = `optimistic-user-${seq}`;
    const tempAssistantId = `streaming-assistant-${seq}`;

    setPending(true);
    setError(null);
    setQuestion("");
    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: "USER",
        content: trimmed,
        citations: [],
        optimistic: true,
      },
      {
        id: tempAssistantId,
        role: "ASSISTANT",
        content: "",
        citations: [],
        streaming: true,
      },
    ]);

    try {
      const response = await fetch(`/api/workspaces/${slug}/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          question: trimmed,
          stream: true,
          ...(activeConversationId ? { conversationId: activeConversationId } : {}),
          ...(effectiveDocIds.length ? { documentIds: effectiveDocIds } : {}),
        }),
      });

      const contentType = response.headers.get("content-type") ?? "";
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error ?? "Unable to search your sources.");
      }

      if (contentType.includes("text/event-stream") && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let doneReceived = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            let eventName = "message";
            let dataLine = "";
            for (const line of frame.split(/\r?\n/)) {
              if (line.startsWith("event:")) eventName = line.slice(6).trim();
              else if (line.startsWith("data:")) dataLine += line.slice(5).trim();
            }
            if (!dataLine) continue;
            const payload = JSON.parse(dataLine);

            if (eventName === "meta") {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === tempAssistantId
                    ? {
                        ...msg,
                        retrieval: payload.retrieval,
                        rewrittenQuery: payload.rewrittenQuery ?? null,
                        citations: payload.citations ?? [],
                      }
                    : msg,
                ),
              );
            } else if (eventName === "delta" && typeof payload.text === "string") {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === tempAssistantId
                    ? { ...msg, content: msg.content + payload.text }
                    : msg,
                ),
              );
            } else if (eventName === "done") {
              doneReceived = true;
              const userMessage: ChatMessageItem = {
                id: payload.userMessageId ?? `u-${seq}`,
                role: "USER",
                content: trimmed,
                citations: [],
              };
              const assistantMessage: ChatMessageItem = {
                id: payload.assistantMessageId ?? `a-${seq}`,
                role: "ASSISTANT",
                content: payload.answer,
                retrieval: payload.retrieval,
                rewrittenQuery: payload.rewrittenQuery ?? null,
                citations: payload.citations ?? [],
              };
              setMessages((prev) => [
                ...prev.filter((item) => item.id !== tempUserId && item.id !== tempAssistantId),
                userMessage,
                assistantMessage,
              ]);
              setActiveConversationId(payload.conversationId);
              setConversations((prev) => {
                const existing = prev.find((c) => c.id === payload.conversationId);
                const updatedItem: ConversationSummary = {
                  id: payload.conversationId,
                  title: payload.title ?? trimmed.slice(0, 100),
                  updatedAt: new Date().toISOString(),
                  messageCount: (existing?.messageCount ?? 0) + 2,
                };
                return [updatedItem, ...prev.filter((c) => c.id !== payload.conversationId)];
              });
            } else if (eventName === "error") {
              throw new Error(payload.error ?? "Streaming response failed.");
            }
          }
        }

        if (!doneReceived) {
          throw new Error("Connection closed before answer completed.");
        }
      } else {
        const data = await response.json();
        const userMessage: ChatMessageItem = {
          id: data.userMessageId ?? `u-${seq}`,
          role: "USER",
          content: trimmed,
          citations: [],
        };
        const assistantMessage: ChatMessageItem = {
          id: data.assistantMessageId ?? `a-${seq}`,
          role: "ASSISTANT",
          content: data.answer,
          retrieval: data.retrieval,
          rewrittenQuery: data.rewrittenQuery ?? null,
          citations: data.citations ?? [],
        };
        setMessages((prev) => [
          ...prev.filter((item) => item.id !== tempUserId && item.id !== tempAssistantId),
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
      }
    } catch (caught) {
      setMessages((prev) =>
        prev.filter((item) => item.id !== tempUserId && item.id !== tempAssistantId),
      );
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
      <div className="flex min-h-[540px] max-h-[780px] flex-col rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-indigo-600">
              Knowledge Assistant
            </p>
            <h2 className="mt-1 text-lg font-bold text-slate-900">Ask your trusted sources</h2>
          </div>
          <div className="flex items-center gap-2">
            {messages.length > 0 && !pending && (
              <button
                type="button"
                onClick={exportConversation}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
              >
                Export .md
              </button>
            )}
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
              Streaming · Cited
            </span>
          </div>
        </div>

        {!hasSources && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Upload a PDF, DOCX, TXT, Markdown file, or import a URL in the <strong>Sources</strong>{" "}
            tab first to enable source-grounded answers.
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
                Every response streams live via hybrid pgvector + PostgreSQL full-text search and
                links back to verifiable source excerpts.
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
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {msg.retrieval && (
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 shadow-xs">
                              {RETRIEVAL_LABELS[msg.retrieval] ?? msg.retrieval}
                            </span>
                          )}
                          {msg.rewrittenQuery && (
                            <span
                              title={`Follow-up rewritten for search: ${msg.rewrittenQuery}`}
                              className="max-w-xs truncate rounded-full bg-indigo-100/80 px-2.5 py-0.5 text-[11px] font-medium text-indigo-800"
                            >
                              Searched: “{msg.rewrittenQuery}”
                            </span>
                          )}
                        </div>

                        {!msg.streaming && msg.content && (
                          <button
                            type="button"
                            onClick={() => copyAnswer(msg.id, msg.content)}
                            className="rounded-md px-2 py-0.5 text-[11px] font-semibold text-slate-500 transition hover:bg-white hover:text-indigo-700"
                          >
                            {copiedMsgId === msg.id ? "Copied ✓" : "Copy"}
                          </button>
                        )}
                      </div>

                      {msg.streaming && !msg.content ? (
                        <div className="space-y-2.5" role="status" aria-live="polite">
                          <div className="flex items-center gap-2 text-sm font-medium text-indigo-700">
                            <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-600" />
                            Searching workspace sources &amp; streaming answer…
                          </div>
                          <div className="h-3 w-3/4 animate-pulse rounded bg-indigo-100/80" />
                          <div className="h-3 w-1/2 animate-pulse rounded bg-indigo-100/80" />
                        </div>
                      ) : (
                        <div>
                          <MarkdownContent
                            content={msg.content}
                            citationCount={msg.citations.length}
                            onSelectCitation={(idx) => {
                              const citation = msg.citations[idx];
                              if (!citation) return;
                              setSelectedCitation({ messageId: msg.id, citation });
                            }}
                          />
                          {msg.streaming && (
                            <span
                              aria-hidden
                              className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-indigo-600 align-middle"
                            />
                          )}
                        </div>
                      )}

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
                                <div className="flex flex-wrap items-center gap-2">
                                  <span>
                                    {selectedCitation.citation.title}
                                    {selectedCitation.citation.page
                                      ? ` · Page ${selectedCitation.citation.page}`
                                      : ""}
                                  </span>
                                  {formatMatchBadge(selectedCitation.citation) && (
                                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                      {formatMatchBadge(selectedCitation.citation)}
                                    </span>
                                  )}
                                </div>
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
              <div ref={bottomRef} />
            </>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            {error}
          </p>
        )}

        {/* Document-scoped retrieval filter */}
        {availableDocuments.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowScopePicker((prev) => !prev)}
                className="text-xs font-semibold text-slate-600 transition hover:text-indigo-600"
              >
                Scope:{" "}
                <span className="text-indigo-700">
                  {effectiveDocIds.length === 0
                    ? `All sources (${availableDocuments.length})`
                    : `${effectiveDocIds.length} of ${availableDocuments.length} selected`}
                </span>{" "}
                <span aria-hidden>{showScopePicker ? "▴" : "▾"}</span>
              </button>
              {effectiveDocIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDocIds([])}
                  className="text-xs font-medium text-slate-400 hover:text-slate-600"
                >
                  Reset to all
                </button>
              )}
            </div>

            {showScopePicker && (
              <div className="mt-2.5 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                {availableDocuments.map((doc) => {
                  const selected = effectiveDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => toggleDocScope(doc.id)}
                      className={`max-w-[220px] truncate rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                        selected
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
                      }`}
                    >
                      {selected ? "✓ " : ""}
                      {doc.title}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Question input */}
        <form onSubmit={ask} className="mt-3 flex gap-2.5">
          <input
            disabled={!hasSources || pending}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            minLength={3}
            maxLength={2000}
            placeholder={
              activeConversationId
                ? "Ask a follow-up question…"
                : effectiveDocIds.length > 0
                  ? `Ask across ${effectiveDocIds.length} selected source(s)…`
                  : "Ask a question about your documents…"
            }
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none ring-indigo-200 focus:border-indigo-400 focus:ring-4 disabled:bg-slate-100"
          />
          <button
            disabled={!hasSources || pending || question.trim().length < 3}
            className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Streaming…" : "Ask"}
          </button>
        </form>
      </div>
    </section>
  );
}
