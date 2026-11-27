import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { chunkPages } from "../src/lib/chunking";
import { isGeminiConfigured } from "../src/lib/gemini";
import { documentStorage } from "../src/lib/storage";
import { embedDocumentChunks } from "../src/lib/vector-store";

const prisma = new PrismaClient();

const DEMO_DOCS = [
  {
    filename: "employee-handbook.md",
    title: "Employee Handbook.md",
    content: `# Acme Employee Handbook (2026)

## Parental Leave Policy
Primary caregivers receive 16 weeks of fully paid parental leave. Secondary caregivers receive 8 weeks of paid leave. Leave may begin up to two weeks before the expected arrival date. Employees should notify People Operations at least 30 days in advance.

## Learning & Development Stipend
Every full-time employee receives an annual learning budget of $1,500 USD for courses, technical books, certifications, and conferences with manager approval. Unused balance does not roll over to the next calendar year.

## Remote Work & Core Hours
Acme operates hybrid-first with core collaboration hours from 10:00 to 15:00 local workspace time. Home office setup reimbursement is capped at $1,000 upon joining.`,
  },
  {
    filename: "incident-response-playbook.md",
    title: "Incident Response Playbook.md",
    content: `# Engineering Incident Response Playbook

## Severity Levels & SLAs
- **Severity 1 (Critical Outage)**: Acknowledge within 15 minutes. Escalate immediately to the on-call engineering lead via PagerDuty. Send customer status updates every 30 minutes until resolved.
- **Severity 2 (Degraded Service)**: Acknowledge within 1 hour. Provide internal engineering updates every 2 hours.
- **Severity 3 (Minor Bug)**: Track in the issue backlog and resolve in the next sprint cycle.

## Postmortem Standards
All Severity 1 and Severity 2 incidents require a blameless postmortem document published within 48 business hours of resolution, including root cause, timeline, and tracked remediation owners.`,
  },
];

async function main() {
  const passwordHash = await bcrypt.hash("TracebaseDemo2026!", 12);

  const owner = await prisma.user.upsert({
    where: { email: "demo@tracebase.local" },
    update: {},
    create: {
      email: "demo@tracebase.local",
      name: "Demo Owner",
      passwordHash,
    },
  });

  const viewer = await prisma.user.upsert({
    where: { email: "viewer@tracebase.local" },
    update: {},
    create: {
      email: "viewer@tracebase.local",
      name: "Demo Viewer",
      passwordHash,
    },
  });

  const workspace = await prisma.workspace.upsert({
    where: { slug: "acme-demo" },
    update: {},
    create: {
      name: "Acme Demo Workspace",
      slug: "acme-demo",
    },
  });

  await prisma.membership.upsert({
    where: { userId_workspaceId: { userId: owner.id, workspaceId: workspace.id } },
    update: { role: "OWNER" },
    create: { userId: owner.id, workspaceId: workspace.id, role: "OWNER" },
  });

  await prisma.membership.upsert({
    where: { userId_workspaceId: { userId: viewer.id, workspaceId: workspace.id } },
    update: { role: "VIEWER" },
    create: { userId: viewer.id, workspaceId: workspace.id, role: "VIEWER" },
  });

  for (const sample of DEMO_DOCS) {
    const existing = await prisma.document.findFirst({
      where: { workspaceId: workspace.id, title: sample.title },
      select: { id: true },
    });
    if (existing) continue;

    const buffer = Buffer.from(sample.content, "utf8");
    const sourceRef = await documentStorage.save(workspace.id, sample.filename, buffer);
    const chunks = chunkPages([{ page: null, text: sample.content }]);

    const createdDoc = await prisma.$transaction(async (tx) => {
      const doc = await tx.document.create({
        data: {
          workspaceId: workspace.id,
          uploadedById: owner.id,
          title: sample.title,
          sourceUrl: sourceRef,
          mimeType: "text/markdown",
          sizeBytes: buffer.byteLength,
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
      await tx.auditEvent.create({
        data: {
          workspaceId: workspace.id,
          actorId: owner.id,
          action: "document.uploaded",
          entityType: "document",
          entityId: doc.id,
          metadata: { title: sample.title, seeded: true, chunkCount: chunks.length },
        },
      });
      return doc;
    });

    if (isGeminiConfigured()) {
      const savedChunks = await prisma.documentChunk.findMany({
        where: { documentId: createdDoc.id },
        select: { id: true, content: true },
        orderBy: { chunkIndex: "asc" },
      });
      await embedDocumentChunks(savedChunks);
    }
  }

  console.log("Seed complete:");
  console.log("  Owner:  demo@tracebase.local / TracebaseDemo2026!");
  console.log("  Viewer: viewer@tracebase.local / TracebaseDemo2026!");
  console.log("  Slug:   /app/acme-demo");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
