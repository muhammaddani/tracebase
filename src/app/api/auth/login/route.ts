import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { setSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/validation";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipLimit = checkRateLimit(`auth:login:ip:${ip}`, {
    limit: 15,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSeconds) } },
    );
  }

  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });

  const accountLimit = checkRateLimit(`auth:login:email:${parsed.data.email}`, {
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (!accountLimit.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts for this account. Please try again later." },
      { status: 429, headers: { "Retry-After": String(accountLimit.retryAfterSeconds) } },
    );
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  await setSession({ userId: user.id, email: user.email });
  return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email } });
}
