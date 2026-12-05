import Link from "next/link";

const architecturePillars = [
  {
    index: "01",
    label: "RETRIEVAL",
    title: "Hybrid vector & full-text search",
    detail:
      "Combines 768-dim pgvector HNSW cosine similarity with PostgreSQL GIN full-text search across English and Indonesian documents.",
  },
  {
    index: "02",
    label: "ISOLATION",
    title: "SQL-enforced workspace boundaries",
    detail:
      "Every chunk, embedding, conversation, and audit record is scoped by workspaceId at the query layer alongside 4-tier RBAC.",
  },
  {
    index: "03",
    label: "EVIDENCE",
    title: "Inline citations with match scores",
    detail:
      "Answers stream over SSE with clickable [1] / [2] references tied directly to page excerpts, preventing ungrounded policy claims.",
  },
  {
    index: "04",
    label: "SECURITY GATE",
    title: "Verified by redprobe in CI",
    detail:
      "XML prompt isolation, output secret redaction, and 33 automated OWASP LLM & cross-tenant canary probes run on every commit.",
  },
];

const roles = [
  ["OWNER", "Full workspace control, billing/lifecycle, audit logs, member roles"],
  ["ADMIN", "Manage documents, invite links, members, and review audit activity"],
  ["MEMBER", "Upload PDF/DOCX/URLs, query cited assistant, manage own files"],
  ["VIEWER", "Read-only cited Q&A and document preview within authorized workspace"],
];

