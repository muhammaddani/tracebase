"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

const DEMO_QA: Record<string, { answer: string; citations: string[] }> = {
  "What is our parental leave policy?": {
    answer:
      "Primary caregivers receive 16 weeks of paid leave. Secondary caregivers receive 8 weeks. Leave may begin up to two weeks before the expected arrival date. For eligibility, notify People Operations at least 30 days before the planned leave date.",
    citations: ["Employee handbook.pdf · p. 24", "Benefits guide 2026.pdf · p. 8"],
  },
  "How do support escalations work?": {
    answer:
      "Severity 1 incidents must be acknowledged within 15 minutes and escalated to the on-call engineering lead via PagerDuty. Customer updates are sent every 30 minutes until resolution.",
    citations: ["Support playbook.md · Section 3"],
  },
  "What is the annual learning stipend?": {
    answer:
      "Full-time employees receive an annual learning and development budget of $1,500 for books, courses, certifications, and conferences with manager approval.",
    citations: ["Benefits guide 2026.pdf · p. 14"],
  },
};

const DEMO_SOURCES = [
  "Employee handbook.pdf",
  "Benefits guide 2026.pdf",
  "Support playbook.md",
];

export default function WorkspacePage() {
  const [question, setQuestion] = useState("");
  const [askedQuestion, setAskedQuestion] = useState("What is our parental leave policy?");
  const [showUploadNotice, setShowUploadNotice] = useState(false);

  const matched =
    DEMO_QA[askedQuestion] ?? {
      answer:
        "This portfolio preview uses fixed illustrative sources. Create a free workspace to upload your own PDF, TXT, or Markdown files and ask real cited questions powered by hybrid pgvector RAG.",
      citations: ["Employee handbook.pdf · p. 24", "Benefits guide 2026.pdf · p. 8"],
    };

  function ask(event: FormEvent) {
    event.preventDefault();
    if (question.trim()) {
      setAskedQuestion(question.trim());
      setQuestion("");
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 text-white">
            T
          </span>
          Tracebase
        </Link>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            Demo workspace
          </span>
          <Link
            href="/register"
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700"
          >
            Create workspace
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 p-5 sm:p-8 lg:grid-cols-[260px_1fr]">
        <aside className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Acme workspace
          </p>
          <button
            type="button"
            onClick={() => setShowUploadNotice((prev) => !prev)}
            className="mt-5 w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            + Upload document
          </button>

          {showUploadNotice && (
            <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/70 p-3 text-xs leading-5 text-slate-700">
              <p className="font-semibold text-indigo-900">Read-only demo workspace</p>
              <p className="mt-1">
                Sign up to upload real PDF, Markdown, or TXT documents into your own private
                workspace.
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <Link
                  href="/register"
                  className="rounded-md bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
                >
                  Create workspace
                </Link>
                <Link
                  href="/login"
                  className="font-semibold text-indigo-700 hover:text-indigo-800"
                >
                  Sign in
                </Link>
              </div>
            </div>
          )}

          <p className="mt-7 text-xs font-bold uppercase tracking-wider text-slate-400">
            Knowledge sources
          </p>
          {DEMO_SOURCES.map((source) => (
            <div
              key={source}
              className="mt-3 rounded-lg px-2 py-2 text-sm text-slate-600 hover:bg-slate-50"
            >
              ▧ &nbsp;{source}
            </div>
          ))}
          <p className="mt-8 text-xs leading-5 text-slate-400">
            Portfolio demo: documents and answers are illustrative.
          </p>
        </aside>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-9">
          <p className="text-sm font-medium text-indigo-600">Ask your trusted knowledge</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Find answers, with proof.
          </h1>

          <div className="mt-5 flex flex-wrap gap-2">
            {Object.keys(DEMO_QA).map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setAskedQuestion(sample)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  askedQuestion === sample
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-white text-slate-600 hover:border-indigo-200 hover:text-indigo-700"
                }`}
              >
                {sample}
              </button>
            ))}
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <p className="font-semibold">{askedQuestion}</p>
            <div className="mt-4 border-l-2 border-indigo-500 pl-4 leading-7 text-slate-700">
              {matched.answer}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              {matched.citations.map((source) => (
                <span
                  className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700"
                  key={source}
                >
                  ↗ {source}
                </span>
              ))}
            </div>
          </div>

          <form onSubmit={ask} className="mt-6 flex gap-3">
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Ask a question about your documents…"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 outline-none ring-indigo-200 focus:ring-4"
            />
            <button className="rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white hover:bg-slate-700">
              Ask
            </button>
          </form>
          <p className="mt-3 text-xs text-slate-400">
            Tracebase generates answers from workspace sources and shows citations for review.
          </p>
        </section>
      </div>
    </main>
  );
}
