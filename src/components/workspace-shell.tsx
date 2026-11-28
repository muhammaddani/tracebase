"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import type { DocumentStatus, WorkspaceRole } from "@prisma/client";
import { DocumentUpload } from "@/components/document-upload";
import { KnowledgeChat, type ConversationSummary } from "@/components/knowledge-chat";

export type WorkspaceDocumentItem = {
  id: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  createdAt: string;
  uploadedById: string;
  uploaderLabel: string;
  chunkCount: number;
  embeddedChunks: number;
  canDelete: boolean;
};

export type WorkspaceMemberItem = {
  id: string;
  role: WorkspaceRole;
  createdAt: string;
  user: { id: string; name: string | null; email: string };
};

export type WorkspaceInviteItem = {
  id: string;
  email: string;
  role: WorkspaceRole;
  expiresAt: string;
  createdAt: string;
};

export type AuditEventItem = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  actorLabel: string;
};

type WorkspaceShellProps = {
  slug: string;
  workspaceName: string;
  currentUserId: string;
  role: WorkspaceRole;
  canUpload: boolean;
  canManage: boolean;
  canRename: boolean;
  canDeleteWorkspace: boolean;
  canLeave: boolean;
  canViewAudit: boolean;
  initialDocuments: WorkspaceDocumentItem[];
  initialConversations: ConversationSummary[];
  initialMembers: WorkspaceMemberItem[];
  initialInvites: WorkspaceInviteItem[];
  initialAuditEvents: AuditEventItem[];
};

type TabKey = "assistant" | "sources" | "team";

