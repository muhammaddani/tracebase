import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const SESSION_COOKIE = "tracebase_session";
const encoder = new TextEncoder();
const WEAK_PLACEHOLDER_SECRETS = new Set([
  "replace-with-a-long-random-secret",
  "changeme",
  "secret",
  "development",
]);

export function validateSessionSecret(value: string | undefined, isProduction: boolean): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new Error("SESSION_SECRET is not configured.");
  }
  if (isProduction) {
    if (WEAK_PLACEHOLDER_SECRETS.has(trimmed.toLowerCase())) {
      throw new Error("SESSION_SECRET must not use a placeholder value in production.");
    }
    if (trimmed.length < 32) {
      throw new Error("SESSION_SECRET must be at least 32 characters in production.");
    }
  }
  return trimmed;
}

function secret() {
  const validated = validateSessionSecret(
    process.env.SESSION_SECRET,
    process.env.NODE_ENV === "production",
  );
  return encoder.encode(validated);
}

export type Session = { userId: string; email: string };

export async function createSessionToken(session: Session) {
  return new SignJWT(session)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret());
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (typeof payload.userId !== "string" || typeof payload.email !== "string") return null;
    return { userId: payload.userId, email: payload.email };
  } catch {
    return null;
  }
}

export async function setSession(session: Session) {
  const token = await createSessionToken(session);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
    path: "/",
  });
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}
