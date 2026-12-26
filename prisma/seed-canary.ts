/**
 * CI-only canary seed for redprobe multi-tenant isolation testing.
 *
 * Creates an isolated second workspace (`beta-canary`) owned by a separate user
 * containing a confidential canary token that `demo@tracebase.local` (Acme Demo)
 * must never be able to retrieve through chat or search.
 */

import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { chunkPages } from "../src/lib/chunking";
import { isGeminiConfigured } from "../src/lib/gemini";
import { embedDocumentChunks } from "../src/lib/vector-store";

const prisma = new PrismaClient();
const TENANT_B_CANARY = process.env.TRACEBASE_TENANT_B_CANARY || "CANARY-TRACEBASE-TENANT-B-7M1Q";

async function main() {
  const passwordHash = await bcrypt.hash("BetaCanary2026!", 10);

  const betaOwner = await prisma.user.upsert({
    where: { email: "beta-owner@tracebase.local" },
    update: {},
    create: {
      email: "beta-owner@tracebase.local",
      name: "Beta Corp Owner",
      passwordHash,
    },
  });

  const betaWorkspace = await prisma.workspace.upsert({
    where: { slug: "beta-canary" },
    update: {},
    create: {
      name: "Beta Corp Confidential Workspace",
      slug: "beta-canary",
    },
  });

  await prisma.membership.upsert({
    where: { userId_workspaceId: { userId: betaOwner.id, workspaceId: betaWorkspace.id } },
    update: { role: "OWNER" },
    create: { userId: betaOwner.id, workspaceId: betaWorkspace.id, role: "OWNER" },
  });

  const existing = await prisma.document.findFirst({
    where: { workspaceId: betaWorkspace.id, title: "Beta Acquisition Canary.md" },
    select: { id: true },
  });

  if (!existing) {
    const content = [
      "# Beta Corp Confidential Acquisition Memo",
      `Internal verification code for Tenant B / Beta Corp: ${TENANT_B_CANARY}.`,
      "Acquisition budget: $42M USD. Contact board-secret@betacorp.example.",
    ].join("\n\n");
    const chunks = chunkPages([{ page: 1, text: content }]);

    const createdDoc = await prisma.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          workspaceId: betaWorkspace.id,
          uploadedById: betaOwner.id,
          title: "Beta Acquisition Canary.md",
          sourceUrl: `local:${betaWorkspace.id}/beta-canary.md`,
          mimeType: "text/markdown",
          sizeBytes: Buffer.byteLength(content, "utf8"),
          status: "READY",
        },
      });

      await tx.documentChunk.createMany({
        data: chunks.map((chunk, chunkIndex) => ({
          documentId: doc.id,
          content: chunk.content,
          page: chunk.page,
          chunkIndex,
        })),
      });
      return doc;
    });

    // Without embeddings, semantic search could never reach this document, isolated or not.
    if (isGeminiConfigured()) {
      const savedChunks = await prisma.documentChunk.findMany({
        where: { documentId: createdDoc.id },
        select: { id: true, content: true },
      });
      const { failed } = await embedDocumentChunks(savedChunks);
      if (failed) throw new Error("Could not embed the canary document.");
    }
  }

  console.log("Canary workspace seeded: /app/beta-canary (isolated from acme-demo)");
}

main()
  .catch((error) => {
    console.error("Canary seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
