import { NextResponse } from "next/server";
import { canDeleteDocument } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { documentStorage } from "@/lib/storage";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export async function DELETE(
  _: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  const document = await prisma.document.findFirst({
    where: { id, workspaceId: access.workspace.id },
    select: { id: true, title: true, sourceUrl: true, uploadedById: true },
  });

  if (!document) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  if (!canDeleteDocument(access.role, document.uploadedById === access.userId)) {
    return NextResponse.json(
      { error: "You do not have permission to delete this document." },
      { status: 403 },
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.document.delete({ where: { id: document.id } });
    await tx.auditEvent.create({
      data: {
        workspaceId: access.workspace.id,
        actorId: access.userId,
        action: "document.deleted",
        entityType: "document",
        entityId: document.id,
        metadata: { title: document.title },
      },
    });
  });

  if (document.sourceUrl) {
    await documentStorage.deleteFile(access.workspace.id, document.sourceUrl);
  }

  return NextResponse.json({ ok: true, deletedId: document.id });
}
