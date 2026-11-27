import { NextResponse } from "next/server";
import { canViewAuditLogs } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;
  if (!canViewAuditLogs(access.role)) {
    return NextResponse.json({ error: "Only workspace admins can view audit logs." }, { status: 403 });
  }

  const events = await prisma.auditEvent.findMany({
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
  });

  return NextResponse.json({ events });
}
