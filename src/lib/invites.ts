import { createHash, randomBytes } from "node:crypto";

export const INVITE_TTL_DAYS = 7;

export function generateInviteToken() {
  return randomBytes(24).toString("base64url");
}

export function hashInviteToken(rawToken: string) {
  return createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function sanitizeRedirectPath(nextPath: string | null | undefined, fallback = "/app") {
  if (!nextPath) return fallback;
  const trimmed = nextPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  return trimmed;
}
