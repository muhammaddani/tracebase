import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { documentStorage } from "@/lib/storage";
import { requireWorkspaceAccess } from "@/lib/workspace-access";

const SAFE_INLINE_TYPES = new Set(["application/pdf", "text/plain", "text/markdown"]);

function contentDisposition(filename: string, inline: boolean) {
  const asciiFallback = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") || "document";
  const encoded = encodeURIComponent(filename);
  const mode = inline ? "inline" : "attachment";
  return `${mode}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; id: string }> },
) {
  const { slug, id } = await params;
  const auth = await requireWorkspaceAccess(slug);
  if (!auth.ok) return auth.response;
  const { access } = auth;

  const document = await prisma.document.findFirst({
    where: { id, workspaceId: access.workspace.id },
    select: { id: true, title: true, sourceUrl: true, mimeType: true },
  });

  if (!document || !document.sourceUrl) {
    return NextResponse.json({ error: "Document file not found." }, { status: 404 });
  }

  const buffer = await documentStorage.read(access.workspace.id, document.sourceUrl);
  if (!buffer) {
    return NextResponse.json({ error: "Document file is missing on storage." }, { status: 404 });
  }

  const url = new URL(request.url);
  const wantsInline = url.searchParams.get("inline") === "1";
  const normalizedMime = SAFE_INLINE_TYPES.has(document.mimeType)
    ? document.mimeType
    : "application/octet-stream";
  const serveInline = wantsInline && SAFE_INLINE_TYPES.has(normalizedMime);
  const responseMime =
    serveInline && normalizedMime === "text/markdown"
      ? "text/plain; charset=utf-8"
      : normalizedMime === "text/plain"
        ? "text/plain; charset=utf-8"
        : normalizedMime;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": responseMime,
      "Content-Disposition": contentDisposition(document.title, serveInline),
      "Content-Length": String(buffer.byteLength),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
