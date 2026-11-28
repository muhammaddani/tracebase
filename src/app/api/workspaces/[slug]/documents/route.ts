import { randomUUID } from "crypto";
import path from "path";
import { NextResponse } from "next/server";
import { chunkPages, type ChunkOutput } from "@/lib/chunking";
import { extractDocxText } from "@/lib/docx";
import { extractPdfPages } from "@/lib/pdf";
import { canUploadDocuments } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { documentStorage } from "@/lib/storage";
import { requireWorkspaceAccess } from "@/lib/workspace-access";
import { embedDocumentChunks, getDocumentEmbeddingCounts } from "@/lib/vector-store";

export const maxDuration = 60;

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const ALLOWED_TYPES = new Set(["text/plain", "text/markdown", "application/pdf", DOCX_MIME]);
const TEXT_EXTENSIONS = new Set([".txt", ".md", ".markdown"]);
const PDF_EXTENSION = ".pdf";
const DOCX_EXTENSION = ".docx";

function safeTitle(name: string) {
  return path.basename(name).replace(/[\x00-\x1f<>:"/\\|?*]/g, "_").slice(0, 180) || "untitled-document";
}

export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  const documents = await prisma.document.findMany({
    where: { workspaceId: access.workspace.id },
    select: {
      id: true,
      title: true,
      mimeType: true,
      sizeBytes: true,
      status: true,
      createdAt: true,
      uploadedById: true,
      uploadedBy: { select: { name: true, email: true } },
      _count: { select: { chunks: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const embeddedCounts = await getDocumentEmbeddingCounts(documents.map((doc) => doc.id));

  return NextResponse.json({
    documents: documents.map((doc) => ({
      ...doc,
      embeddedChunks: embeddedCounts.get(doc.id) ?? 0,
    })),
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;
  if (!canUploadDocuments(access.role)) {
    return NextResponse.json({ error: "Your workspace role cannot upload documents." }, { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a document to upload." }, { status: 400 });
  }

  const extension = path.extname(file.name).toLowerCase();
  const isPdf = extension === PDF_EXTENSION || file.type === "application/pdf";
  const isDocx = extension === DOCX_EXTENSION || file.type === DOCX_MIME;
  const isText = TEXT_EXTENSIONS.has(extension) || file.type.startsWith("text/");

  if (!ALLOWED_TYPES.has(file.type) && !TEXT_EXTENSIONS.has(extension) && !isPdf && !isDocx) {
    return NextResponse.json(
      { error: "Only PDF, DOCX, TXT, and Markdown files are supported." },
      { status: 415 },
    );
  }
  if (!file.size || file.size > MAX_FILE_SIZE) {
    return NextResponse.json({ error: "Documents must be between 1 byte and 10 MB." }, { status: 413 });
  }

  const title = safeTitle(file.name);
  const storedName = `${randomUUID()}${extension || (isPdf ? ".pdf" : isDocx ? ".docx" : ".txt")}`;
  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const storedRef = await documentStorage.save(access.workspace.id, storedName, rawBuffer);

  let chunks: ChunkOutput[] = [];
  let extractionError: string | null = null;

  try {
    if (isPdf) {
      const pages = await extractPdfPages(new Uint8Array(rawBuffer));
      chunks = chunkPages(pages);
      if (!chunks.length) {
        extractionError = "No selectable text found in PDF (scanned/image-only PDFs are not yet supported).";
      }
    } else if (isDocx) {
      const text = extractDocxText(rawBuffer);
      chunks = chunkPages([{ page: null, text }]);
      if (!chunks.length) {
        extractionError = "No readable text found in the uploaded DOCX file.";
      }
    } else if (isText) {
      const text = rawBuffer.toString("utf8");
      chunks = chunkPages([{ page: null, text }]);
      if (!chunks.length) {
        extractionError = "The uploaded text document is empty.";
      }
    }
  } catch (error) {
    console.error("Document extraction failed", error);
    extractionError = "Could not extract text from the uploaded file.";
  }

  const status = chunks.length > 0 ? "READY" : "FAILED";

  const document = await prisma.$transaction(async (tx) => {
    const created = await tx.document.create({
      data: {
        workspaceId: access.workspace.id,
        uploadedById: access.userId,
        title,
        sourceUrl: storedRef,
        mimeType: file.type || (isPdf ? "application/pdf" : isDocx ? DOCX_MIME : "text/plain"),
        sizeBytes: file.size,
        status,
      },
    });
    if (chunks.length) {
      await tx.documentChunk.createMany({
        data: chunks.map((chunk, chunkIndex) => ({
          documentId: created.id,
          content: chunk.content,
          page: chunk.page,
          chunkIndex,
        })),
      });
    }
    await tx.auditEvent.create({
      data: {
        workspaceId: access.workspace.id,
        actorId: access.userId,
        action: "document.uploaded",
        entityType: "document",
        entityId: created.id,
        metadata: {
          title,
          bytes: file.size,
          status,
          chunkCount: chunks.length,
          ...(extractionError ? { error: extractionError } : {}),
        },
      },
    });
    return created;
  });

  let embeddingSummary = { attempted: false, embedded: 0, failed: 0, total: chunks.length };
  if (chunks.length) {
    try {
      const createdChunks = await prisma.documentChunk.findMany({
        where: { documentId: document.id },
        select: { id: true, content: true },
        orderBy: { chunkIndex: "asc" },
      });
      embeddingSummary = await embedDocumentChunks(createdChunks);
    } catch (error) {
      console.error("Embedding generation failed; keyword fallback remains available", error);
    }
  }

  return NextResponse.json(
    {
      document: {
        id: document.id,
        title: document.title,
        status: document.status,
        chunkCount: chunks.length,
        embeddedChunks: embeddingSummary.embedded,
        embeddingsCreated: embeddingSummary.embedded > 0,
        warning: extractionError,
      },
    },
    { status: 201 },
  );
}
