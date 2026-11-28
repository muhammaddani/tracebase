import { NextResponse } from "next/server";
import { generateInviteToken, hashInviteToken, INVITE_TTL_DAYS } from "@/lib/invites";
import { canAssignRole, canManageWorkspace } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { inviteMemberSchema } from "@/lib/validation";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  if (!canManageWorkspace(access.role)) {
    return NextResponse.json({ error: "Only workspace admins can view invites." }, { status: 403 });
  }

  const invites = await prisma.workspaceInvite.findMany({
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
      invitedBy: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ invites });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  if (!canManageWorkspace(access.role)) {
    return NextResponse.json(
      { error: "Only workspace admins can create invite links." },
      { status: 403 },
    );
  }

  const parsed = inviteMemberSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide a valid email and role." }, { status: 400 });
  }

  const { email, role } = parsed.data;
  if (!canAssignRole(access.role, role)) {
    return NextResponse.json(
      { error: "You do not have permission to assign this role." },
      { status: 403 },
    );
  }

  const existingMember = await prisma.membership.findFirst({
    where: { workspaceId: access.workspace.id, user: { email } },
    select: { id: true },
  });
  if (existingMember) {
    return NextResponse.json(
      { error: "This email is already a member of the workspace." },
      { status: 409 },
    );
  }

  const rawToken = generateInviteToken();
  const tokenHash = hashInviteToken(rawToken);
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

  const invite = await prisma.$transaction(async (tx) => {
    await tx.workspaceInvite.deleteMany({
      where: { workspaceId: access.workspace.id, email, acceptedAt: null },
    });

    const created = await tx.workspaceInvite.create({
      data: {
        workspaceId: access.workspace.id,
        email,
        role,
        tokenHash,
        invitedById: access.userId,
        expiresAt,
      },
      select: {
        id: true,
        email: true,
        role: true,
        expiresAt: true,
        createdAt: true,
        invitedBy: { select: { name: true, email: true } },
      },
    });

    await tx.auditEvent.create({
      data: {
        workspaceId: access.workspace.id,
        actorId: access.userId,
        action: "member.invited",
        entityType: "workspace_invite",
        entityId: created.id,
        metadata: { email, role, expiresAt: expiresAt.toISOString() },
      },
    });

    return created;
  });

  return NextResponse.json(
    {
      invite,
      invitePath: `/invite/${rawToken}`,
    },
    { status: 201 },
  );
}
