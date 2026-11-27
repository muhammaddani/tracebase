import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  const conversation = await prisma.conversation.findFirst({
    where: { id, workspaceId: access.workspace.id, userId: access.userId },
    include: {
      messages: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: {
          citations: {
            include: {
              documentChunk: {
                select: {
                  id: true,
                  content: true,
                  page: true,
                  document: { select: { id: true, title: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  return NextResponse.json({
    conversation: {
      id: conversation.id,
      title: conversation.title,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      messages: conversation.messages.map((msg) => ({
        id: msg.id,
        role: msg.role,
        content: msg.content,
        createdAt: msg.createdAt,
        citations: msg.citations.map((cit) => ({
          chunkId: cit.documentChunk.id,
          documentId: cit.documentChunk.document.id,
          title: cit.documentChunk.document.title,
          page: cit.documentChunk.page,
          excerpt: cit.documentChunk.content.slice(0, 420),
        })),
      })),
    },
  });
}

export async function DELETE(
  _: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  const existing = await prisma.conversation.findFirst({
    where: { id, workspaceId: access.workspace.id, userId: access.userId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  await prisma.conversation.delete({ where: { id: existing.id } });
  return NextResponse.json({ ok: true, deletedId: existing.id });
}
