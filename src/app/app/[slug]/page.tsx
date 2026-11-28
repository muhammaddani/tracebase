import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SignOutButton } from "@/components/sign-out-button";
import { WorkspaceShell } from "@/components/workspace-shell";
import {
  canDeleteDocument,
  canDeleteWorkspace,
  canLeaveWorkspace,
  canManageWorkspace,
  canRenameWorkspace,
  canUploadDocuments,
  canViewAuditLogs,
} from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getDocumentEmbeddingCounts } from "@/lib/vector-store";
import { getWorkspaceAccessDetailed } from "@/lib/workspace-access";

export const instant = false;

export default async function WorkspacePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await getWorkspaceAccessDetailed(slug);
  if (result.status === "unauthenticated") redirect("/login");
  if (result.status === "not_found") notFound();

  const { access } = result;
  const allowAudit = canViewAuditLogs(access.role);
  const allowManage = canManageWorkspace(access.role);

  const [documents, conversations, members, auditEvents, invites] = await Promise.all([
    prisma.document.findMany({
      where: { workspaceId: access.workspace.id },
      include: {
        uploadedBy: { select: { name: true, email: true } },
        _count: { select: { chunks: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.conversation.findMany({
      where: { workspaceId: access.workspace.id, userId: access.userId },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        _count: { select: { messages: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 30,
    }),
    prisma.membership.findMany({
      where: { workspaceId: access.workspace.id },
      select: {
        id: true,
        role: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    allowAudit
      ? prisma.auditEvent.findMany({
          where: { workspaceId: access.workspace.id },
          select: {
            id: true,
            action: true,
            entityType: true,
            entityId: true,
            metadata: true,
            createdAt: true,
            actor: { select: { name: true, email: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        })
      : Promise.resolve([]),
    allowManage
      ? prisma.workspaceInvite.findMany({
          where: {
            workspaceId: access.workspace.id,
            acceptedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: {
            id: true,
            email: true,
            role: true,
            expiresAt: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
  ]);

  const embeddingCounts = await getDocumentEmbeddingCounts(documents.map((doc) => doc.id));

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8">
        <Link href="/app" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
            T
          </span>
          Tracebase
        </Link>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold capitalize text-indigo-700">
            {access.role.toLowerCase()}
          </span>
          <SignOutButton />
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <Link href="/app" className="text-sm font-semibold text-indigo-600 hover:text-indigo-700">
          ← All workspaces
        </Link>

        <WorkspaceShell
          slug={slug}
          workspaceName={access.workspace.name}
          currentUserId={access.userId}
          role={access.role}
          canUpload={canUploadDocuments(access.role)}
          canManage={canManageWorkspace(access.role)}
          canRename={canRenameWorkspace(access.role)}
          canDeleteWorkspace={canDeleteWorkspace(access.role)}
          canLeave={canLeaveWorkspace(access.role)}
          canViewAudit={allowAudit}
          initialDocuments={documents.map((doc) => ({
            id: doc.id,
            title: doc.title,
            mimeType: doc.mimeType,
            sizeBytes: doc.sizeBytes,
            status: doc.status,
            createdAt: doc.createdAt.toISOString(),
            uploadedById: doc.uploadedById,
            uploaderLabel: doc.uploadedBy.name ?? doc.uploadedBy.email,
            chunkCount: doc._count.chunks,
            embeddedChunks: embeddingCounts.get(doc.id) ?? 0,
            canDelete: canDeleteDocument(access.role, doc.uploadedById === access.userId),
          }))}
          initialConversations={conversations.map((conv) => ({
            id: conv.id,
            title: conv.title,
            updatedAt: conv.updatedAt.toISOString(),
            messageCount: conv._count.messages,
          }))}
          initialMembers={members.map((m) => ({
            id: m.id,
            role: m.role,
            createdAt: m.createdAt.toISOString(),
            user: m.user,
          }))}
          initialInvites={invites.map((inv) => ({
            id: inv.id,
            email: inv.email,
            role: inv.role,
            expiresAt: inv.expiresAt.toISOString(),
            createdAt: inv.createdAt.toISOString(),
          }))}
          initialAuditEvents={auditEvents.map((ev) => ({
            id: ev.id,
            action: ev.action,
            entityType: ev.entityType,
            entityId: ev.entityId,
            metadata:
              ev.metadata && typeof ev.metadata === "object" && !Array.isArray(ev.metadata)
                ? (ev.metadata as Record<string, unknown>)
                : null,
            createdAt: ev.createdAt.toISOString(),
            actorLabel: ev.actor?.name ?? ev.actor?.email ?? "System",
          }))}
        />
      </div>
    </main>
  );
}
