import { Workspace, WorkspaceRole } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type WorkspaceAccess = {
  userId: string;
  email: string;
  role: WorkspaceRole;
  workspace: Workspace;
};

export type WorkspaceAccessResult =
  | { status: "unauthenticated" }
  | { status: "not_found" }
  | { status: "ok"; access: WorkspaceAccess };

export type RequireWorkspaceAccessResult =
  | { ok: true; access: WorkspaceAccess }
  | { ok: false; response: NextResponse };

export function workspaceAccessFailure(status: "unauthenticated" | "not_found") {
  if (status === "unauthenticated") {
    return { status: 401 as const, error: "Unauthorized" };
  }
  return { status: 404 as const, error: "Workspace not found." };
}

export async function getWorkspaceAccessDetailed(slug: string): Promise<WorkspaceAccessResult> {
  const session = await getSession();
  if (!session) return { status: "unauthenticated" };
  const membership = await prisma.membership.findFirst({
    where: { userId: session.userId, workspace: { slug } },
    include: { workspace: true },
  });
  if (!membership) return { status: "not_found" };
  return {
    status: "ok",
    access: {
      userId: session.userId,
      email: session.email,
      role: membership.role as WorkspaceRole,
      workspace: membership.workspace,
    },
  };
}

export async function requireWorkspaceAccess(slug: string): Promise<RequireWorkspaceAccessResult> {
  const result = await getWorkspaceAccessDetailed(slug);
  if (result.status !== "ok") {
    const failure = workspaceAccessFailure(result.status);
    return {
      ok: false,
      response: NextResponse.json({ error: failure.error }, { status: failure.status }),
    };
  }
  return { ok: true, access: result.access };
}

export async function getWorkspaceAccess(slug: string): Promise<WorkspaceAccess | null> {
  const result = await getWorkspaceAccessDetailed(slug);
  return result.status === "ok" ? result.access : null;
}
