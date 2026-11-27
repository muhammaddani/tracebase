import { NextResponse } from "next/server";
import { canLeaveWorkspace } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export async function POST(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  if (!canLeaveWorkspace(access.role)) {
    return NextResponse.json(
      { error: "Workspace owners cannot leave. Delete the workspace instead." },
      { status: 400 },
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.membership.delete({
      where: {
        userId_workspaceId: {
          userId: access.userId,
          workspaceId: access.workspace.id,
        },
      },
    });
    await tx.auditEvent.create({
      data: {
        workspaceId: access.workspace.id,
        actorId: access.userId,
        action: "member.left",
        entityType: "membership",
        metadata: { email: access.email, previousRole: access.role },
      },
    });
  });

  return NextResponse.json({ ok: true });
}
