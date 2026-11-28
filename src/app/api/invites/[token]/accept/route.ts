import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { hashInviteToken } from "@/lib/invites";
import { prisma } from "@/lib/prisma";

export async function POST(
  _: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in first to accept this invite." }, { status: 401 });
  }

  const { token } = await params;
  const tokenHash = hashInviteToken(token);

  const invite = await prisma.workspaceInvite.findUnique({
    where: { tokenHash },
    include: { workspace: { select: { id: true, name: true, slug: true } } },
  });

  if (!invite) {
    return NextResponse.json({ error: "Invite link is invalid or has been revoked." }, { status: 404 });
  }
  if (invite.acceptedAt) {
    return NextResponse.json({ error: "This invite link has already been used." }, { status: 410 });
  }
  if (invite.expiresAt <= new Date()) {
    return NextResponse.json({ error: "This invite link has expired." }, { status: 410 });
  }
  if (session.email.toLowerCase() !== invite.email.toLowerCase()) {
    return NextResponse.json(
      {
        error: `This invite was sent to ${invite.email}. Sign in with that email address to accept it.`,
      },
      { status: 403 },
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.membership.upsert({
      where: {
        userId_workspaceId: {
          userId: session.userId,
          workspaceId: invite.workspaceId,
        },
      },
      update: {},
      create: {
        userId: session.userId,
        workspaceId: invite.workspaceId,
        role: invite.role,
      },
    });

    await tx.workspaceInvite.update({
      where: { id: invite.id },
      data: { acceptedAt: new Date() },
    });

    await tx.auditEvent.create({
      data: {
        workspaceId: invite.workspaceId,
        actorId: session.userId,
        action: "member.invite_accepted",
        entityType: "membership",
        metadata: { email: session.email, role: invite.role },
      },
    });
  });

  return NextResponse.json({
    ok: true,
    workspace: invite.workspace,
    role: invite.role,
  });
}