const STATUS_STYLE: Record<DocumentStatus, string> = {
  READY: "bg-emerald-50 text-emerald-700",
  PROCESSING: "bg-amber-50 text-amber-700",
  UPLOADED: "bg-slate-100 text-slate-600",
  FAILED: "bg-rose-50 text-rose-700",
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function WorkspaceShell({
  slug,
  workspaceName,
  currentUserId,
  role,
  canUpload,
  canManage,
  canRename,
  canDeleteWorkspace,
  canLeave,
  canViewAudit,
  initialDocuments,
  initialConversations,
  initialMembers,
  initialInvites,
  initialAuditEvents,
}: WorkspaceShellProps) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("assistant");
  const [currentName, setCurrentName] = useState(workspaceName);
  const [documents, setDocuments] = useState<WorkspaceDocumentItem[]>(initialDocuments);
  const [members, setMembers] = useState<WorkspaceMemberItem[]>(initialMembers);
  const [invites, setInvites] = useState<WorkspaceInviteItem[]>(initialInvites);
  const [auditEvents, setAuditEvents] = useState<AuditEventItem[]>(initialAuditEvents);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);
  const [docFeedback, setDocFeedback] = useState<string | null>(null);

  // Member invite & confirm state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"ADMIN" | "MEMBER" | "VIEWER">("MEMBER");
  const [memberMessage, setMemberMessage] = useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);
  const [inviting, setInviting] = useState(false);
  const [creatingLink, setCreatingLink] = useState(false);
  const [generatedInviteUrl, setGeneratedInviteUrl] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [confirmRemoveMemberId, setConfirmRemoveMemberId] = useState<string | null>(null);

  // Workspace settings state (rename / leave / delete)
  const [renameInput, setRenameInput] = useState(workspaceName);
  const [renaming, setRenaming] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingWorkspace, setDeletingWorkspace] = useState(false);

  const readyDocs = documents.filter((doc) => doc.status === "READY" && doc.chunkCount > 0);
  const totalChunks = readyDocs.reduce((sum, doc) => sum + doc.chunkCount, 0);
  const totalEmbedded = readyDocs.reduce((sum, doc) => sum + doc.embeddedChunks, 0);

  async function refreshDocuments() {
    const response = await fetch(`/api/workspaces/${slug}/documents`);
    if (!response.ok) return;
    const data = await response.json();
    setDocuments(
      data.documents.map(
        (doc: {
          id: string;
          title: string;
          mimeType: string;
          sizeBytes: number;
          status: DocumentStatus;
          createdAt: string;
          uploadedById: string;
          uploadedBy: { name: string | null; email: string };
          _count: { chunks: number };
          embeddedChunks: number;
        }) => ({
          id: doc.id,
          title: doc.title,
          mimeType: doc.mimeType,
          sizeBytes: doc.sizeBytes,
          status: doc.status,
          createdAt: doc.createdAt,
          uploadedById: doc.uploadedById,
          uploaderLabel: doc.uploadedBy.name ?? doc.uploadedBy.email,
          chunkCount: doc._count.chunks,
          embeddedChunks: doc.embeddedChunks,
          canDelete:
            role === "OWNER" ||
            role === "ADMIN" ||
            (role === "MEMBER" && doc.uploadedById === currentUserId),
        }),
      ),
    );
  }

  async function refreshAudit() {
    if (!canViewAudit) return;
    const response = await fetch(`/api/workspaces/${slug}/audit`);
    if (!response.ok) return;
    const data = await response.json();
    setAuditEvents(
      data.events.map(
        (ev: {
          id: string;
          action: string;
          entityType: string;
          entityId: string | null;
          metadata: Record<string, unknown> | null;
          createdAt: string;
          actor: { name: string | null; email: string } | null;
        }) => ({
          id: ev.id,
          action: ev.action,
          entityType: ev.entityType,
          entityId: ev.entityId,
          metadata: ev.metadata,
          createdAt: ev.createdAt,
          actorLabel: ev.actor?.name ?? ev.actor?.email ?? "System",
        }),
      ),
    );
  }

  async function handleDeleteDocument(docId: string, title: string) {
    setBusyDocId(docId);
    setDocFeedback(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}/documents/${docId}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to delete document.");
      setDocuments((prev) => prev.filter((item) => item.id !== docId));
      setDocFeedback(`Deleted "${title}".`);
      router.refresh();
    } catch (caught) {
      setDocFeedback(caught instanceof Error ? caught.message : "Failed to delete document.");
    } finally {
      setBusyDocId(null);
      setConfirmDeleteDocId(null);
    }
  }

  async function handleReindexDocument(docId: string, title: string) {
    setBusyDocId(docId);
    setDocFeedback(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}/documents/${docId}/reindex`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Re-indexing failed.");
      await refreshDocuments();
      setDocFeedback(
        data.summary?.embedded
          ? `Indexed ${data.summary.embedded} vector chunk(s) for "${title}".`
          : data.message ?? `Re-index completed for "${title}".`,
      );
      router.refresh();
    } catch (caught) {
      setDocFeedback(caught instanceof Error ? caught.message : "Re-indexing failed.");
    } finally {
      setBusyDocId(null);
      setConfirmDeleteDocId(null);
    }
  }

  async function handleInviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviting(true);
    setMemberMessage(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not add member.");
      setMembers((prev) => [...prev, data.member]);
      setInviteEmail("");
      setMemberMessage({
        tone: "success",
        text: `Added ${data.member.user.email} as ${data.member.role.toLowerCase()}.`,
      });
      await refreshAudit();
    } catch (caught) {
      setMemberMessage({
        tone: "error",
        text: caught instanceof Error ? caught.message : "Could not add member.",
      });
    } finally {
      setInviting(false);
    }
  }

  async function handleCreateInviteLink() {
    const trimmed = inviteEmail.trim();
    if (!trimmed) {
      setMemberMessage({ tone: "error", text: "Enter an email address first to generate an invite link." });
      return;
    }
    setCreatingLink(true);
    setMemberMessage(null);
    setGeneratedInviteUrl(null);
    setCopiedInvite(false);
    try {
      const response = await fetch(`/api/workspaces/${slug}/invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed, role: inviteRole }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not create invite link.");
      const fullUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}${data.invitePath}`
          : data.invitePath;
      setGeneratedInviteUrl(fullUrl);
      setInvites((prev) => [
        data.invite,
        ...prev.filter((item) => item.email.toLowerCase() !== data.invite.email.toLowerCase()),
      ]);
      setInviteEmail("");
      setMemberMessage({
        tone: "success",
        text: `Generated a 7-day invite link for ${data.invite.email}.`,
      });
      await refreshAudit();
    } catch (caught) {
      setMemberMessage({
        tone: "error",
        text: caught instanceof Error ? caught.message : "Could not create invite link.",
      });
    } finally {
      setCreatingLink(false);
    }
  }

  async function handleRevokeInvite(inviteId: string, email: string) {
    setMemberMessage(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}/invites/${inviteId}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not revoke invite.");
      setInvites((prev) => prev.filter((item) => item.id !== inviteId));
      setMemberMessage({ tone: "success", text: `Revoked pending invite for ${email}.` });
      await refreshAudit();
    } catch (caught) {
      setMemberMessage({
        tone: "error",
        text: caught instanceof Error ? caught.message : "Could not revoke invite.",
      });
    }
  }

  async function copyInviteLink() {
    if (!generatedInviteUrl) return;
    try {
      await navigator.clipboard.writeText(generatedInviteUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      // Ignore clipboard API failure
    }
  }

  async function handleRoleChange(memberId: string, nextRole: "ADMIN" | "MEMBER" | "VIEWER") {
    setMemberMessage(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to update role.");
      setMembers((prev) => prev.map((m) => (m.id === memberId ? data.member : m)));
      setMemberMessage({
        tone: "success",
        text: `Updated ${data.member.user.email} to ${nextRole.toLowerCase()}.`,
      });
      await refreshAudit();
    } catch (caught) {
      setMemberMessage({
        tone: "error",
        text: caught instanceof Error ? caught.message : "Failed to update role.",
      });
    }
  }

  async function handleRemoveMember(memberId: string, email: string) {
    setMemberMessage(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}/members/${memberId}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to remove member.");
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      setMemberMessage({ tone: "success", text: `Removed ${email} from workspace.` });
      await refreshAudit();
    } catch (caught) {
      setMemberMessage({
        tone: "error",
        text: caught instanceof Error ? caught.message : "Failed to remove member.",
      });
    } finally {
      setConfirmRemoveMemberId(null);
    }
  }

  async function handleRenameWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = renameInput.trim();
    if (trimmed.length < 2 || trimmed === currentName) return;
    setRenaming(true);
    setSettingsMessage(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not rename workspace.");
      setCurrentName(data.workspace.name);
      setRenameInput(data.workspace.name);
      setSettingsMessage({ tone: "success", text: `Workspace renamed to "${data.workspace.name}".` });
      await refreshAudit();
      router.refresh();
    } catch (caught) {
      setSettingsMessage({
        tone: "error",
        text: caught instanceof Error ? caught.message : "Could not rename workspace.",
      });
    } finally {
      setRenaming(false);
    }
  }

  async function handleLeaveWorkspace() {
    setLeaving(true);
    setSettingsMessage(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}/leave`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not leave workspace.");
      router.push("/app");
      router.refresh();
    } catch (caught) {
      setSettingsMessage({
        tone: "error",
        text: caught instanceof Error ? caught.message : "Could not leave workspace.",
      });
      setLeaving(false);
      setConfirmLeave(false);
    }
  }

  async function handleDeleteWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (deleteConfirmText.trim() !== currentName) return;
    setDeletingWorkspace(true);
    setSettingsMessage(null);
    try {
      const response = await fetch(`/api/workspaces/${slug}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not delete workspace.");
      router.push("/app");
      router.refresh();
    } catch (caught) {
      setSettingsMessage({
        tone: "error",
        text: caught instanceof Error ? caught.message : "Could not delete workspace.",
      });
      setDeletingWorkspace(false);
    }
  }

  return (
    <div className="mt-5">
      {/* Workspace header & summary metrics */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">
            Workspace
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
            {currentName}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {readyDocs.length} ready source{readyDocs.length === 1 ? "" : "s"} · {totalEmbedded}/
            {totalChunks} semantic vectors indexed · {members.length} member
            {members.length === 1 ? "" : "s"}
          </p>
        </div>

        {/* Tab switcher */}
        <nav
          aria-label="Workspace sections"
          className="inline-flex w-fit rounded-xl border border-slate-200 bg-white p-1 shadow-xs"
        >
          {(
            [
              ["assistant", "Assistant"],
              ["sources", `Sources (${documents.length})`],
              ["team", canViewAudit ? "Team & Audit" : `Team (${members.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                if (key === "team" && canViewAudit) void refreshAudit();
              }}
              className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                tab === key
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab 1: Knowledge Assistant (kept mounted to preserve active conversation & list across tabs) */}
      <div className={tab === "assistant" ? "mt-6" : "hidden"} hidden={tab !== "assistant"}>
        <KnowledgeChat
          slug={slug}
          hasSources={readyDocs.length > 0}
          availableDocuments={readyDocs.map((doc) => ({ id: doc.id, title: doc.title }))}
          initialConversations={initialConversations}
        />
      </div>

      {/* Tab 2: Sources Manager */}
      {tab === "sources" && (
        <div className="mt-6 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-900">Add knowledge source</h2>
            <p className="mt-1 text-sm text-slate-500">
              Uploaded files are chunked and embedded into this workspace&apos;s isolated pgvector
              index.
            </p>
            <div className="mt-4">
              <DocumentUpload slug={slug} canUpload={canUpload} onUploaded={refreshDocuments} />
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="font-bold text-slate-900">Workspace documents</h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  Only <strong>ready</strong> documents are queried by the assistant.
                </p>
              </div>
              {docFeedback && (
                <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">
                  {docFeedback}
                </span>
              )}
            </div>

            {documents.length ? (
              <ul className="divide-y divide-slate-100">
                {documents.map((doc) => {
                  const needsReindex =
                    doc.status === "READY" &&
                    doc.chunkCount > 0 &&
                    doc.embeddedChunks < doc.chunkCount;
                  const isBusy = busyDocId === doc.id;
                  return (
                    <li
                      key={doc.id}
                      className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-xs font-bold uppercase text-indigo-700">
                          {doc.title.toLowerCase().endsWith(".pdf")
                            ? "PDF"
                            : doc.title.toLowerCase().endsWith(".docx")
                              ? "DOCX"
                              : "TXT"}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{doc.title}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {formatBytes(doc.sizeBytes)} · {doc.chunkCount} chunks (
                            {doc.embeddedChunks}/{doc.chunkCount} vectors) · uploaded by{" "}
                            {doc.uploaderLabel}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[doc.status]}`}
                        >
                          {doc.status.toLowerCase()}
                        </span>

                        <a
                          href={`/api/workspaces/${slug}/documents/${doc.id}/download?inline=1`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                        >
                          Preview
                        </a>

                        <a
                          href={`/api/workspaces/${slug}/documents/${doc.id}/download`}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                        >
                          Download
                        </a>

                        {needsReindex && canUpload && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReindexDocument(doc.id, doc.title)}
                            className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                          >
                            {isBusy ? "Indexing…" : "Re-index vectors"}
                          </button>
                        )}

                        {doc.canDelete &&
                          (confirmDeleteDocId === doc.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteDocument(doc.id, doc.title)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
                              >
                                {isBusy ? "Deleting…" : "Confirm delete"}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteDocId(null)}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteDocId(doc.id)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                            >
                              Delete
                            </button>
                          ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="px-6 py-14 text-center">
                <p className="text-base font-semibold text-slate-900">No sources yet</p>
                <p className="mt-1.5 text-sm text-slate-500">
                  Upload a PDF, DOCX, Markdown, or TXT file, or import a public URL above to make
                  this workspace answerable.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 3: Team RBAC & Audit Log */}
      {tab === "team" && (
        <div className="mt-6 space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-900">Workspace members & RBAC</h2>
            <p className="mt-1 text-sm text-slate-500">
              Roles control access: <strong>Owner/Admin</strong> manage members & audit logs,{" "}
              <strong>Member</strong> uploads sources, and <strong>Viewer</strong> queries read-only.
            </p>

            {canManage && (
              <div className="mt-5 space-y-3">
                <form
                  onSubmit={handleInviteMember}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-end"
                >
                  <label className="flex-1 text-xs font-semibold text-slate-700">
                    Teammate email
                    <input
                      required
                      type="email"
                      value={inviteEmail}
                      onChange={(event) => setInviteEmail(event.target.value)}
                      placeholder="teammate@company.com"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none ring-indigo-200 focus:ring-4"
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-700">
                    Role
                    <select
                      value={inviteRole}
                      onChange={(event) =>
                        setInviteRole(event.target.value as "ADMIN" | "MEMBER" | "VIEWER")
                      }
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    >
                      {role === "OWNER" && <option value="ADMIN">Admin</option>}
                      <option value="MEMBER">Member</option>
                      <option value="VIEWER">Viewer</option>
                    </select>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      disabled={inviting || creatingLink}
                      className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                    >
                      {inviting ? "Adding…" : "Add existing"}
                    </button>
                    <button
                      type="button"
                      disabled={inviting || creatingLink}
                      onClick={handleCreateInviteLink}
                      className="rounded-lg border border-indigo-200 bg-white px-3.5 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-50 disabled:opacity-60"
                    >
                      {creatingLink ? "Creating…" : "Create invite link"}
                    </button>
                  </div>
                </form>

                {generatedInviteUrl && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 text-xs">
                    <p className="font-semibold text-indigo-900">
                      One-time 7-day invite link (copy and share securely):
                    </p>
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <input
                        readOnly
                        value={generatedInviteUrl}
                        className="flex-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700"
                      />
                      <button
                        type="button"
                        onClick={copyInviteLink}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
                      >
                        {copiedInvite ? "Copied ✓" : "Copy link"}
                      </button>
                    </div>
                  </div>
                )}

                {invites.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Pending invite links ({invites.length})
                    </p>
                    <ul className="mt-2.5 divide-y divide-slate-100">
                      {invites.map((inv) => (
                        <li
                          key={inv.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-slate-800">{inv.email}</span>
                            <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 capitalize text-slate-600">
                              {inv.role.toLowerCase()}
                            </span>
                            <span className="ml-2 text-slate-400">
                              expires {new Date(inv.expiresAt).toLocaleDateString()}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRevokeInvite(inv.id, inv.email)}
                            className="rounded-md border border-slate-200 px-2 py-1 font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                          >
                            Revoke
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {memberMessage && (
              <p
                role={memberMessage.tone === "error" ? "alert" : "status"}
                className={`mt-4 rounded-xl px-3.5 py-2.5 text-sm ${
                  memberMessage.tone === "error"
                    ? "bg-rose-50 text-rose-700"
                    : "bg-emerald-50 text-emerald-800"
                }`}
              >
                {memberMessage.text}
              </p>
            )}

            <ul className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {members.map((member) => {
                const isSelf = member.user.id === currentUserId;
                const editable =
                  canManage &&
                  !isSelf &&
                  member.role !== "OWNER" &&
                  (role === "OWNER" || member.role !== "ADMIN");
                return (
                  <li
                    key={member.id}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {member.user.name || member.user.email}{" "}
                        {isSelf && (
                          <span className="ml-1 text-xs font-normal text-slate-400">(you)</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">{member.user.email}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      {editable ? (
                        <>
                          <select
                            aria-label={`Role for ${member.user.email}`}
                            value={member.role}
                            onChange={(event) =>
                              handleRoleChange(
                                member.id,
                                event.target.value as "ADMIN" | "MEMBER" | "VIEWER",
                              )
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                          >
                            {role === "OWNER" && <option value="ADMIN">Admin</option>}
                            <option value="MEMBER">Member</option>
                            <option value="VIEWER">Viewer</option>
                          </select>
                          {confirmRemoveMemberId === member.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(member.id, member.user.email)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                              >
                                Confirm remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveMemberId(null)}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveMemberId(member.id)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                            >
                              Remove
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-700">
                          {member.role.toLowerCase()}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Workspace settings: Rename, Leave, Delete */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-900">Workspace settings</h2>
            <p className="mt-1 text-sm text-slate-500">
              Manage workspace details and membership lifecycle.
            </p>

            {settingsMessage && (
              <p
                role={settingsMessage.tone === "error" ? "alert" : "status"}
                className={`mt-4 rounded-xl px-3.5 py-2.5 text-sm ${
                  settingsMessage.tone === "error"
                    ? "bg-rose-50 text-rose-700"
                    : "bg-emerald-50 text-emerald-800"
                }`}
              >
                {settingsMessage.text}
              </p>
            )}

            {canRename && (
              <form
                onSubmit={handleRenameWorkspace}
                className="mt-5 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-end"
              >
                <label className="flex-1 text-xs font-semibold text-slate-700">
                  Workspace display name
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={renameInput}
                    onChange={(event) => setRenameInput(event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none ring-indigo-200 focus:ring-4"
                  />
                </label>
                <button
                  disabled={renaming || renameInput.trim().length < 2 || renameInput.trim() === currentName}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {renaming ? "Saving…" : "Save name"}
                </button>
              </form>
            )}

            {canLeave && (
              <div className="mt-5 flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Leave workspace</p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    You will lose access to this workspace&apos;s documents and conversations.
                  </p>
                </div>
                {confirmLeave ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={leaving}
                      onClick={handleLeaveWorkspace}
                      className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {leaving ? "Leaving…" : "Confirm leave"}
                    </button>
                    <button
                      type="button"
                      disabled={leaving}
                      onClick={() => setConfirmLeave(false)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(true)}
                    className="w-fit rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-50"
                  >
                    Leave workspace
                  </button>
                )}
              </div>
            )}

            {canDeleteWorkspace && (
              <form
                onSubmit={handleDeleteWorkspace}
                className="mt-5 rounded-xl border border-rose-200 bg-rose-50/40 p-4"
              >
                <p className="text-sm font-bold text-rose-900">Danger zone · Delete workspace</p>
                <p className="mt-1 text-xs leading-5 text-rose-800">
                  Permanently deletes <strong>{currentName}</strong>, all uploaded files, vector
                  chunks, conversations, and audit logs. Type{" "}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-rose-900">
                    {currentName}
                  </code>{" "}
                  to confirm.
                </p>
                <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    value={deleteConfirmText}
                    onChange={(event) => setDeleteConfirmText(event.target.value)}
                    placeholder={`Type "${currentName}" to confirm`}
                    className="flex-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none ring-rose-200 focus:ring-4"
                  />
                  <button
                    disabled={deletingWorkspace || deleteConfirmText.trim() !== currentName}
                    className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {deletingWorkspace ? "Deleting…" : "Delete workspace"}
                  </button>
                </div>
              </form>
            )}
          </section>

          {canViewAudit && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Audit trail</h2>
                  <p className="mt-0.5 text-sm text-slate-500">
                    Recent security, document, and query events in this workspace.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshAudit()}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Refresh
                </button>
              </div>

              {auditEvents.length ? (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2.5 pr-4 font-semibold">Action</th>
                        <th className="py-2.5 pr-4 font-semibold">Actor</th>
                        <th className="py-2.5 pr-4 font-semibold">Details</th>
                        <th className="py-2.5 font-semibold">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {auditEvents.map((ev) => (
                        <tr key={ev.id}>
                          <td className="py-2.5 pr-4 font-mono font-semibold text-indigo-700">
                            {ev.action}
                          </td>
                          <td className="py-2.5 pr-4">{ev.actorLabel}</td>
                          <td className="max-w-xs truncate py-2.5 pr-4 text-slate-500">
                            {ev.metadata ? JSON.stringify(ev.metadata) : ev.entityType}
                          </td>
                          <td className="whitespace-nowrap py-2.5 text-slate-500">
                            {new Date(ev.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-500">No audit events recorded yet.</p>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
