# Tracebase

[![CI](https://github.com/muhammaddani/tracebase/actions/workflows/ci.yml/badge.svg)](https://github.com/muhammaddani/tracebase/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![PostgreSQL + pgvector](https://img.shields.io/badge/PostgreSQL-pgvector-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-10B981)

A source-grounded, multi-tenant AI knowledge workspace built with **Next.js (App Router)**, **PostgreSQL + pgvector**, **Prisma**, and **Google Gemini**. Every answer streams live from workspace-isolated sources with clickable inline citations, relevance scoring, RBAC, and an audit trail.

---

## Architecture & Hybrid RAG Pipeline

```mermaid
flowchart LR
  subgraph Ingestion["1. Document Ingestion"]
    U["PDF / DOCX / MD / TXT / Public URL"] --> E["Text Extraction<br/>(unpdf, DOCX XML, SSRF-safe HTML)"]
    E --> C["Overlap Chunking<br/>(1,000 chars / 160 overlap)"]
    C --> G1["Gemini Embeddings<br/>(768-dim L2-normalized)"]
    G1 --> PG[("PostgreSQL 16<br/>pgvector HNSW + GIN FTS")]
    U --> ST["DocumentStorage Adapter<br/>(Local / Pluggable S3/R2)"]
  end

  subgraph Retrieval["2. Multi-Turn Streaming RAG"]
    Q["User Question + Optional Doc Scope"] --> RW["Follow-up Query Rewriter<br/>(Gemini)"]
    RW --> V["Semantic Search<br/>(pgvector cosine <=> )"]
    RW --> F["Full-Text Search<br/>(to_tsvector + GIN)"]
    PG --> V
    PG --> F
    V --> M["Hybrid Merge &<br/>Distance Filtering"]
    F --> M
    M --> SSE["Gemini streamGenerateContent<br/>(SSE meta -> delta -> done)"]
    SSE --> UI["Cited Markdown UI<br/>(Inline [1] Excerpts + Audit Log)"]
  end
```

---

## Key Features

- **Multi-Tenant Isolation & RBAC**: Workspace boundaries enforced in SQL across documents, embeddings, conversations, invites, and audit logs. Supports `OWNER`, `ADMIN`, `MEMBER`, and `VIEWER` roles, workspace rename/leave/delete, JWT `httpOnly` cookie sessions (`jose`), and `bcryptjs` hashing.
- **Tokenized Team Invites**: Invite unregistered teammates via 7-day expiring `/invite/<token>` links (only SHA-256 hashes are stored in PostgreSQL), plus direct addition for existing accounts.
- **Multi-Format Document Ingestion**: Upload **PDF** (page-aware via `unpdf`), **DOCX** (OOXML archive parser), **Markdown**, and **TXT**, or **import public web pages by URL** with SSRF protection: only public IPs are allowed, and each connection uses the address that was checked. Supports inline preview and safe file download.
- **Hybrid RAG with Document Scoping**: Parallel `pgvector` HNSW cosine search (`768`-dim `gemini-embedding-001`) + PostgreSQL GIN Full-Text Search (`to_tsvector('simple', ...)` for Indonesian & English), conversational follow-up query rewriting, and per-document search scoping in chat.
- **Streaming Cited Assistant**: Real-time token streaming via Server-Sent Events (`text/event-stream`), XSS-safe Markdown rendering with clickable inline `[1]`/`[2]` citations, match score transparency (`Hybrid · 92% match`), query-rewrite indicator, copy-to-clipboard, and Markdown conversation export.
- **Production Hardening & Observability**: Sliding-window rate limiting (`429` + `Retry-After`) on auth, URL import, and chat endpoints; HTTP security headers (`next.config.ts`); strict `SESSION_SECRET` production validation; `/api/health` endpoint; and chronological audit logging.
- **Sanitized Streaming**: Model output is redacted (credentials, private keys, external Markdown images) before each piece is sent, including secrets split across pieces. Responses report `generation: "model"` or `"excerpt"`, because answers fall back to document excerpts when Gemini fails.
- **AI Security Gates ([`redprobe`](https://github.com/muhammaddani/redprobe))**: 33 OWASP LLM Top 10, multi-tenant isolation, and usefulness probes run against a live PostgreSQL + `pgvector` instance with two seeded tenants.
  - **Every push and pull request, without a model** (`ci.yml`): covers retrieval, tenant isolation, and the excerpt fallback, and publishes SARIF 2.1.0 alerts to GitHub Code Scanning.
  - **Every push to the default branch, weekly, and on demand, with live Gemini** (`ai-live-gate.yml`): fails if Gemini did not write the answers. It is skipped until the repository has a GitHub environment named `GEMINI_API_KEY` that holds a secret of the same name. Set the `GEMINI_CHAT_MODEL` Actions variable to choose the model.

---

## RBAC Permission Matrix

| Capability | `OWNER` | `ADMIN` | `MEMBER` | `VIEWER` |
|---|:---:|:---:|:---:|:---:|
| Query assistant & view citations | ✅ | ✅ | ✅ | ✅ |
| Preview & download workspace documents | ✅ | ✅ | ✅ | ✅ |
| Upload files, import URLs & re-index vectors | ✅ | ✅ | ✅ | ❌ |
| Delete own documents | ✅ | ✅ | ✅ | ❌ |
| Delete any workspace document | ✅ | ✅ | ❌ | ❌ |
| Manage members & 7-day invite links | ✅ | ✅ (Member/Viewer) | ❌ | ❌ |
| View workspace audit trail | ✅ | ✅ | ❌ | ❌ |
| Rename workspace | ✅ | ✅ | ❌ | ❌ |
| Leave workspace | ❌ | ✅ | ✅ | ✅ |
| Delete workspace & all data | ✅ | ❌ | ❌ | ❌ |

---

## API Overview

| Endpoint | Methods | Purpose |
|---|---|---|
| `/api/health` | `GET` | Database connectivity, `pgvector` check, storage driver & Gemini status |
| `/api/auth/register`, `/login`, `/logout`, `/demo` | `POST` | Account lifecycle, JWT cookie sessions & optional env-gated demo login |
| `/api/workspaces` | `GET`, `POST` | List user workspaces / create isolated workspace |
| `/api/workspaces/[slug]` | `PATCH`, `DELETE` | Rename (`OWNER`/`ADMIN`) or permanently delete workspace (`OWNER`) |
| `/api/workspaces/[slug]/leave` | `POST` | Leave workspace (non-`OWNER`) |
| `/api/workspaces/[slug]/documents` | `GET`, `POST` | List sources / upload PDF, DOCX, TXT, MD |
| `/api/workspaces/[slug]/documents/import-url` | `POST` | SSRF-protected public web page ingestion |
| `/api/workspaces/[slug]/documents/[id]` | `DELETE` | Delete document, vector chunks & stored file |
| `/api/workspaces/[slug]/documents/[id]/download` | `GET` | Safe file download or inline preview (`?inline=1`) |
| `/api/workspaces/[slug]/documents/[id]/reindex` | `POST` | Backfill missing vector embeddings |
| `/api/workspaces/[slug]/chat` | `POST` | Hybrid RAG chat (JSON or SSE stream) with optional `documentIds` scope |
| `/api/workspaces/[slug]/conversations` & `/[id]` | `GET`, `DELETE` | List, inspect, and delete user conversations |
| `/api/workspaces/[slug]/members` & `/[memberId]` | `GET`, `POST`, `PATCH`, `DELETE` | Direct member management & role updates |
| `/api/workspaces/[slug]/invites` & `/[inviteId]` | `GET`, `POST`, `DELETE` | Create & revoke tokenized 7-day workspace invites |
| `/api/invites/[token]/accept` | `POST` | Accept invite link as authenticated user |
| `/api/workspaces/[slug]/audit` | `GET` | Workspace activity & security audit log |

---

## Local Development

### Requirements

- **Node.js 24+**
- **Docker Desktop** (for PostgreSQL 16 + `pgvector`)

### Quick Start

```bash
npm install
cp .env.example .env          # fill in DATABASE_URL, SESSION_SECRET (32+ chars), GEMINI_API_KEY
docker compose up -d
npx prisma migrate deploy
npm run db:seed               # seeds Acme Demo Workspace + sample policies
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Seeded Demo Accounts (`npm run db:seed`)

| Role | Email | Password | Workspace |
|---|---|---|---|
| **Owner** | `demo@tracebase.local` | `TracebaseDemo2026!` | `/app/acme-demo` |
| **Viewer** | `viewer@tracebase.local` | `TracebaseDemo2026!` | `/app/acme-demo` |

To show **1-click Demo Owner / Demo Viewer** buttons on `/login`, set both `ENABLE_DEMO_LOGIN="true"` and `NEXT_PUBLIC_DEMO_LOGIN="true"` in `.env`.

### Verification Commands

```bash
npm test                      # unit tests (chunking, RBAC, FTS query, DOCX, SSRF, rate-limit, storage)
npm run test:integration      # live PostgreSQL + pgvector multi-tenant isolation test
npm run lint                  # ESLint
npx tsc --noEmit              # strict TypeScript check
npm run build                 # production build check
npm run db:studio             # inspect local Postgres via Prisma Studio
```

---

## Deployment & Engineering Trade-offs

### Deploying to Vercel + Neon (or Supabase)

1. Provision a PostgreSQL database with `pgvector` support (Neon / Supabase).
2. Configure environment variables: `DATABASE_URL`, a 32+ char `SESSION_SECRET`, and `GEMINI_API_KEY`.
3. Run `npx prisma migrate deploy` (the initial migration enables `CREATE EXTENSION IF NOT EXISTS vector;` automatically).
4. Optionally run `npm run db:seed` and set `ENABLE_DEMO_LOGIN="true"` + `NEXT_PUBLIC_DEMO_LOGIN="true"` for a public portfolio demo.

### Architectural Notes & Production Trade-offs

- **Storage Adapter (`src/lib/storage.ts`)**: Uses `LocalDocumentStorage` by default for Docker/VPS setups. For stateless serverless hosts (e.g., Vercel), implement an S3 / Cloudflare R2 / Vercel Blob adapter behind the `DocumentStorage` interface so uploaded source files persist across deploys.
- **Rate Limiting (`src/lib/rate-limit.ts`)**: Uses a bounded in-memory sliding store suitable for single-instance deployments; swap with Upstash Redis / Redis INCR for multi-region serverless scaling.
- **PDF Ingestion**: Extracts selectable text with page numbers via `unpdf`; OCR for scanned image-only PDFs is intentionally out of scope.

---

## License

Licensed under the [MIT License](LICENSE).
