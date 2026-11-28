import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { chunkPages } from "@/lib/chunking";
import { canUploadDocuments } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { documentStorage } from "@/lib/storage";
import { fetchPublicUrlContent } from "@/lib/url-import";
import { importUrlSchema } from "@/lib/validation";
import { embedDocumentChunks } from "@/lib/vector-store";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  if (!canUploadDocuments(access.role)) {
    return NextResponse.json(
      { error: "Your workspace role cannot import documents." },
      { status: 403 },
    );
  }

  const limit = checkRateLimit(`import-url:user:${access.userId}`, {
    limit: 15,
    windowMs: 15 * 60 * 1000,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many URL imports. Please wait before importing more pages." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const parsed = importUrlSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide a valid http:// or https:// URL." }, { status: 400 });
  }

  let fetched: { finalUrl: string; title: string; text: string };
  try {
    fetched = await fetchPublicUrlContent(parsed.data.url);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Could not import URL.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const chunks = chunkPages([{ page: null, text: fetched.text }]);
  if (!chunks.length) {
    return NextResponse.json(
      { error: "No readable text content found at the provided URL." },
      { status: 422 },
    );
  }

  const snapshotText = `Source URL: ${fetched.finalUrl}\n\n${fetched.text}`;
  const buffer = Buffer.from(snapshotText, "utf8");
  const storedName = `${randomUUID()}.md`;
  const sourceRef = await documentStorage.save(access.workspace.id, storedName, buffer);

  const document = await prisma.$transaction(async (tx) => {
    const created = await tx.document.create({
      data: {
        workspaceId: access.workspace.id,
        uploadedById: access.userId,
        title: fetched.title.replace(/[\x00-\x1f<>:"/\\|?*]/g, "_").slice(0, 180),
        sourceUrl: sourceRef,
        mimeType: "text/markdown",
        sizeBytes: buffer.byteLength,
        status: "READY",
      },
    });
    await tx.documentChunk.createMany({
      data: chunks.map((chunk, chunkIndex) => ({
        documentId: created.id,
        content: chunk.content,
        page: chunk.page,
        chunkIndex,
      })),
    });
    await tx.auditEvent.create({
      data: {
        workspaceId: access.workspace.id,
        actorId: access.userId,
        action: "document.imported_url",
        entityType: "document",
        entityId: created.id,
        metadata: {
          title: created.title,
          url: fetched.finalUrl,
          bytes: buffer.byteLength,
          chunkCount: chunks.length,
        },
      },
    });
    return created;
  });

  let embeddingSummary = { attempted: false, embedded: 0, failed: 0, total: chunks.length };
  try {
    const createdChunks = await prisma.documentChunk.findMany({
      where: { documentId: document.id },
      select: { id: true, content: true },
      orderBy: { chunkIndex: "asc" },
    });
    embeddingSummary = await embedDocumentChunks(createdChunks);
  } catch (error) {
    console.error("Embedding generation failed for imported URL", error);
  }

  return NextResponse.json(
    {
      document: {
        id: document.id,
        title: document.title,
        status: document.status,
        chunkCount: chunks.length,
        embeddedChunks: embeddingSummary.embedded,
      },
    },
    { status: 201 },
  );
}
