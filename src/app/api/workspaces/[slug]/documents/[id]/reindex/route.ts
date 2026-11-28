import { NextResponse } from "next/server";
import { isGeminiConfigured } from "@/lib/gemini";
import { canUploadDocuments } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { embedDocumentChunks } from "@/lib/vector-store";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export const maxDuration = 60;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;
  if (!canUploadDocuments(access.role)) {
    return NextResponse.json({ error: "Your workspace role cannot re-index documents." }, { status: 403 });
  }
  if (!isGeminiConfigured()) {
    return NextResponse.json({ error: "Gemini API key is not configured on this server." }, { status: 503 });
  }

  const document = await prisma.document.findFirst({
    where: { id, workspaceId: access.workspace.id },
    select: { id: true, title: true, status: true },
  });
  if (!document) return NextResponse.json({ error: "Document not found." }, { status: 404 });

  const url = new URL(request.url);
  const force = url.searchParams.get("force") === "true";

  const chunks = force
    ? await prisma.documentChunk.findMany({
        where: { documentId: document.id },
        select: { id: true, content: true },
        orderBy: { chunkIndex: "asc" },
      })
    : await prisma.$queryRawUnsafe<{ id: string; content: string }[]>(
        `SELECT id, content FROM "DocumentChunk" WHERE "documentId" = $1 AND embedding IS NULL ORDER BY "chunkIndex" ASC`,
        document.id,
      );

  if (!chunks.length) {
    return NextResponse.json({
      documentId: document.id,
      summary: { attempted: false, embedded: 0, failed: 0, total: 0 },
      message: "All chunks are already indexed.",
    });
  }

  const summary = await embedDocumentChunks(chunks);

  await prisma.auditEvent.create({
    data: {
      workspaceId: access.workspace.id,
      actorId: access.userId,
      action: "document.reindexed",
      entityType: "document",
      entityId: document.id,
      metadata: { title: document.title, ...summary },
    },
  });

  return NextResponse.json({ documentId: document.id, summary });
}
