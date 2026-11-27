import { NextResponse } from "next/server";
import { canDeleteWorkspace, canRenameWorkspace } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { documentStorage } from "@/lib/storage";
import { workspaceSchema } from "@/lib/validation";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export async function PATCH(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  if (!canRenameWorkspace(access.role)) {
    return NextResponse.json(
      { error: "Only workspace owners and admins can rename this workspace." },
      { status: 403 },
    );
  }

  const parsed = workspaceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Workspace name must be between 2 and 80 characters." },
      { status: 400 },
    );
  }

  const nextName = parsed.data.name;
  if (nextName === access.workspace.name) {
    return NextResponse.json({ workspace: access.workspace });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.update({
      where: { id: access.workspace.id },
      data: { name: nextName },
    });
    await tx.auditEvent.create({
      data: {
        workspaceId: access.workspace.id,
        actorId: access.userId,
        action: "workspace.renamed",
        entityType: "workspace",
        entityId: access.workspace.id,
        metadata: { from: access.workspace.name, to: nextName },
      },
    });
    return workspace;
  });

  return NextResponse.json({ workspace: updated });
}

export async function DELETE(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  if (!canDeleteWorkspace(access.role)) {
    return NextResponse.json(
      { error: "Only the workspace owner can delete this workspace." },
      { status: 403 },
    );
  }

  await prisma.workspace.delete({ where: { id: access.workspace.id } });
  await documentStorage.deleteWorkspace(access.workspace.id);

  return NextResponse.json({ ok: true, deletedId: access.workspace.id });
}
