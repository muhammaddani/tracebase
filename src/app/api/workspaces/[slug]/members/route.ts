import { NextResponse } from "next/server";
import { canAssignRole, canManageWorkspace } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { inviteMemberSchema } from "@/lib/validation";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  const members = await prisma.membership.findMany({
    where: { workspaceId: access.workspace.id },
    select: {
      id: true,
      role: true,
      createdAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return NextResponse.json({ members });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;
  if (!canManageWorkspace(access.role)) {
    return NextResponse.json({ error: "Only workspace admins can add members." }, { status: 403 });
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

  const targetUser = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true },
  });
  if (!targetUser) {
    return NextResponse.json(
      { error: "No registered Tracebase account found with that email." },
      { status: 404 },
    );
  }

  const existing = await prisma.membership.findUnique({
    where: { userId_workspaceId: { userId: targetUser.id, workspaceId: access.workspace.id } },
  });
  if (existing) {
    return NextResponse.json(
      { error: "This user is already a member of the workspace." },
      { status: 409 },
    );
  }

  const membership = await prisma.$transaction(async (tx) => {
    const created = await tx.membership.create({
      data: {
        userId: targetUser.id,
        workspaceId: access.workspace.id,
        role,
      },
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
        action: "member.added",
        entityType: "membership",
        entityId: created.id,
        metadata: { email: targetUser.email, role },
      },
    });
    return created;
  });

  return NextResponse.json({ member: membership }, { status: 201 });
}
