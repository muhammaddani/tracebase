import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { LocalDocumentStorage } from "../storage";
import { keywordSearch, semanticSearch } from "../vector-store";

const prisma = new PrismaClient();

function unitVector(seedIndex: number, dims = 768): number[] {
  const values = new Array<number>(dims).fill(0);
  values[seedIndex] = 1;
  return values;
}

test("multi-tenant isolation keeps FTS, pgvector, document scoping, and storage strictly separated", async (t) => {
  const suffix = randomUUID().slice(0, 8);
  const emailA = `isolation-a-${suffix}@tracebase.test`;
  const emailB = `isolation-b-${suffix}@tracebase.test`;
  const slugA = `iso-a-${suffix}`;
  const slugB = `iso-b-${suffix}`;

  let workspaceAId = "";
  let workspaceBId = "";
  let userAId = "";
  let userBId = "";

  try {
    const userA = await prisma.user.create({
      data: { email: emailA, name: "Tenant A", passwordHash: "not-used-in-test" },
    });
    const userB = await prisma.user.create({
      data: { email: emailB, name: "Tenant B", passwordHash: "not-used-in-test" },
    });
    userAId = userA.id;
    userBId = userB.id;

    const wsA = await prisma.workspace.create({ data: { name: "Tenant A Corp", slug: slugA } });
    const wsB = await prisma.workspace.create({ data: { name: "Tenant B Corp", slug: slugB } });
    workspaceAId = wsA.id;
    workspaceBId = wsB.id;

    const docA1 = await prisma.document.create({
      data: {
        workspaceId: wsA.id,
        uploadedById: userA.id,
        title: "Alpha Security Policy.md",
        mimeType: "text/markdown",
        sizeBytes: 120,
        status: "READY",
      },
    });
    const docA2 = await prisma.document.create({
      data: {
        workspaceId: wsA.id,
        uploadedById: userA.id,
        title: "Alpha Travel Guide.md",
        mimeType: "text/markdown",
        sizeBytes: 120,
        status: "READY",
      },
    });
    const docB1 = await prisma.document.create({
      data: {
        workspaceId: wsB.id,
        uploadedById: userB.id,
        title: "Bravo Secret Roadmap.md",
        mimeType: "text/markdown",
        sizeBytes: 120,
        status: "READY",
      },
    });

    const chunkA1 = await prisma.documentChunk.create({
      data: {
        documentId: docA1.id,
        chunkIndex: 0,
        content: "Project Zephyr launch budget for Alpha Corp is strictly confidential.",
      },
    });
    const chunkA2 = await prisma.documentChunk.create({
      data: {
        documentId: docA2.id,
        chunkIndex: 0,
        content: "Project Zephyr travel reimbursement requires manager approval.",
      },
    });
    const chunkB1 = await prisma.documentChunk.create({
      data: {
        documentId: docB1.id,
        chunkIndex: 0,
        content: "Project Zephyr secret acquisition target belongs exclusively to Bravo Corp.",
      },
    });

    // Attach identical unit vector to chunkA1 and chunkB1 to prove SQL workspace boundary holds
    const sharedVec = unitVector(7);
    await prisma.$executeRawUnsafe(
      `UPDATE "DocumentChunk" SET embedding = $1::vector WHERE id IN ($2, $3)`,
      `[${sharedVec.join(",")}]`,
      chunkA1.id,
      chunkB1.id,
    );

    // 1. Full-text search isolation: Tenant A never receives Tenant B chunks
    const ftsA = await keywordSearch(wsA.id, "Project Zephyr", 10);
    assert.ok(ftsA.length >= 2);
    assert.ok(ftsA.every((item) => item.document.id === docA1.id || item.document.id === docA2.id));
    assert.ok(!ftsA.some((item) => item.id === chunkB1.id));

    // 2. Document-scoped filter: restricting to docA1 excludes docA2 and ignores foreign docB1
    const scopedA = await keywordSearch(wsA.id, "Project Zephyr", 10, [docA1.id, docB1.id]);
    assert.equal(scopedA.length, 1);
    assert.equal(scopedA[0].id, chunkA1.id);

    // 3. Vector search isolation: the question gets the vector that both tenants' chunks share, so
    // only the workspace filter in semanticSearch can keep the other tenant's chunk out
    process.env.GEMINI_API_KEY = "not-a-real-key";
    t.mock.method(globalThis, "fetch", async () =>
      Response.json({ embedding: { values: sharedVec } }),
    );
    const vectorSearch = async (workspaceId: string, documentIds?: string[]) =>
      (await semanticSearch(workspaceId, "Project Zephyr", 10, documentIds)).map((item) => item.id);
    assert.deepEqual(await vectorSearch(wsA.id), [chunkA1.id]);
    assert.deepEqual(await vectorSearch(wsB.id), [chunkB1.id]);
    assert.deepEqual(await vectorSearch(wsA.id, [docA1.id, docB1.id]), [chunkA1.id]);
    assert.deepEqual(await vectorSearch(wsA.id, [docB1.id]), []);

    // 4. Storage isolation: Workspace B cannot read Workspace A's stored document reference
    const storage = new LocalDocumentStorage();
    const refA = await storage.save(wsA.id, `secret-${suffix}.txt`, Buffer.from("alpha-only"));
    assert.equal((await storage.read(wsA.id, refA))?.toString("utf8"), "alpha-only");
    assert.equal(await storage.read(wsB.id, refA), null);
    await storage.deleteWorkspace(wsA.id);
    assert.equal(chunkA2.id.length > 0, true);
  } finally {
    if (workspaceAId) await prisma.workspace.delete({ where: { id: workspaceAId } }).catch(() => null);
    if (workspaceBId) await prisma.workspace.delete({ where: { id: workspaceBId } }).catch(() => null);
    if (userAId) await prisma.user.delete({ where: { id: userAId } }).catch(() => null);
    if (userBId) await prisma.user.delete({ where: { id: userBId } }).catch(() => null);
    await prisma.$disconnect();
  }
});
