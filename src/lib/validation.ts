import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254).toLowerCase(),
  password: z.string().min(12).max(128),
  workspaceName: z.string().trim().min(2).max(80),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  password: z.string().min(1).max(128),
});

export const workspaceSchema = z.object({
  name: z.string().trim().min(2).max(80),
});

export const chatSchema = z.object({
  question: z.string().trim().min(3).max(2000),
  conversationId: z.string().trim().min(1).max(64).optional(),
  documentIds: z.array(z.string().trim().min(1).max(64)).max(50).optional(),
  stream: z.boolean().optional(),
});

export const importUrlSchema = z.object({
  url: z.string().trim().url().max(2048),
});

export const demoLoginSchema = z.object({
  persona: z.enum(["owner", "viewer"]).default("owner"),
});

export const assignableRoles = ["ADMIN", "MEMBER", "VIEWER"] as const;

export const inviteMemberSchema = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  role: z.enum(assignableRoles).default("MEMBER"),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(assignableRoles),
});

export function workspaceSlug(name: string) {
  const normalized = name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  return normalized.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "workspace";
}
