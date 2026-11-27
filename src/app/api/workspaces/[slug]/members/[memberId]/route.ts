import { NextResponse } from "next/server";
import { canAssignRole, canManageWorkspace, canModifyMember } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { updateMemberRoleSchema } from "@/lib/validation";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string; memberId: string }> },
) {
  const { slug, memberId } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;
  if (!canManageWorkspace(access.role)) {
    return NextResponse.json({ error: "Only workspace admins can manage members." }, { status: 403 });
  }

  const parsed = updateMemberRoleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide a valid workspace role." }, { status: 400 });
  }

  const target = await prisma.membership.findFirst({
    where: { id: memberId, workspaceId: access.workspace.id },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  if (!target) return NextResponse.json({ error: "Member not found." }, { status: 404 });
  if (target.userId === access.userId) {
    return NextResponse.json({ error: "You cannot change your own role." }, { status: 400 });
  }
  if (!canModifyMember(access.role, target.role) || !canAssignRole(access.role, parsed.data.role)) {
    return NextResponse.json(
      { error: "You do not have permission to assign this role." },
      { status: 403 },
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const member = await tx.membership.update({
      where: { id: target.id },
      data: { role: parsed.data.role },
      select: {
        id: true,
        role: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true } },
      },
    });
    await tx.auditEvent.create({
      data: {
        workspaceId: access.workspace.id,
        actorId: access.userId,
        action: "member.role_updated",
        entityType: "membership",
        entityId: target.id,
        metadata: { email: target.user.email, from: target.role, to: parsed.data.role },
      },
    });
    return member;
  });

  return NextResponse.json({ member: updated });
}

export async function DELETE(
  _: Request,
  { params }: { params: Promise<{ slug: string; memberId: string }> },
) {
  const { slug, memberId } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;
  if (!canManageWorkspace(access.role)) {
    return NextResponse.json({ error: "Only workspace admins can remove members." }, { status: 403 });
  }

  const target = await prisma.membership.findFirst({
    where: { id: memberId, workspaceId: access.workspace.id },
    include: { user: { select: { id: true, email: true } } },
  });
  if (!target) return NextResponse.json({ error: "Member not found." }, { status: 404 });
  if (target.userId === access.userId) {
    return NextResponse.json({ error: "You cannot remove yourself from the workspace." }, { status: 400 });
  }
  if (!canModifyMember(access.role, target.role)) {
    return NextResponse.json(
      { error: "You do not have permission to remove this member." },
      { status: 403 },
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.membership.delete({ where: { id: target.id } });
    await tx.auditEvent.create({
      data: {
        workspaceId: access.workspace.id,
        actorId: access.userId,
        action: "member.removed",
        entityType: "membership",
        entityId: target.id,
        metadata: { email: target.user.email, previousRole: target.role },
      },
    });
  });

  return NextResponse.json({ ok: true, removedId: target.id });
}
