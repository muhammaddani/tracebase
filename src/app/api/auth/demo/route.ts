import { NextResponse } from "next/server";
import { setSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { demoLoginSchema } from "@/lib/validation";

const DEMO_ACCOUNTS = {
  owner: "demo@tracebase.local",
  viewer: "viewer@tracebase.local",
} as const;

export async function POST(request: Request) {
  const enabled =
    process.env.ENABLE_DEMO_LOGIN === "true" || process.env.NEXT_PUBLIC_DEMO_LOGIN === "true";
  if (!enabled) {
    return NextResponse.json({ error: "Demo login is disabled on this server." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:demo:ip:${ip}`, {
    limit: 20,
    windowMs: 15 * 60 * 1000,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many demo login requests. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const parsed = demoLoginSchema.safeParse(await request.json().catch(() => ({})));
  const persona = parsed.success ? parsed.data.persona : "owner";
  const email = DEMO_ACCOUNTS[persona];

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, email: true },
  });
  if (!user) {
    return NextResponse.json(
      { error: "Demo accounts are not seeded yet. Run `npm run db:seed` first." },
      { status: 404 },
    );
  }

  await setSession({ userId: user.id, email: user.email });
  return NextResponse.json({
    user,
    redirectTo: "/app/acme-demo",
  });
}
