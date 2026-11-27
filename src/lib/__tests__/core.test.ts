import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { validateSessionSecret } from "../auth";
import { chunkPages, chunkText } from "../chunking";
import {
  canAssignRole,
  canDeleteDocument,
  canDeleteWorkspace,
  canLeaveWorkspace,
  canManageWorkspace,
  canModifyMember,
  canRenameWorkspace,
  canUploadDocuments,
  canViewAuditLogs,
} from "../permissions";
import { checkRateLimit, resetRateLimitStore } from "../rate-limit";
import {
  buildFtsQuery,
  groundedResponse,
  MAX_SEMANTIC_DISTANCE,
  mergeHybridResults,
  rankChunks,
} from "../retrieval";
import { LocalDocumentStorage } from "../storage";
import { chatSchema, inviteMemberSchema, registerSchema, workspaceSlug } from "../validation";
import { workspaceAccessFailure } from "../workspace-access";

test("chunkText splits long text with overlap and preserves non-empty content", () => {
  assert.deepEqual(chunkText("   \n\n  "), []);

  const paragraphA = "Parental leave policy applies to all full-time employees. ".repeat(15);
  const paragraphB = "Engineering on-call rotations are compensated with time off. ".repeat(15);
  const chunks = chunkText(`${paragraphA}\n\n${paragraphB}`);

  assert.ok(chunks.length >= 2);
  assert.ok(chunks[0].length <= 1000);
  assert.ok(chunks.every((chunk) => chunk.length > 0));
});

test("chunkPages preserves page numbers across extracted pages", () => {
  const result = chunkPages([
    { page: 1, text: "Page one introduces company security standards." },
    { page: 2, text: "   " },
    { page: 3, text: "Page three details incident response SLAs." },
  ]);

  assert.equal(result.length, 2);
  assert.equal(result[0].page, 1);
  assert.equal(result[1].page, 3);
});

test("rankChunks and mergeHybridResults filter distant vectors and boost hybrid matches", () => {
  const chunks = [
    {
      id: "c1",
      content: "Primary caregivers receive 16 weeks of paid parental leave.",
      page: 4,
      document: { id: "d1", title: "Employee Handbook" },
    },
    {
      id: "c2",
      content: "Office Wi-Fi password rotates every quarter.",
      page: 1,
      document: { id: "d2", title: "IT Guide" },
    },
  ];

  const keyword = rankChunks("parental leave weeks", chunks);
  assert.equal(keyword.length, 1);
  assert.equal(keyword[0].id, "c1");

  const merged = mergeHybridResults(
    [
      {
        id: "c1",
        content: chunks[0].content,
        page: 4,
        documentId: "d1",
        title: "Employee Handbook",
        distance: 0.18,
      },
      {
        id: "c2",
        content: chunks[1].content,
        page: 1,
        documentId: "d2",
        title: "IT Guide",
        distance: MAX_SEMANTIC_DISTANCE + 0.15,
      },
    ],
    keyword,
  );

  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, "c1");
  assert.equal(merged[0].matchType, "hybrid");
  assert.ok(merged[0].score > 0.82);

  assert.match(groundedResponse("parental leave", []), /couldn't find an answer/i);
  assert.match(groundedResponse("parental leave", merged), /Employee Handbook \(p\. 4\)/);
});

test("RBAC permissions enforce least privilege hierarchy", () => {
  assert.equal(canUploadDocuments("VIEWER"), false);
  assert.equal(canUploadDocuments("MEMBER"), true);
  assert.equal(canManageWorkspace("MEMBER"), false);
  assert.equal(canManageWorkspace("ADMIN"), true);
  assert.equal(canViewAuditLogs("MEMBER"), false);
  assert.equal(canViewAuditLogs("OWNER"), true);

  assert.equal(canDeleteDocument("VIEWER", true), false);
  assert.equal(canDeleteDocument("MEMBER", false), false);
  assert.equal(canDeleteDocument("MEMBER", true), true);
  assert.equal(canDeleteDocument("ADMIN", false), true);

  assert.equal(canAssignRole("OWNER", "ADMIN"), true);
  assert.equal(canAssignRole("OWNER", "OWNER"), false);
  assert.equal(canAssignRole("ADMIN", "ADMIN"), false);
  assert.equal(canAssignRole("ADMIN", "MEMBER"), true);
  assert.equal(canModifyMember("ADMIN", "OWNER"), false);
  assert.equal(canModifyMember("ADMIN", "ADMIN"), false);
  assert.equal(canModifyMember("OWNER", "ADMIN"), true);
});

