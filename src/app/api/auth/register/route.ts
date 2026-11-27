import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { setSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { registerSchema, workspaceSlug } from "@/lib/validation";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const limit = checkRateLimit(`auth:register:ip:${ip}`, {
    limit: 5,
    windowMs: 60 * 60 * 1000,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many accounts created from this network. Please try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const parsed = registerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please provide valid account details. Passwords must be at least 12 characters." }, { status: 400 });
  const { name, email, password, workspaceName } = parsed.data;
  const slugBase = workspaceSlug(workspaceName);
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { name, email, passwordHash } });
      let slug = slugBase;
      let counter = 1;
      while (await tx.workspace.findUnique({ where: { slug } })) slug = `${slugBase}-${++counter}`;
      const workspace = await tx.workspace.create({ data: { name: workspaceName, slug } });
      await tx.membership.create({ data: { userId: created.id, workspaceId: workspace.id, role: "OWNER" } });
      await tx.auditEvent.create({ data: { workspaceId: workspace.id, actorId: created.id, action: "workspace.created", entityType: "workspace", entityId: workspace.id } });
      return created;
    });
    await setSession({ userId: user.id, email: user.email });
    return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email } }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    console.error("Registration failed", error);
    return NextResponse.json({ error: "Could not create account. Please try again." }, { status: 500 });
  }
}
