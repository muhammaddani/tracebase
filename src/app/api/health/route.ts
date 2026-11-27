import { NextResponse } from "next/server";
import { isGeminiConfigured } from "@/lib/gemini";
import { prisma } from "@/lib/prisma";
import { documentStorage } from "@/lib/storage";

export async function GET() {
  const timestamp = new Date().toISOString();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const extensions = await prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname = 'vector'
    `;
    const pgvector = extensions.length > 0;

    return NextResponse.json(
      {
        status: pgvector ? "ok" : "degraded",
        database: "up",
        pgvector,
        geminiConfigured: isGeminiConfigured(),
        storageDriver: documentStorage.driver,
        timestamp,
      },
      {
        status: pgvector ? 200 : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return NextResponse.json(
      {
        status: "degraded",
        database: "down",
        pgvector: false,
        geminiConfigured: isGeminiConfigured(),
        storageDriver: documentStorage.driver,
        timestamp,
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
