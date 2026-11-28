import { NextResponse } from "next/server";
import { canManageWorkspace } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export async function DELETE(
  _: Request,
  { params }: { params: Promise<{ slug: string; inviteId: string }> },
) {
  const { slug, inviteId } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  if (!canManageWorkspace(access.role)) {
    return NextResponse.json(
      { error: "Only workspace admins can revoke invites." },
      { status: 403 },
    );
  }

  const invite = await prisma.workspaceInvite.findFirst({
    where: { id: inviteId, workspaceId: access.workspace.id, acceptedAt: null },
    select: { id: true, email: true, role: true },
  });
  if (!invite) {
    return NextResponse.json({ error: "Invite not found." }, { status: 404 });
  }

  await prisma.$transaction(async (tx) => {
    await tx.workspaceInvite.delete({ where: { id: invite.id } });
    await tx.auditEvent.create({
      data: {
        workspaceId: access.workspace.id,
        actorId: access.userId,
        action: "member.invite_revoked",
        entityType: "workspace_invite",
        entityId: invite.id,
        metadata: { email: invite.email, role: invite.role },
      },
    });
  });

  return NextResponse.json({ ok: true, revokedId: invite.id });
}
