# Tracebase

A source-grounded, multi-tenant AI knowledge workspace built with **Next.js (App Router)**, **PostgreSQL + pgvector**, **Prisma**, and **Google Gemini**.

## Key Features

- **Multi-Tenant Workspaces & RBAC**: Isolated workspaces with `OWNER`, `ADMIN`, `MEMBER`, and `VIEWER` roles, workspace rename/leave/delete controls, JWT `httpOnly` cookie sessions (`jose`), `bcryptjs` password hashing, and production secret validation.
- **Document Ingestion, Preview & Download (PDF, Markdown, TXT)**: Automatic page-aware text extraction for PDFs (`unpdf`), paragraph/sentence-aware chunking (`1,000` chars / `160` overlap), safe inline preview/download, and pluggable storage adapter (`src/lib/storage.ts`).
- **Scalable Hybrid RAG (`pgvector` + PostgreSQL FTS)**: 768-dimensional L2-normalized Gemini embeddings (`gemini-embedding-001`) indexed with a PostgreSQL **HNSW cosine index**, combined in parallel with PostgreSQL **GIN Full-Text Search** (`to_tsvector`) and conversational query rewriting for multi-turn follow-ups.
- **Multi-Turn Cited Assistant**: Grounded responses powered by Gemini (`gemini-3.5-flash-lite`, configurable via `GEMINI_CHAT_MODEL` with automatic fallback), safe Markdown rendering with clickable inline `[1]`/`[2]` citations, optimistic messaging, auto-scroll, and persistent `Conversation`, `Message`, and `Citation` records.
- **Security & Audit Trail**: Rate limiting on auth and query endpoints, HTTP security headers (`next.config.ts`), health check endpoint (`/api/health`), and chronological workspace audit logs (`workspace.*`, `document.*`, `knowledge.queried`, `member.*`).

## Local Development

### Requirements

- Node.js 24+
- Docker Desktop (for PostgreSQL 16 + `pgvector`)

### Setup & Run

```bash
npm install
cp .env.example .env          # fill in DATABASE_URL, SESSION_SECRET (32+ chars), GEMINI_API_KEY
docker compose up -d
npx prisma migrate deploy
npm run db:seed               # optional: seed demo accounts & sample docs
npm run dev
```

The local PostgreSQL service exposes port `5432`. Its data is stored in Docker's managed volume (`tracebase_postgres_data`).

### Useful Commands

```bash
docker compose down           # stop database, preserve data
docker compose up -d          # start database
npm run db:seed               # seed demo workspace (/app/acme-demo)
npm run db:studio             # browse local database
npm test                      # run unit tests
npm run lint                  # run ESLint
npm run build                 # verify production build
```

### Health Check

`GET /api/health` verifies database connectivity and `pgvector` availability (`200 ok` / `503 degraded`).

Never commit `.env`; use `.env.example` as the deployment configuration template.