export default function Home() {
  return (
    <main className="min-h-screen bg-[#f7f6f2] text-[#141413]">
      <header className="border-b border-[#e2dfd6] bg-[#f7f6f2]/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <a className="flex items-center gap-2.5 font-mono text-sm font-semibold tracking-tight" href="#top">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#0f5132]" aria-hidden />
            <span>TRACEBASE</span>
          </a>
          <nav className="hidden items-center gap-7 text-sm text-[#5c5a54] sm:flex">
            <a className="transition hover:text-[#141413]" href="#architecture">
              Architecture
            </a>
            <a className="transition hover:text-[#141413]" href="#governance">
              Governance
            </a>
            <Link className="transition hover:text-[#141413]" href="/workspace">
              Live workspace
            </Link>
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <Link className="px-3 py-1.5 font-medium text-[#5c5a54] transition hover:text-[#141413]" href="/login">
              Sign in
            </Link>
            <Link
              className="rounded border border-[#141413] bg-[#141413] px-3.5 py-1.5 font-medium text-[#f7f6f2] transition hover:opacity-85"
              href="/register"
            >
              New workspace
            </Link>
          </div>
        </div>
      </header>

      {/* Asymmetric Editorial Hero */}
      <section id="top" className="mx-auto grid max-w-6xl gap-12 px-6 pb-20 pt-14 lg:grid-cols-[1.05fr_1.15fr] lg:items-start lg:pt-20">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#5c5a54]">
            MULTI-TENANT AI KNOWLEDGE WORKSPACE
          </p>
          <h1 className="mt-4 text-4xl font-bold leading-[1.08] tracking-[-0.035em] text-[#141413] sm:text-5xl">
            Company knowledge, answered strictly from your sources.
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-[#5c5a54]">
            Upload internal handbooks, incident playbooks, PDFs, DOCX files, or public docs.
            Tracebase indexes them into isolated PostgreSQL <code className="rounded bg-[#ece9e1] px-1.5 py-0.5 font-mono text-[13px] text-[#141413]">pgvector</code>{" "}
            workspaces and streams answers backed by verifiable inline citations.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              className="rounded border border-[#141413] bg-[#141413] px-5 py-2.5 text-sm font-semibold text-[#f7f6f2] transition hover:opacity-85"
              href="/register"
            >
              Create workspace
            </Link>
            <Link
              className="rounded border border-[#cfcbc0] bg-white px-5 py-2.5 text-sm font-semibold text-[#141413] transition hover:border-[#141413]"
              href="/workspace"
            >
              Open workspace demo
            </Link>
          </div>
          <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-[#e2dfd6] pt-6 font-mono text-xs">
            <div>
              <dt className="text-[#6b6860]">Retrieval</dt>
              <dd className="mt-1 font-semibold text-[#141413]">HNSW + GIN FTS</dd>
            </div>
            <div>
              <dt className="text-[#6b6860]">Tenancy</dt>
              <dd className="mt-1 font-semibold text-[#141413]">SQL + 4-Tier RBAC</dd>
            </div>
            <div>
              <dt className="text-[#6b6860]">AI Guardrails</dt>
              <dd className="mt-1 font-semibold text-[#0f5132]">33 CI Probes Green</dd>
            </div>
          </dl>
        </div>

        {/* Realistic Workspace Preview */}
        <div className="overflow-hidden rounded-md border border-[#d6d2c7] bg-white">
          <div className="flex items-center justify-between border-b border-[#e2dfd6] bg-[#f1efe8] px-4 py-2.5 font-mono text-[11px] text-[#5c5a54]">
            <span>/app/acme-demo · workspace_id scoped</span>
            <span className="text-[#0f5132]">● Hybrid · 94% match</span>
          </div>
          <div className="grid md:grid-cols-[0.68fr_1.32fr]">
            <aside className="border-b border-[#e2dfd6] bg-[#faf9f5] p-4 md:border-b-0 md:border-r">
              <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#6b6860]">
                Indexed Sources (3)
              </p>
              <ul className="mt-3 space-y-1.5 text-xs">
                <li className="rounded border border-[#0f5132]/30 bg-[#e6f2ec] px-2.5 py-2 font-medium text-[#0f5132]">
                  Employee Handbook.md
                </li>
                <li className="rounded border border-transparent px-2.5 py-2 text-[#5c5a54]">
                  Incident Playbook.md
                </li>
                <li className="rounded border border-transparent px-2.5 py-2 text-[#5c5a54]">
                  Security Policy 2026.pdf
                </li>
              </ul>
              <div className="mt-6 border-t border-[#e2dfd6] pt-3 font-mono text-[10.5px] text-[#6b6860]">
                RBAC: OWNER · Audit On
              </div>
            </aside>
            <div className="p-5">
              <p className="font-mono text-[11px] text-[#6b6860]">QUESTION</p>
              <p className="mt-1 text-sm font-semibold text-[#141413]">
                What is the paid parental leave duration and notice requirement?
              </p>
              <div className="mt-4 rounded border border-[#e2dfd6] bg-[#faf9f5] p-4 text-[13.5px] leading-6 text-[#272725]">
                Primary caregivers receive <strong>16 weeks</strong> of fully paid parental leave,
                and secondary caregivers receive <strong>8 weeks</strong>{" "}
                <span className="inline-block rounded bg-[#e6f2ec] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#0f5132]">
                  [1]
                </span>
                . Employees should notify People Operations at least <strong>30 days</strong> in
                advance{" "}
                <span className="inline-block rounded bg-[#e6f2ec] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#0f5132]">
                  [1]
                </span>
                .
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-[#e2dfd6] pt-3 font-mono text-[11px] text-[#5c5a54]">
                <span>[1] Employee Handbook.md · Section 1</span>
                <span>0.42s SSE</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture Ledger */}
      <section id="architecture" className="border-y border-[#e2dfd6] bg-white py-18">
        <div className="mx-auto max-w-6xl px-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#5c5a54]">
            SYSTEM ARCHITECTURE
          </p>
          <h2 className="mt-2 max-w-xl text-2xl font-bold tracking-[-0.025em] sm:text-3xl">
            Designed around traceability, not black-box chat.
          </h2>
          <div className="mt-10 grid border-t border-l border-[#e2dfd6] sm:grid-cols-2 lg:grid-cols-4">
            {architecturePillars.map((item) => (
              <article key={item.index} className="border-b border-r border-[#e2dfd6] p-6">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-semibold text-[#0f5132]">{item.index}</span>
                  <span className="text-[#6b6860]">{item.label}</span>
                </div>
                <h3 className="mt-4 text-base font-bold tracking-tight text-[#141413]">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#5c5a54]">{item.detail}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Governance & RBAC Matrix */}
      <section id="governance" className="mx-auto max-w-6xl px-6 py-18">
        <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#5c5a54]">
              GOVERNANCE &amp; ACCESS CONTROL
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-[-0.025em] sm:text-3xl">
              Least-privilege access with continuous red-team verification.
            </h2>
            <p className="mt-4 text-sm leading-6 text-[#5c5a54]">
              Every workspace mutation, document upload, invite acceptance, and knowledge query is
              logged chronologically. Prompt boundaries and output sanitizers are verified on every
              pull request against isolated canary tenants.
            </p>
            <Link
              className="mt-6 inline-block rounded border border-[#141413] bg-[#141413] px-4 py-2 text-sm font-semibold text-[#f7f6f2] transition hover:opacity-85"
              href="/workspace"
            >
              Inspect live demo workspace
            </Link>
          </div>
          <div className="overflow-hidden rounded border border-[#e2dfd6] bg-white">
            <div className="border-b border-[#e2dfd6] bg-[#f1efe8] px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.08em] text-[#5c5a54]">
              Workspace Role Matrix
            </div>
            <ul className="divide-y divide-[#e2dfd6]">
              {roles.map(([role, scope]) => (
                <li key={role} className="grid gap-2 px-4 py-3.5 sm:grid-cols-[100px_1fr] sm:items-center">
                  <span className="font-mono text-xs font-semibold text-[#0f5132]">{role}</span>
                  <span className="text-sm text-[#5c5a54]">{scope}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#e2dfd6] px-6 py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 font-mono text-xs text-[#6b6860]">
          <span>TRACEBASE · Source-grounded multi-tenant AI workspace</span>
          <span>Next.js · PostgreSQL + pgvector · Prisma · Gemini</span>
        </div>
      </footer>
    </main>
  );
}
