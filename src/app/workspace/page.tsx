"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

const sources = ["Employee handbook.pdf · p. 24", "Benefits guide 2026.pdf · p. 8"];

export default function WorkspacePage() {
  const [question, setQuestion] = useState("");
  const [askedQuestion, setAskedQuestion] = useState("What is our parental leave policy?");
  function ask(event: FormEvent) { event.preventDefault(); if (question.trim()) { setAskedQuestion(question.trim()); setQuestion(""); } }
  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8"><Link href="/" className="flex items-center gap-2 font-semibold"><span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-600 text-white">N</span>Nexus Knowledge</Link><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Demo workspace</span></header>
    <div className="mx-auto grid max-w-7xl gap-6 p-5 sm:p-8 lg:grid-cols-[260px_1fr]">
      <aside className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs font-bold uppercase tracking-wider text-slate-400">Acme workspace</p><button className="mt-5 w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white">+ Upload document</button><p className="mt-7 text-xs font-bold uppercase tracking-wider text-slate-400">Knowledge sources</p>{["Employee handbook.pdf", "Benefits guide 2026.pdf", "Support playbook.md"].map((source) => <div key={source} className="mt-3 rounded-lg px-2 py-2 text-sm text-slate-600 hover:bg-slate-50">▧ &nbsp;{source}</div>)}<p className="mt-8 text-xs leading-5 text-slate-400">Portfolio demo: documents and answers are illustrative.</p></aside>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-9"><p className="text-sm font-medium text-indigo-600">Ask your trusted knowledge</p><h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Find answers, with proof.</h1><div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-5"><p className="font-semibold">{askedQuestion}</p><div className="mt-5 border-l-2 border-indigo-500 pl-4 leading-7 text-slate-700">Primary caregivers receive <strong>16 weeks</strong> of paid leave. Secondary caregivers receive <strong>8 weeks</strong>. Leave may begin up to two weeks before the expected arrival date. For eligibility, notify People Operations at least 30 days before the planned leave date.</div><div className="mt-5 flex flex-wrap gap-2">{sources.map((source) => <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700" key={source}>↗ {source}</span>)}</div></div><form onSubmit={ask} className="mt-6 flex gap-3"><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question about your documents…" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 outline-none ring-indigo-200 focus:ring-4" /><button className="rounded-xl bg-slate-900 px-5 py-3 font-semibold text-white hover:bg-slate-700">Ask</button></form><p className="mt-3 text-xs text-slate-400">Nexus generates answers from workspace sources and shows citations for review.</p></section>
    </div>
  </main>;
}