test("validation schemas and slug normalization handle edge cases", () => {
  assert.equal(workspaceSlug("Acme Corp — R&D!"), "acme-corp-r-d");
  assert.equal(workspaceSlug("!!!"), "workspace");

  assert.equal(
    registerSchema.safeParse({
      name: "Dani",
      email: "DANI@EXAMPLE.COM",
      password: "short",
      workspaceName: "Acme",
    }).success,
    false,
  );

  assert.equal(
    chatSchema.safeParse({ question: "What is our SLA?", conversationId: "conv_123" }).success,
    true,
  );

  const invite = inviteMemberSchema.safeParse({ email: "Team@Acme.io", role: "VIEWER" });
  assert.equal(invite.success, true);
  if (invite.success) {
    assert.equal(invite.data.email, "team@acme.io");
  }
});

test("workspaceAccessFailure maps unauthenticated to 401 and missing workspace to 404", () => {
  assert.deepEqual(workspaceAccessFailure("unauthenticated"), {
    status: 401,
    error: "Unauthorized",
  });
  assert.deepEqual(workspaceAccessFailure("not_found"), {
    status: 404,
    error: "Workspace not found.",
  });
});

test("buildFtsQuery strips stopwords, sanitizes syntax, and supports Indonesian & English", () => {
  assert.equal(buildFtsQuery("   !?! "), null);
  assert.equal(
    buildFtsQuery("Berapa hari cuti melahirkan untuk karyawan?"),
    "hari | cuti | melahirkan | karyawan",
  );
  assert.equal(
    buildFtsQuery("What is our parental-leave policy (2026)?"),
    "parental | leave | policy | 2026",
  );
  assert.equal(buildFtsQuery("yang untuk dan"), "yang | untuk | dan");
});

test("workspace management permissions enforce owner and admin boundaries", () => {
  assert.equal(canRenameWorkspace("OWNER"), true);
  assert.equal(canRenameWorkspace("ADMIN"), true);
  assert.equal(canRenameWorkspace("MEMBER"), false);
  assert.equal(canRenameWorkspace("VIEWER"), false);

  assert.equal(canDeleteWorkspace("OWNER"), true);
  assert.equal(canDeleteWorkspace("ADMIN"), false);
  assert.equal(canDeleteWorkspace("MEMBER"), false);

  assert.equal(canLeaveWorkspace("OWNER"), false);
  assert.equal(canLeaveWorkspace("ADMIN"), true);
  assert.equal(canLeaveWorkspace("MEMBER"), true);
  assert.equal(canLeaveWorkspace("VIEWER"), true);
});

test("checkRateLimit enforces window limit and resets after window expires", () => {
  resetRateLimitStore();
  const key = "test:bucket";
  const opts = { limit: 2, windowMs: 10_000 };

  const first = checkRateLimit(key, opts, 1_000);
  assert.equal(first.allowed, true);
  assert.equal(first.remaining, 1);

  const second = checkRateLimit(key, opts, 2_000);
  assert.equal(second.allowed, true);
  assert.equal(second.remaining, 0);

  const blocked = checkRateLimit(key, opts, 3_000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 8);

  const reset = checkRateLimit(key, opts, 12_000);
  assert.equal(reset.allowed, true);
  assert.equal(reset.remaining, 1);
  resetRateLimitStore();
});

test("validateSessionSecret rejects weak or placeholder secrets in production", () => {
  assert.throws(() => validateSessionSecret(undefined, false), /not configured/i);
  assert.equal(validateSessionSecret("dev-secret", false), "dev-secret");
  assert.throws(
    () => validateSessionSecret("replace-with-a-long-random-secret", true),
    /placeholder/i,
  );
  assert.throws(() => validateSessionSecret("short-secret", true), /at least 32 characters/i);
  const strong = "a".repeat(40);
  assert.equal(validateSessionSecret(strong, true), strong);
});

test("LocalDocumentStorage saves, reads, deletes, and blocks path traversal", async () => {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "tracebase-storage-"));
  try {
    const storage = new LocalDocumentStorage(tempRoot);
    const ref = await storage.save("ws_123", "guide.txt", Buffer.from("hello tracebase", "utf8"));
    assert.equal(ref, "local:ws_123/guide.txt");

    const content = await storage.read("ws_123", ref);
    assert.equal(content?.toString("utf8"), "hello tracebase");

    // Cross-workspace and traversal reads must be rejected
    assert.equal(await storage.read("ws_other", ref), null);
    assert.equal(await storage.read("ws_123", "local:ws_123/../../etc/passwd"), null);

    await storage.deleteFile("ws_123", ref);
    assert.equal(await storage.read("ws_123", ref), null);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});
