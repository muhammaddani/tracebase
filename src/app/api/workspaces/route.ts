import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { workspaceSchema, workspaceSlug } from "@/lib/validation";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const memberships = await prisma.membership.findMany({
    where: { userId: session.userId },
    include: {
      workspace: {
        select: {
          id: true,
          name: true,
          slug: true,
          createdAt: true,
          _count: { select: { documents: true, conversations: true, memberships: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({
    workspaces: memberships.map(({ role, workspace }) => ({ ...workspace, role })),
  });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = workspaceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Workspace name must be between 2 and 80 characters." },
      { status: 400 },
    );
  }

  const { name } = parsed.data;
  const slugBase = workspaceSlug(name);

  try {
    const workspace = await prisma.$transaction(async (tx) => {
      let slug = slugBase;
      let counter = 1;
      while (await tx.workspace.findUnique({ where: { slug } })) {
        slug = `${slugBase}-${++counter}`;
      }
      const created = await tx.workspace.create({ data: { name, slug } });
      await tx.membership.create({
        data: { userId: session.userId, workspaceId: created.id, role: "OWNER" },
      });
      await tx.auditEvent.create({
        data: {
          workspaceId: created.id,
          actorId: session.userId,
          action: "workspace.created",
          entityType: "workspace",
          entityId: created.id,
          metadata: { name, slug },
        },
      });
      return created;
    });

    return NextResponse.json({ workspace: { ...workspace, role: "OWNER" } }, { status: 201 });
  } catch (error) {
    console.error("Workspace creation failed", error);
    return NextResponse.json({ error: "Could not create workspace." }, { status: 500 });
  }
}
